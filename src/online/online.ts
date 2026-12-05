import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { levelInfo } from '../game/meta.ts';
import { isNative } from '../game/platform.ts';
import { save } from '../game/save.ts';

/**
 * Parte online (Supabase): placar do Puzzle do dia, amigos e desafios.
 * Login anônimo: cada aparelho vira um jogador, sem senha. Sem as chaves no .env,
 * tudo aqui fica desligado e o jogo segue offline.
 */

const URL = import.meta.env.VITE_SUPABASE_URL as string | undefined;
const KEY = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined;

export const onlineEnabled = () => !!URL && !!KEY;

let sb: SupabaseClient | null = null;
let me: Profile | null = null;
let booting: Promise<Profile | null> | null = null;

export interface Profile {
  id: string;
  name: string;
  friend_code: string;
  skin: string;
}

/** O que os amigos veem de um jogador. Campos de números podem faltar se o banco ainda não foi atualizado. */
export interface PublicProfile {
  id: string;
  name: string;
  friend_code: string;
  skin: string;
  pick?: string;
  level?: number;
  diamonds?: number;
  stars?: number;
  infinite_best?: number;
  daily_wins?: number;
  weekly_wins?: number;
  updated_at?: string;
}

export interface BoardRow {
  user_id: string;
  name: string;
  skin: string;
  won: boolean;
  gestures: number;
  time_ms: number;
  me: boolean;
}

export interface Friend {
  id: string;
  name: string;
  code: string;
  skin: string;
  /** Resultado de hoje no Puzzle do dia (se já jogou). */
  today: { won: boolean; gestures: number; time_ms: number } | null;
  /** Você já desafiou este amigo hoje. */
  challenged: boolean;
  /** Perfil público (nível, recorde etc.). */
  profile: PublicProfile;
}

export interface Challenge {
  id: number;
  day: string;
  from: { id: string; name: string };
}

function client(): SupabaseClient | null {
  if (!onlineEnabled()) return null;
  // PKCE: o login do Google volta com um código (no site, na URL; no app, pelo link com.abismo.game://login).
  sb ??= createClient(URL!, KEY!, {
    auth: { persistSession: true, autoRefreshToken: true, storageKey: 'abismo-online', flowType: 'pkce', detectSessionInUrl: !isNative },
  });
  return sb;
}

/** Cliente do Supabase para a conta (login com Google). */
export const authClient = () => client();

/** Esquece o perfil em memória (trocou de conta). */
export function forgetProfile() {
  me = null;
  lastPushed = '';
}

const CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const newCode = () => Array.from(crypto.getRandomValues(new Uint8Array(6)), (b) => CODE_CHARS[b % CODE_CHARS.length]).join('');

/** Garante login e perfil (nome e roupa sincronizados com o save). Devolve null se offline. */
export function ensureProfile(): Promise<Profile | null> {
  const name = (save.name || 'Explorador').slice(0, 16);
  if (me && me.name === name && me.skin === save.skin) return Promise.resolve(me);
  booting ??= (async () => {
    const c = client();
    if (!c) return null;
    try {
      let { data: s } = await c.auth.getSession();
      if (!s.session) {
        const { error } = await c.auth.signInAnonymously();
        if (error) throw error;
        ({ data: s } = await c.auth.getSession());
      }
      let uid = s.session!.user.id;
      let { data: found } = await c.from('profiles').select('id,name,friend_code,skin').eq('id', uid).maybeSingle();
      // Conta temporária (sem Google) apagada pela limpeza semanal: o aparelho ainda guarda a
      // sessão velha. Começa uma conta temporária nova (o progresso do aparelho continua).
      if (!found && s.session!.user.is_anonymous) {
        const { error: gone } = await c.auth.getUser();
        if (gone && (gone.status === 401 || gone.status === 403 || /not.?exist|not.?found/i.test(gone.message))) {
          await c.auth.signOut({ scope: 'local' });
          const { error } = await c.auth.signInAnonymously();
          if (error) throw error;
          ({ data: s } = await c.auth.getSession());
          uid = s.session!.user.id;
          found = null;
        }
      }
      if (found) {
        me = found as Profile;
        if (me.name !== name || me.skin !== save.skin) {
          await c.from('profiles').update({ name, skin: save.skin }).eq('id', uid);
          me = { ...me, name, skin: save.skin };
        }
        void pushStats(true);
        return me;
      }
      // Código de amigo único: tenta de novo se colidir.
      for (let k = 0; k < 5; k++) {
        const row = { id: uid, name, friend_code: newCode(), skin: save.skin };
        const { error } = await c.from('profiles').insert(row);
        if (!error) {
          me = row;
          void pushStats(true);
          return me;
        }
        if (!String(error.message).includes('friend_code')) throw error;
      }
      return null;
    } catch (e) {
      console.warn('[online] sem conexão:', e);
      return null;
    } finally {
      booting = null;
    }
  })();
  return booting;
}

