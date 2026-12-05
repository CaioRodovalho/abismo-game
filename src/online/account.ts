import { App } from '@capacitor/app';
import type { User } from '@supabase/supabase-js';
import { isNative } from '../game/platform.ts';
import { fresh, isBlankSave, onPersist, replaceSave, save, type SaveData } from '../game/save.ts';
import { authClient, forgetProfile, onlineEnabled } from './online.ts';

/**
 * Conta com Google e progresso na nuvem.
 *
 * Todo mundo começa com uma conta anônima (presa ao aparelho). "Salvar com Google" liga
 * o Google a essa mesma conta (linkIdentity): o id não muda, então amigos, placar e save continuam.
 * Se esse Google já pertence a outra conta (jogou em outro celular), entra nela
 * (signInWithOAuth) e pergunta qual progresso manter.
 *
 * O save vai inteiro para a tabela `saves` (um JSON por conta). Vence o mais recente (`savedAt`).
 * Contas anônimas não sobem save: sem o Google, não teria como recuperar mesmo.
 */

const NATIVE_REDIRECT = 'com.abismo.game://login';
/** A URL de quando o jogo abriu: o Supabase pode limpar o ?code= antes de olharmos. */
const BOOT_PARAMS = new URLSearchParams(location.search + (location.hash ? '&' + location.hash.slice(1) : ''));
const INTENT_KEY = 'abismo-auth-intent';

interface Intent {
  mode: 'link' | 'signin';
  /** Conta que estava logada antes de ir para o Google. */
  from: string | null;
  at: number;
}

export interface AccountInfo {
  id: string;
  anon: boolean;
  email: string | null;
  /** Quando a conta foi criada (ms). Contas sem Google são apagadas depois de GUEST_DAYS. */
  createdAt: number;
}

export interface AuthUi {
  toast(msg: string): void;
  /** Os dois saves têm progresso: a pessoa escolhe. true = usar o da nuvem. */
  choose(cloud: SaveData, local: SaveData): Promise<boolean>;
}

let ui: AuthUi | null = null;
let uploadTimer = 0;
let lastUploaded = 0;
let current: AccountInfo | null = null;

const info = (u: User): AccountInfo => ({
  id: u.id,
  anon: !!u.is_anonymous,
  email: u.email || (u.identities?.find((i) => i.provider === 'google')?.identity_data?.email as string | undefined) || null,
  createdAt: Date.parse(u.created_at) || Date.now(),
});

/** Dias que uma conta sem Google dura no servidor (a limpeza do Supabase apaga depois disso). */
export const GUEST_DAYS = 7;
const DAY = 86_400_000;

/** A última conta lida (sem esperar a rede). */
export const knownAccount = () => current;

/** Dias até a conta temporária ser apagada (1..7), ou null se já está com Google ou não sabemos. */
export function guestDaysLeft(acc: AccountInfo | null = current): number | null {
  if (!acc || !acc.anon) return null;
  return Math.max(1, Math.ceil((acc.createdAt + GUEST_DAYS * DAY - Date.now()) / DAY));
}

export async function account(): Promise<AccountInfo | null> {
  const c = authClient();
  if (!c) return null;
  const { data } = await c.auth.getSession();
  current = data.session ? info(data.session.user) : null;
  return current;
}

const redirectTo = () => (isNative ? NATIVE_REDIRECT : location.origin + location.pathname);

function readIntent(): Intent | null {
  try {
    const i = JSON.parse(localStorage.getItem(INTENT_KEY) ?? 'null') as Intent | null;
    // Uma ida ao Google que não voltou em 15 minutos não vale mais.
    return i && Date.now() - i.at < 15 * 60_000 ? i : null;
  } catch {
    return null;
  }
}
/** De qual conta é o save deste aparelho (para nunca subir o save de um em cima do de outro). */
const OWNER_KEY = 'abismo-save-owner';
const getOwner = () => {
  try {
    return localStorage.getItem(OWNER_KEY);
  } catch {
    return null;
  }
};
const setOwner = (id: string | null) => {
  try {
    if (id) localStorage.setItem(OWNER_KEY, id);
    else localStorage.removeItem(OWNER_KEY);
  } catch {
    /* sem armazenamento */
  }
};

const writeIntent = (i: Intent | null) => {
  try {
    if (i) localStorage.setItem(INTENT_KEY, JSON.stringify(i));
    else localStorage.removeItem(INTENT_KEY);
  } catch {
    /* sem armazenamento */
  }
};

/** Abre o Google. No app, sai para o navegador do celular (o Google não deixa logar dentro do app). */
function go(url: string) {
  if (isNative) window.open(url, '_system');
  else location.assign(url);
}

/**
 * Botão "Salvar com Google". Devolve uma mensagem de erro, ou null quando já foi para o Google.
 * Conta anônima: liga o Google nela. Senão: entra com o Google.
 */
