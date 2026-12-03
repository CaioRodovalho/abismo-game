import type { RealtimeChannel } from '@supabase/supabase-js';
import { ensureProfile, realtime } from './online.ts';

/**
 * Canal de uma sala do Modo Juntos.
 *
 * Duas implementações com a mesma interface:
 *  - Supabase Realtime (o jogo de verdade, entre celulares);
 *  - BroadcastChannel (duas abas do mesmo navegador; só para testar, com `?coop=local` na URL).
 *
 * A mensagem não tem garantia de entrega: quem usa o canal numera os movimentos
 * e pede o histórico completo se notar um buraco (ver ui/together.ts).
 */

export interface Peer {
  id: string;
  name: string;
  skin: string;
  pick: string;
}

export type Msg = { t: string } & Record<string, unknown>;

export interface Link {
  readonly me: Peer;
  send(m: Msg): void;
  /** Mensagens dos outros (nunca as próprias). */
  onMsg(fn: (m: Msg, from: string) => void): void;
  /** Quem mais está na sala (sem você). Chamado sempre que alguém entra ou sai. */
  onPeers(fn: (peers: Peer[]) => void): void;
  peers(): Peer[];
  close(): void;
}

export const localMode = () => new URLSearchParams(location.search).get('coop') === 'local';

/** Abre o canal da sala. Null se não houver conexão. */
export async function openLink(code: string, me: Peer): Promise<Link | null> {
  return localMode() ? localLink(code, me) : supabaseLink(code, me);
}

/** Quem sou eu na rede (id do perfil online, ou um id de aba no modo local). */
export async function whoAmI(info: Omit<Peer, 'id'>): Promise<Peer | null> {
  if (localMode()) {
    let id = sessionStorage.getItem('abismo-coop-id');
    if (!id) {
      id = crypto.randomUUID();
      sessionStorage.setItem('abismo-coop-id', id);
    }
    return { id, ...info };
  }
  const p = await ensureProfile();
  return p ? { id: p.id, ...info } : null;
}

// ---------- Supabase Realtime ----------

async function supabaseLink(code: string, me: Peer): Promise<Link | null> {
  const sb = await realtime();
  if (!sb) return null;
  const msgFns: ((m: Msg, from: string) => void)[] = [];
  const peerFns: ((p: Peer[]) => void)[] = [];
  let list: Peer[] = [];
  const ch: RealtimeChannel = sb.channel(`coop:${code}`, { config: { broadcast: { self: false }, presence: { key: me.id } } });
  ch.on('broadcast', { event: 'm' }, ({ payload }) => {
    const { m, from } = payload as { m: Msg; from: string };
    if (from !== me.id) for (const f of msgFns) f(m, from);
  });
  ch.on('presence', { event: 'sync' }, () => {
    const st = ch.presenceState<Peer>();
    list = Object.values(st)
      .map((arr) => arr[0])
      .filter((p): p is Peer & { presence_ref: string } => !!p && p.id !== me.id)
      .map(({ id, name, skin, pick }) => ({ id, name, skin, pick }));
    for (const f of peerFns) f(list);
  });
  const ok = await new Promise<boolean>((resolve) => {
    const timer = setTimeout(() => resolve(false), 8000);
    ch.subscribe(async (status) => {
      if (status === 'SUBSCRIBED') {
        clearTimeout(timer);
        await ch.track(me);
        resolve(true);
      } else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') {
        clearTimeout(timer);
        resolve(false);
      }
    });
  });
  if (!ok) {
    void sb.removeChannel(ch);
    return null;
  }
  return {
    me,
    send: (m) => void ch.send({ type: 'broadcast', event: 'm', payload: { m, from: me.id } }),
    onMsg: (f) => void msgFns.push(f),
    onPeers: (f) => void peerFns.push(f),
    peers: () => list,
    close: () => {
      void ch.untrack();
      void sb.removeChannel(ch);
    },
  };
}

// ---------- BroadcastChannel (teste local entre abas) ----------

function localLink(code: string, me: Peer): Link {
  const bc = new BroadcastChannel(`abismo-coop-${code}`);
  const msgFns: ((m: Msg, from: string) => void)[] = [];
  const peerFns: ((p: Peer[]) => void)[] = [];
  const seen = new Map<string, { peer: Peer; last: number }>();
  const list = () => [...seen.values()].map((v) => v.peer);
  const emit = () => {
    const l = list();
    for (const f of peerFns) f(l);
  };
  const hi = () => bc.postMessage({ k: 'hi', peer: me });
  bc.onmessage = (e: MessageEvent) => {
    const d = e.data as { k: string; peer?: Peer; id?: string; m?: Msg; from?: string };
    if (d.k === 'hi' && d.peer && d.peer.id !== me.id) {
      const known = seen.has(d.peer.id);
      seen.set(d.peer.id, { peer: d.peer, last: Date.now() });
      if (!known) {
        hi();
        emit();
      }
    } else if (d.k === 'bye' && d.id && seen.delete(d.id)) emit();
    else if (d.k === 'm' && d.m && d.from !== me.id) for (const f of msgFns) f(d.m, d.from!);
  };
  hi();
  const beat = setInterval(() => {
    hi();
    let gone = false;
    for (const [id, v] of seen) if (Date.now() - v.last > 3500) gone = seen.delete(id) || gone;
    if (gone) emit();
  }, 1000);
  return {
    me,
    send: (m) => bc.postMessage({ k: 'm', m, from: me.id }),
    onMsg: (f) => void msgFns.push(f),
    onPeers: (f) => void peerFns.push(f),
    peers: list,
    close: () => {
      clearInterval(beat);
      bc.postMessage({ k: 'bye', id: me.id });
      bc.close();
    },
  };
}

// ---------- Convites entre amigos (caixa de entrada em tempo real) ----------

export interface Invite {
  code: string;
  from: { id: string; name: string };
}

let inboxCh: RealtimeChannel | null = null;

/** Escuta convites para o Modo Juntos enquanto o jogo está aberto. */
export async function listenInvites(onInvite: (inv: Invite) => void) {
  if (inboxCh || localMode()) return;
  const sb = await realtime();
  const p = await ensureProfile();
  if (!sb || !p) return;
  inboxCh = sb.channel(`inbox:${p.id}`, { config: { broadcast: { self: false } } });
  inboxCh.on('broadcast', { event: 'invite' }, ({ payload }) => onInvite(payload as Invite));
  inboxCh.subscribe();
}

/** Chama um amigo para a sala. True se o convite saiu (ele só vê se estiver com o jogo aberto). */
export async function sendInvite(friendId: string, inv: Invite): Promise<boolean> {
  const sb = await realtime();
  if (!sb) return false;
  const ch = sb.channel(`inbox:${friendId}`, { config: { broadcast: { self: false } } });
  const ok = await new Promise<boolean>((resolve) => {
    const timer = setTimeout(() => resolve(false), 6000);
    ch.subscribe((status) => {
      if (status === 'SUBSCRIBED') {
        clearTimeout(timer);
        resolve(true);
      } else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') {
        clearTimeout(timer);
        resolve(false);
      }
    });
  });
  if (ok) await ch.send({ type: 'broadcast', event: 'invite', payload: inv });
  setTimeout(() => void sb.removeChannel(ch), 1500);
  return ok;
}