export const myProfile = () => me;

/** Cliente com login feito, para os canais em tempo real (Modo Juntos). Null se offline. */
export async function realtime(): Promise<SupabaseClient | null> {
  const p = await ensureProfile();
  return p ? client() : null;
}

/** Números do próprio jogador, no formato do perfil público. */
export function myStats() {
  return {
    skin: save.skin,
    pick: save.pick,
    level: levelInfo().lv,
    diamonds: Math.max(0, Math.floor(save.diamonds)),
    stars: Object.values(save.stars).reduce((a, n) => a + (n || 0), 0),
    infinite_best: save.infiniteBest,
    daily_wins: save.dailyWins,
    weekly_wins: save.specialWins,
  };
}

let lastPushed = '';
let statsMissing = false;
let pushTimer = 0;
/**
 * Publica nível, diamantes, recordes etc. no perfil, para os amigos verem.
 * Só envia se algo mudou. Se o banco ainda não tem as colunas novas (schema.sql
 * não foi rodado de novo), desiste em silêncio e o resto do online continua funcionando.
 */
export function pushStats(now = false): Promise<void> {
  if (!onlineEnabled() || statsMissing) return Promise.resolve();
  clearTimeout(pushTimer);
  const run = async () => {
    const c = client();
    if (!c || !me) return;
    const stats = myStats();
    const key = JSON.stringify(stats);
    if (key === lastPushed) return;
    const { error } = await c.from('profiles').update({ ...stats, updated_at: new Date().toISOString() }).eq('id', me.id);
    if (error) {
      if (/column|schema cache/i.test(error.message)) statsMissing = true;
      return;
    }
    lastPushed = key;
  };
  if (now) return run();
  return new Promise((done) => {
    pushTimer = window.setTimeout(() => void run().then(done), 1500);
  });
}

/** Perfil público de um jogador (amigo). */
export async function publicProfile(id: string): Promise<PublicProfile | null> {
  const p = await ensureProfile();
  const c = client();
  if (!p || !c) return null;
  const { data, error } = await c.from('profiles').select('*').eq('id', id).maybeSingle();
  if (error || !data) return null;
  return data as PublicProfile;
}

/** Envia o resultado do Puzzle do dia (uma vez por dia). */
export async function submitDaily(day: string, won: boolean, gestures: number, timeMs: number): Promise<boolean> {
  const p = await ensureProfile();
  const c = client();
  if (!p || !c) return false;
  const { error } = await c.from('daily_results').insert({ day, user_id: p.id, won, gestures, time_ms: Math.round(timeMs) });
  // Já enviado (chave repetida) conta como sucesso.
  return !error || error.code === '23505';
}

type RawResult = { user_id: string; won: boolean; gestures: number; time_ms: number; profiles: { name: string; skin: string } | null };

const toRow = (r: RawResult, myId: string): BoardRow => ({
  user_id: r.user_id,
  name: r.profiles?.name ?? '???',
  skin: r.profiles?.skin ?? 'classic',
  won: r.won,
  gestures: r.gestures,
  time_ms: r.time_ms,
  me: r.user_id === myId,
});