export async function connectGoogle(forceSignIn = false): Promise<string | null> {
  const c = authClient();
  if (!c) return 'Sem conexão com o servidor.';
  const { data: s } = await c.auth.getSession();
  const user = s.session?.user ?? null;
  if (user?.is_anonymous && !forceSignIn) {
    writeIntent({ mode: 'link', from: user.id, at: Date.now() });
    const { data, error } = await c.auth.linkIdentity({ provider: 'google', options: { redirectTo: redirectTo(), skipBrowserRedirect: true } });
    if (!error && data?.url) {
      go(data.url);
      return null;
    }
    // "Manual linking" desligado no Supabase: entra com o Google mesmo (o save sobe para a conta nova).
    console.warn('[conta] linkIdentity falhou, tentando login:', error);
  }
  writeIntent({ mode: 'signin', from: user?.id ?? null, at: Date.now() });
  const { data, error } = await c.auth.signInWithOAuth({ provider: 'google', options: { redirectTo: redirectTo(), skipBrowserRedirect: true } });
  if (error || !data?.url) {
    writeIntent(null);
    return 'Não deu para abrir o Google agora.';
  }
  go(data.url);
  return null;
}

/**
 * Sai da conta Google. O progresso fica na nuvem; o aparelho volta a ser uma conta anônima
 * nova, com o progresso zerado, e o jogo recarrega. Devolve false se não deu para salvar antes
 * (aí não sai, para não perder nada).
 */
export async function signOutGoogle(): Promise<boolean> {
  const c = authClient();
  if (!c) return false;
  if (!(await flushUpload())) return false;
  await c.auth.signOut({ scope: 'local' });
  setOwner(null);
  current = null;
  forgetProfile();
  await replaceSave(fresh());
  location.reload();
  return true;
}

// ---------- Save na nuvem ----------

type CloudRow = { data: SaveData; saved_at: number };

async function download(): Promise<CloudRow | null | 'error'> {
  const c = authClient();
  if (!c || !current) return 'error';
  const { data, error } = await c.from('saves').select('data,saved_at').eq('user_id', current.id).maybeSingle();
  if (error) {
    console.warn('[conta] não leu o save da nuvem:', error.message);
    return 'error';
  }
  if (!data) return null;
  const row = data as CloudRow;
  return { data: row.data, saved_at: Number(row.saved_at) || 0 };
}

async function upload(): Promise<boolean> {
  const c = authClient();
  if (!c || !current || current.anon) return false;
  // O carimbo vai igual na coluna e dentro do JSON: senão, ao baixar, o save parece velho de novo.
  if (!save.savedAt) save.savedAt = Date.now();
  const at = save.savedAt;
  if (at === lastUploaded) return true;
  const { error } = await c.from('saves').upsert({ user_id: current.id, data: save, saved_at: at, updated_at: new Date().toISOString() });
  if (error) {
    console.warn('[conta] não subiu o save:', error.message);
    return false;
  }
  lastUploaded = at;
  setOwner(current.id);
  return true;
}

/** Sobe o save agora (ao sair do app). */
export function flushUpload(): Promise<boolean> {
  clearTimeout(uploadTimer);
  return upload();
}

/** Usa o save da nuvem: grava no aparelho e recarrega o jogo. */
async function adopt(row: CloudRow, msg: string) {
  // Trava de segurança: nunca recarrega duas vezes seguidas por causa da nuvem.
  try {
    if (Date.now() - Number(sessionStorage.getItem('abismo-adopted') || 0) < 60_000) {
      console.warn('[conta] já trocou o save há pouco; não recarrega de novo');
      return;
    }
    sessionStorage.setItem('abismo-adopted', String(Date.now()));
  } catch {
    /* sem armazenamento */
  }
  await replaceSave({ ...row.data, savedAt: Math.max(row.saved_at, row.data.savedAt || 0) });
  lastUploaded = row.saved_at;
  if (current) setOwner(current.id);
  try {
    sessionStorage.setItem('abismo-auth-toast', msg);
  } catch {
    /* sem armazenamento */
  }
  location.reload();
}

/**
 * Depois de entrar numa conta Google (que pode ser outra): decide qual progresso fica.
 * - Nuvem vazia: sobe o deste aparelho.
 * - Aparelho sem progresso: usa o da nuvem.
 * - Os dois com progresso: pergunta.
 */
