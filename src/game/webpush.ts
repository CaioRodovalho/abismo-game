import { deletePushSub, onlineEnabled, savePushSub } from '../online/online.ts';
import { isNative } from './platform.ts';
import { reminderPlan } from './notify.ts';
import { save } from './save.ts';

/**
 * Notificações na versão instalada na tela inicial (PWA), com o app fechado.
 * O navegador cria uma "inscrição" deste aparelho; ela vai para o Supabase junto com os
 * horários dos próximos lembretes. A função send-push (Supabase) roda a cada 5 minutos e
 * manda o que venceu. Sem servidor configurado, nada acontece (o jogo funciona igual).
 */

/**
 * Chave pública VAPID (pública mesmo; VITE_VAPID_PUBLIC_KEY na Vercel troca por outra). A privada
 * do mesmo par fica só nos segredos do Supabase.
 */
const VAPID_PUBLIC =
  (import.meta.env.VITE_VAPID_PUBLIC_KEY as string | undefined) ||
  'BKs6r8UoVK_KZqrfNl_9lJAn-Xy9cGzIdxivBsyYXtnhEzFY0sBsNSo9bsYdCr7kqbOuZWUyW_t9amHJ4JHVtsc';

/** O navegador deste aparelho aceita notificações push? (iPhone: só com o jogo instalado, iOS 16.4+.) */
export const webPushSupported = () =>
  !isNative && !!VAPID_PUBLIC && onlineEnabled() && 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;

export const webPushPermission = (): NotificationPermission | 'unsupported' =>
  webPushSupported() ? Notification.permission : 'unsupported';

function keyBytes(b64: string) {
  const pad = '='.repeat((4 - (b64.length % 4)) % 4);
  const raw = atob((b64 + pad).replace(/-/g, '+').replace(/_/g, '/'));
  return Uint8Array.from(raw, (c) => c.charCodeAt(0));
}

async function registration() {
  return (await navigator.serviceWorker.getRegistration()) ?? navigator.serviceWorker.register('sw.js');
}

/** Chaves da inscrição em base64url (o formato que a biblioteca web-push do servidor espera). */
const b64 = (buf: ArrayBuffer | null) =>
  buf ? btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '') : '';

/** Manda a inscrição e os horários atuais para o servidor. */
async function upload(sub: PushSubscription) {
  const plan = reminderPlan();
  return savePushSub({
    endpoint: sub.endpoint,
    p256dh: b64(sub.getKey('p256dh')),
    auth: b64(sub.getKey('auth')),
    energy_at: plan.energy?.toISOString() ?? null,
    reward_at: plan.reward.toISOString(),
    puzzle_at: plan.puzzle.toISOString(),
  });
}

/**
 * Pede permissão e inscreve o aparelho. Precisa ser chamado a partir de um toque do jogador
 * (o navegador só mostra a pergunta assim). Retorna se ficou ligado.
 */
export async function enableWebPush(): Promise<'on' | 'denied' | 'error'> {
  if (!webPushSupported()) return 'error';
  try {
    const perm = Notification.permission === 'granted' ? 'granted' : await Notification.requestPermission();
    if (perm !== 'granted') return 'denied';
    const reg = await registration();
    await navigator.serviceWorker.ready;
    const sub =
      (await reg.pushManager.getSubscription()) ??
      (await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: keyBytes(VAPID_PUBLIC) }));
    return (await upload(sub)) ? 'on' : 'error';
  } catch (e) {
    console.warn('[push]', e);
    return 'error';
  }
}

/** Desliga: cancela a inscrição deste aparelho. */
export async function disableWebPush() {
  if (!webPushSupported()) return;
  try {
    const sub = await (await navigator.serviceWorker.getRegistration())?.pushManager.getSubscription();
    if (!sub) return;
    await deletePushSub(sub.endpoint);
    await sub.unsubscribe();
  } catch {
    /* sem problema */
  }
}

/** Atualiza os horários (chamado quando o jogo vai para segundo plano). */
export async function syncWebPush() {
  if (!webPushSupported() || !save.settings.notify || Notification.permission !== 'granted') return;
  try {
    const sub = await (await navigator.serviceWorker.getRegistration())?.pushManager.getSubscription();
    if (sub) await upload(sub);
  } catch {
    /* tenta de novo na próxima vez */
  }
}