/** Placar geral do dia: só vitórias, menos gestos primeiro, depois o menor tempo. */
export async function leaderboard(day: string, limit = 50): Promise<{ rows: BoardRow[]; rank: number | null } | null> {
  const p = await ensureProfile();
  const c = client();
  if (!p || !c) return null;
  const [{ data, error }, rank] = await Promise.all([
    c
      .from('daily_results')
      .select('user_id,won,gestures,time_ms,profiles(name,skin)')
      .eq('day', day)
      .eq('won', true)
      .order('gestures', { ascending: true })
      .order('time_ms', { ascending: true })
      .limit(limit),
    c.rpc('daily_rank', { d: day }),
  ]);
  if (error) return null;
  return { rows: (data as unknown as RawResult[]).map((r) => toRow(r, p.id)), rank: (rank.data as number | null) ?? null };
}

/** Amigos com o resultado de hoje e se você já os desafiou. */
export async function friends(day: string): Promise<Friend[] | null> {
  const p = await ensureProfile();
  const c = client();
  if (!p || !c) return null;
  const { data: links, error } = await c.from('friends').select('friend_id, profiles!friends_friend_id_fkey(*)').eq('user_id', p.id);
  if (error) return null;
  const list = (links as unknown as { friend_id: string; profiles: PublicProfile }[]).map((l) => l.profiles).filter(Boolean);
  if (!list.length) return [];
  const ids = list.map((f) => f.id);
  const [{ data: res }, { data: sent }] = await Promise.all([
    c.from('daily_results').select('user_id,won,gestures,time_ms').eq('day', day).in('user_id', ids),
    c.from('challenges').select('to_id').eq('day', day).eq('from_id', p.id),
  ]);
  const results = new Map((res ?? []).map((r) => [r.user_id as string, r as Friend['today']]));
  const challenged = new Set((sent ?? []).map((s) => s.to_id as string));
  return list.map((f) => ({ id: f.id, name: f.name, code: f.friend_code, skin: f.skin, today: results.get(f.id) ?? null, challenged: challenged.has(f.id), profile: f }));
}

/** Adiciona amigo pelo código. Devolve o nome ou a mensagem de erro. */
export async function addFriend(code: string): Promise<{ name?: string; error?: string }> {
  const p = await ensureProfile();
  const c = client();
  if (!p || !c) return { error: 'Sem conexão com o servidor.' };
  const { data, error } = await c.rpc('add_friend', { code });
  if (error) {
    const m = error.message;
    return { error: m.includes('não encontrado') ? 'Código não encontrado.' : m.includes('seu código') ? 'Esse é o seu próprio código.' : 'Não deu para adicionar agora.' };
  }
  const row = (data as { id: string; name: string }[])[0];
  return { name: row?.name };
}

/** Notificações da versão instalada (Web Push): inscrição do aparelho e horários dos lembretes. */
export interface PushRow {
  endpoint: string;
  p256dh: string;
  auth: string;
  energy_at: string | null;
  reward_at: string | null;
  puzzle_at: string | null;
}

/** Grava (ou atualiza) a inscrição deste aparelho com os próximos lembretes. */
export async function savePushSub(row: PushRow): Promise<boolean> {
  const p = await ensureProfile();
  const c = client();
  if (!p || !c) return false;
  const { error } = await c.from('push_subs').upsert({ ...row, user_id: p.id, active_at: new Date().toISOString() }, { onConflict: 'endpoint' });
  if (error) console.warn('[push]', error.message);
  return !error;
}

/** Pede ao servidor uma notificação de teste para os aparelhos desta conta. */
/** Nome da função de notificações no Supabase. O painel criou com o nome automático
 *  "hyper-action"; se um dia publicar pela linha de comando como "send-push", troque aqui
 *  (ou defina VITE_PUSH_FUNCTION). */
export const PUSH_FN = (import.meta.env.VITE_PUSH_FUNCTION as string | undefined) || 'hyper-action';

export async function testPush(): Promise<
  { ok: true; subs: number; sent: number; why?: string } | { ok: false; why: 'offline' | 'missing' | 'error'; detail?: string }