async function settleAfterLogin(switched: boolean) {
  const cloud = await download();
  if (cloud === 'error') return ui?.toast('Conta conectada, mas não deu para ler o progresso salvo. Tente de novo mais tarde.');
  if (!cloud) {
    const ok = await upload();
    return ui?.toast(ok ? `Pronto! Seu progresso está salvo na conta ${current?.email ?? 'Google'}.` : 'Conta conectada, mas o progresso ainda não subiu. Ele sobe sozinho na próxima vez.');
  }
  if (!switched) {
    // Mesma conta (o Google foi ligado nela): vence o mais recente.
    if (cloud.saved_at > (save.savedAt || 0)) return adopt(cloud, 'Progresso atualizado da nuvem.');
    await upload();
    return ui?.toast(`Pronto! Seu progresso está salvo na conta ${current?.email ?? 'Google'}.`);
  }
  if (isBlankSave() || !ui) return adopt(cloud, `Bem-vindo de volta! Progresso da conta ${current?.email ?? 'Google'} carregado.`);
  const useCloud = await ui.choose(cloud.data, save);
  if (useCloud) return adopt(cloud, 'Progresso da conta carregado.');
  save.savedAt = Date.now();
  await upload();
  ui.toast('O progresso deste aparelho agora está salvo na conta.');
}

/** Ao abrir o jogo já logado com Google: pega o save mais novo (pode ter jogado em outro celular). */
async function syncOnBoot() {
  const cloud = await download();
  if (cloud === 'error') return;
  // O save deste aparelho é de outra conta (ou de nenhuma): não sobe por cima, pergunta.
  if (cloud && getOwner() !== current?.id) return settleAfterLogin(true);
  if (cloud && cloud.saved_at > (save.savedAt || 0) + 1000) return adopt(cloud, 'Progresso sincronizado com a sua conta.');
  await upload();
}

/** Volta do Google com erro (ex.: esse Google já é de outra conta). */
async function handleError(params: URLSearchParams, intent: Intent | null): Promise<boolean> {
  const code = params.get('error_code') ?? '';
  const desc = params.get('error_description') ?? params.get('error') ?? '';
  if (!code && !desc) return false;
  writeIntent(null);
  if (intent?.mode === 'link' && (code === 'identity_already_exists' || /already/i.test(desc))) {
    // Esse Google já tem uma conta (jogou em outro aparelho): entra nela.
    ui?.toast('Essa conta Google já tem progresso. Entrando nela…');
    const err = await connectGoogle(true);
    if (err) ui?.toast(err);
    return true;
  }
  if (/access_denied/i.test(params.get('error') ?? '')) ui?.toast('Login com Google cancelado.');
  else ui?.toast('Não deu para entrar com o Google. Tente de novo.');
  return true;
}

/** Depois que a sessão nova já está valendo. */
async function afterReturn(intent: Intent | null) {
  writeIntent(null);
  const acc = await account();
  if (!acc || acc.anon) return;
  const switched = !!intent && intent.from !== acc.id;
  if (switched) forgetProfile();
  await settleAfterLogin(switched);
}

/** Tira code/error da URL (para não processar de novo num F5). */
function cleanUrl() {
  const u = new URL(location.href);
  let changed = false;
  for (const k of ['code', 'error', 'error_code', 'error_description', 'state']) {
    if (u.searchParams.has(k)) {
      u.searchParams.delete(k);
      changed = true;
    }
  }
  if (/error|access_token|code=/.test(u.hash)) {
    u.hash = '';
    changed = true;
  }
  if (changed) history.replaceState(null, '', u.toString());
}

/** Chamar uma vez na abertura do jogo, com a interface já pronta. */
export async function initAccount(face: AuthUi) {
  ui = face;
  if (!onlineEnabled()) return;
  try {
    const t = sessionStorage.getItem('abismo-auth-toast');
    if (t) {
      sessionStorage.removeItem('abismo-auth-toast');
      setTimeout(() => ui?.toast(t), 600);
    }
  } catch {
    /* sem armazenamento */
  }
  onPersist(() => {
    if (!current || current.anon) return;
    clearTimeout(uploadTimer);
    uploadTimer = window.setTimeout(() => void upload(), 5000);
  });

  if (isNative) {
    // O navegador devolve para com.abismo.game://login?code=… e o Android abre o app.
    void App.addListener('appUrlOpen', async ({ url }) => {
      if (!url.startsWith(NATIVE_REDIRECT)) return;
      const u = new URL(url.replace(NATIVE_REDIRECT, 'https://x/login'));
      const params = new URLSearchParams(u.search + (u.hash ? '&' + u.hash.slice(1) : ''));
      const intent = readIntent();
      if (await handleError(params, intent)) return;
      const code = params.get('code');
      if (!code) return;
      const { error } = await authClient()!.auth.exchangeCodeForSession(code);
      if (error) {
        writeIntent(null);
        return ui?.toast('Não deu para entrar com o Google. Tente de novo.');
      }
      await afterReturn(intent);
    });
  }

  const params = BOOT_PARAMS;
  const intent = readIntent();
  if (!isNative && (await handleError(params, intent))) {
    cleanUrl();
    return;
  }
  // No site, o supabase troca o ?code= pela sessão sozinho ao iniciar.
  const acc = await account();
  cleanUrl();
  if (!isNative && intent && params.has('code')) return afterReturn(intent);
  if (acc && !acc.anon) await syncOnBoot();
}