> {
  const c = client();
  if (!c || !(await ensureProfile())) return { ok: false, why: 'offline' };
  const { data, error } = await c.functions.invoke(PUSH_FN, { body: { test: true } });
  if (error) {
    const ctx = (error as { context?: Response }).context;
    const status = ctx?.status;
    let said = '';
    try {
      const j = await ctx?.clone().json();
      said = j?.error ?? j?.message ?? j?.msg ?? '';
    } catch {
      /* corpo não é JSON */
    }
    return { ok: false, why: status === 404 && !said ? 'missing' : 'error', detail: `${status ?? ''} ${said || error.message}`.trim() };
  }
  return { ok: true, subs: data?.subs ?? 0, sent: data?.sent ?? 0, why: data?.why ?? undefined };
}

/** Apaga a inscrição (desligou as notificações). */
export async function deletePushSub(endpoint: string) {
  const c = client();
  if (!c || !(await ensureProfile())) return;
  await c.from('push_subs').delete().eq('endpoint', endpoint);
}

// ---------- Ranking geral e pedidos de amizade ----------

export type RankMetric = 'level' | 'infinite_best' | 'stars';

/** Os melhores do jogo todo numa métrica, e a sua posição. */
export async function globalRank(metric: RankMetric, limit = 50): Promise<{ top: PublicProfile[]; myPos: number | null } | null> {
  const p = await ensureProfile();
  const c = client();
  if (!p || !c) return null;
  const { data, error } = await c.from('profiles').select('*').order(metric, { ascending: false }).order('level', { ascending: false }).limit(limit);
  if (error) return null;
  const { data: mine } = await c.from('profiles').select(metric).eq('id', p.id).maybeSingle();
  const myVal = (mine as Record<string, number> | null)?.[metric];
  let myPos: number | null = null;
  if (typeof myVal === 'number') {
    const { count } = await c.from('profiles').select('id', { count: 'exact', head: true }).gt(metric, myVal);
    myPos = (count ?? 0) + 1;
  }
  return { top: (data ?? []) as PublicProfile[], myPos };
}

export type FriendState = 'me' | 'friend' | 'sent' | 'received' | 'none';

/** Como você está em relação a essa pessoa (para o botão do perfil). */
export async function friendState(id: string): Promise<FriendState> {
  const p = await ensureProfile();
  const c = client();
  if (!p || !c) return 'none';
  if (p.id === id) return 'me';
  if (await isFriend(id)) return 'friend';
  const { data } = await c.from('friend_requests').select('from_id,to_id').or(`and(from_id.eq.${p.id},to_id.eq.${id}),and(from_id.eq.${id},to_id.eq.${p.id})`);
  const row = (data ?? [])[0] as { from_id: string } | undefined;
  return !row ? 'none' : row.from_id === p.id ? 'sent' : 'received';
}

/** Pede amizade. Se a outra pessoa já tinha pedido, aceita na hora. */
export async function requestFriend(id: string): Promise<'sent' | 'friend' | 'error'> {
  const p = await ensureProfile();
  const c = client();
  if (!p || !c) return 'error';
  if ((await friendState(id)) === 'received') return (await acceptFriend(id)) ? 'friend' : 'error';
  const { error } = await c.from('friend_requests').upsert({ from_id: p.id, to_id: id }, { onConflict: 'from_id,to_id' });
  return error ? 'error' : 'sent';
}

/** Pedidos que chegaram para você (com o perfil de quem pediu). */
export async function incomingRequests(): Promise<PublicProfile[]> {
  const p = await ensureProfile();
  const c = client();
  if (!p || !c) return [];
  const { data } = await c.from('friend_requests').select('from_id, profiles!friend_requests_from_id_fkey(*)').eq('to_id', p.id).order('created_at', { ascending: false });
  return ((data ?? []) as unknown as { profiles: PublicProfile }[]).map((r) => r.profiles).filter(Boolean);
}

export async function acceptFriend(fromId: string): Promise<boolean> {
  const c = client();
  if (!c || !(await ensureProfile())) return false;
  const { error } = await c.rpc('accept_friend_request', { from_user: fromId });
  return !error;
}

/** Recusa um pedido recebido ou cancela um enviado. */
export async function dropRequest(otherId: string): Promise<boolean> {
  const p = await ensureProfile();
  const c = client();
  if (!p || !c) return false;
  const { error } = await c
    .from('friend_requests')
    .delete()
    .or(`and(from_id.eq.${p.id},to_id.eq.${otherId}),and(from_id.eq.${otherId},to_id.eq.${p.id})`);
  return !error;
}

/** Se a pessoa está na sua lista de amigos. */
export async function isFriend(id: string): Promise<boolean> {
  const p = await ensureProfile();
  const c = client();
  if (!p || !c || p.id === id) return false;
  const { data } = await c.from('friends').select('friend_id').eq('user_id', p.id).eq('friend_id', id).limit(1);
  return !!data?.length;
}

/**
 * Desfaz a amizade dos dois lados (a regra do banco deixa apagar as linhas em que você é
 * qualquer um dos dois). Os desafios já enviados continuam no histórico.
 */
export async function removeFriend(id: string): Promise<boolean> {
  const p = await ensureProfile();
  const c = client();
  if (!p || !c) return false;
  const { error } = await c
    .from('friends')
    .delete()
    .or(`and(user_id.eq.${p.id},friend_id.eq.${id}),and(user_id.eq.${id},friend_id.eq.${p.id})`);
  return !error;
}

/** Desafia um amigo no Puzzle do dia de hoje. */
export async function challenge(friendId: string, day: string): Promise<boolean> {
  const p = await ensureProfile();
  const c = client();
  if (!p || !c) return false;
  const { error } = await c.from('challenges').insert({ day, from_id: p.id, to_id: friendId });
  return !error || error.code === '23505';
}

/** Desafios recebidos e ainda não vistos (de hoje). */
export async function inbox(day: string): Promise<Challenge[]> {
  const p = await ensureProfile();
  const c = client();
  if (!p || !c) return [];
  const { data, error } = await c
    .from('challenges')
    .select('id,day,from_id,profiles!challenges_from_id_fkey(id,name)')
    .eq('to_id', p.id)
    .eq('seen', false)
    .eq('day', day);
  if (error || !data) return [];
  return (data as unknown as { id: number; day: string; profiles: { id: string; name: string } }[]).map((r) => ({ id: r.id, day: r.day, from: r.profiles }));
}

export async function markSeen(ids: number[]) {
  const c = client();
  if (!c || !ids.length) return;
  await c.from('challenges').update({ seen: true }).in('id', ids);
}

// ---------- Dificuldade das fases (comunidade) ----------

export interface LevelStat {
  level_id: string;
  players: number;
  winners: number;
  avg_tries: number;
  deaths: number;
  /** Quem venceu com menos movimentos (só em hardestLevels). */
  best_id?: string | null;
  best_name?: string | null;
  best_skin?: string | null;
  best_moves?: number | null;
}

/** Conta uma tentativa, uma morte ou a vitória numa fase das Fases (silencioso; sem rede, some). */
export function trackLevel(levelId: string, what: 'try' | 'death' | 'win', moves?: number) {
  void (async () => {
    const c = client();
    if (!c || !(await ensureProfile())) return;
    await c.rpc('track_level', { p_level: levelId, p_try: what === 'try' ? 1 : 0, p_death: what === 'death' ? 1 : 0, p_won: what === 'win', p_moves: what === 'win' ? moves ?? null : null });
  })().catch(() => {});
}

/** As fases que mais travam a comunidade (null se offline ou sem a tabela ainda). */
export async function hardestLevels(limit = 15): Promise<LevelStat[] | null> {
  const c = client();
  if (!c) return null;
  const { data, error } = await c.rpc('hardest_levels', { p_limit: limit });
  if (error) return null;
  return ((data ?? []) as LevelStat[]).map((r) => ({ ...r, avg_tries: Number(r.avg_tries) }));
}

/** Números de uma fase (null se ninguém jogou ou offline). */
export async function levelStat(levelId: string): Promise<LevelStat | null> {
  const c = client();
  if (!c) return null;
  const { data, error } = await c.rpc('level_stat', { p_level: levelId });
  const r = (data as Omit<LevelStat, 'level_id'>[] | null)?.[0];
  if (error || !r || !r.players) return null;
  return { level_id: levelId, ...r, avg_tries: Number(r.avg_tries) };
}
