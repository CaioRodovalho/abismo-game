import { actionIcon } from './actionIcon.ts';
import { coopStep, decodeCoop, deadWho, encodeMove, parseCoop, ROLE_NAME, type Who } from '../core/coop.ts';
import { isTimed, settle, type Recorder } from '../core/rules.ts';
import type { DeathReason, Dir, State } from '../core/types.ts';
import { setMusicScene, sfx } from '../game/audio.ts';
import { GEM_ART } from '../game/assetPaths.ts';
import { prefersReducedMotion } from '../game/visualMotion.ts';
import { addXp, markPlayedToday } from '../game/meta.ts';
import { haptic } from '../game/platform.ts';
import { minerPreview } from '../game/art.ts';
import { REGIONS } from '../game/regions.ts';
import { persist, save } from '../game/save.ts';
import { COOP_LEVELS } from '../levels/coop.ts';
import { openLink, sendInvite, updateLobby, whoAmI, type Invite, type Link, type Msg, type Peer } from '../online/link.ts';
import { pushStats } from '../online/online.ts';
import { $, closeModal, esc, hideScreen, modalOpen, openModal, stars, toast } from './dom.ts';
import { nav } from './nav.ts';
import { boardScene, inGame, quitToMenu, relayout, setBoardBackground, setPlayOverride } from './play.ts';

/**
 * Modo Juntos: sala (anfitrião + convidado) e a partida a dois.
 *
 * Quem cria a sala é o anfitrião. O celular dele decide a ordem dos movimentos:
 * cada gesto (dele ou do convidado) é aplicado lá primeiro e repassado numerado (`mv`).
 * O convidado aplica na mesma ordem. Como as regras são determinísticas, os dois
 * tabuleiros ficam iguais. Se faltar um número, o convidado pede o histórico (`sync?` → `log`).
 */

const COLOR = '#5fe0c2';
const coopGem = `<img class="coop-gem" src="${GEM_ART}" alt="diamantes">`;
const roleMark = (who: Who) => `<span class="coop-role-mark ${who === 0 ? 'role-orange' : 'role-blue'}" aria-hidden="true">${actionIcon(who === 0 ? 'pickaxe' : 'armor')}</span>`;
const roomBack = `<button class="btn stone" data-act="lobby">${actionIcon('friends')} Voltar para a sala</button>`;
const quitButton = `<button class="btn danger" data-act="quit">${actionIcon('exit')} Sair da sala</button>`;
const CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
const GRACE_MS = 4000;
/** Ritmo do relógio do mundo (igual ao do jogo solo). */
const TICK_MS = 900;
let clock = 0;

export interface Room {
  code: string;
  host: boolean;
  link: Link;
  me: Peer;
  mate: Peer | null;
  /** Papel do anfitrião (o convidado fica com o outro). */
  hostWho: Who;
  level: number;
  phase: 'lobby' | 'playing';
}

interface Game {
  level: number;
  start: State;
  state: State;
  /** Tudo que foi aplicado, em ordem (maiúscula = Laranja, minúscula = Azul, W = tique do relógio). */
  log: string;
  ended: boolean;
  anim: Promise<void>;
  pending: number;
  /** Convidado: gestos enviados que ainda não voltaram do anfitrião. */
  waiting: number;
  syncing: boolean;
}

let room: Room | null = null;
let game: Game | null = null;
let emptySince = 0;
let emptyTimer = 0;
const listeners = new Set<() => void>();

export const currentRoom = () => room;
export const inRoom = () => !!room;
export function onRoomChange(fn: () => void) {
  listeners.add(fn);
  return () => void listeners.delete(fn);
}
const changed = () => {
  // Quem está online vê se você está numa sala (e não pode ser chamado).
  updateLobby({ room: room?.code ?? null });
  listeners.forEach((f) => f());
};

/** Meu papel na sala atual. */
export const myWho = (): Who => (room ? ((room.host ? room.hostWho : 1 - room.hostWho) as Who) : 0);
/** Quem joga com cada papel. */
export function playerOf(who: Who): Peer | null {
  if (!room) return null;
  return who === myWho() ? room.me : room.mate;
}

/** A fase pode ser escolhida (a primeira, ou a anterior já concluída por quem escolhe)? */
export const coopUnlocked = (i: number) => i === 0 || !!save.coop.stars[COOP_LEVELS[i - 1].id];
export const coopStarsTotal = () => COOP_LEVELS.reduce((a, l) => a + (save.coop.stars[l.id] ?? 0), 0);
export const coopDone = () => COOP_LEVELS.filter((l) => save.coop.stars[l.id]).length;
const firstOpen = () => {
  const i = COOP_LEVELS.findIndex((l) => !save.coop.stars[l.id]);
  return i < 0 ? 0 : i;
};

const myInfo = () => ({ name: (save.name || 'Explorador').slice(0, 16), skin: save.skin, pick: save.pick });

// =====================================================================
// Sala
// =====================================================================

/** Cria uma sala nova (você é o anfitrião). */
export async function createRoom(): Promise<Room | null> {
  leaveRoom(false);
  const me = await whoAmI(myInfo());
  if (!me) return null;
  const code = Array.from(crypto.getRandomValues(new Uint8Array(4)), (b) => CODE_CHARS[b % CODE_CHARS.length]).join('');
  const link = await openLink(code, me);
  if (!link) return null;
  room = { code, host: true, link, me, mate: null, hostWho: 0, level: firstOpen(), phase: 'lobby' };
  wire(link);
  changed();
  return room;
}

/** Entra na sala de um amigo pelo código. */
export async function joinRoom(raw: string): Promise<'ok' | 'notfound' | 'full' | 'offline'> {
  const code = raw.trim().toUpperCase();
  leaveRoom(false);
  const me = await whoAmI(myInfo());
  if (!me) return 'offline';
  const link = await openLink(code, me);
  if (!link) return 'offline';
  // Espera aparecer alguém na sala.
  const t0 = Date.now();
  while (!link.peers().length && Date.now() - t0 < 5000) await new Promise((r) => setTimeout(r, 200));
  const peers = link.peers();
  if (!peers.length) {
    link.close();
    return 'notfound';
  }
  if (peers.length > 1) {
    link.close();
    return 'full';
  }
  room = { code, host: false, link, me, mate: peers[0], hostWho: 0, level: 0, phase: 'lobby' };
  wire(link);
  link.send({ t: 'hello' });
  changed();
  return 'ok';
}

/** Sai da sala (avisa o outro). */
export function leaveRoom(notify = true) {
  if (!room) return;
  const r = room;
  room = null;
  clearTimeout(emptyTimer);
  if (notify) r.link.send({ t: 'bye' });
  r.link.close();
  endGame();
  changed();
}

/** Anfitrião: troca quem começa de qual lado (Laranja ⇄ Azul). */
export function swapRoles() {
  if (!room?.host) return;
  room.hostWho = (1 - room.hostWho) as Who;
  sendState();
  changed();
}

/** Anfitrião: escolhe a fase. */
export function pickLevel(i: number) {
  if (!room?.host || !coopUnlocked(i)) return;
  room.level = i;
  sendState();
  changed();
}

/** Anfitrião: começa a fase escolhida (os dois entram juntos). */
export function startRoom() {
  if (!room?.host || !room.mate) return;
  hostStart(room.level);
}

/** Chama um amigo para a sala (ele recebe um aviso se estiver com o jogo aberto). */
export async function inviteFriend(friendId: string): Promise<boolean> {
  if (!room) return false;
  const inv: Invite = { code: room.code, from: { id: room.me.id, name: room.me.name, skin: room.me.skin, pick: room.me.pick } };
  return sendInvite(friendId, inv);
}

function sendState() {
  if (!room?.host) return;
  room.link.send({ t: 'state', hostWho: room.hostWho, level: room.level, phase: room.phase });
}

function hostStart(level: number) {
  if (!room?.host) return;
  room.level = level;
  room.link.send({ t: 'start', level, hostWho: room.hostWho });
  startGame(level);
}

function wire(link: Link) {
  link.onPeers((peers) => {
    if (!room || room.link !== link) return;
    if (peers.length) {
      emptySince = 0;
      clearTimeout(emptyTimer);
      const before = room.mate?.id;
      room.mate = peers[0];
      if (room.host) {
        // Um terceiro tentou entrar: a sala é de dois.
        for (const extra of peers.slice(1)) link.send({ t: 'full', to: extra.id });
        if (before !== room.mate.id) {
          sendState();
          sfx('key');
          toast(`${room.mate.name} entrou na sala!`);
        }
      }
      changed();
      return;
    }
    // Ninguém na sala: espera um pouco (a conexão pode piscar) antes de agir.
    if (!emptySince) emptySince = Date.now();
    clearTimeout(emptyTimer);
    emptyTimer = window.setTimeout(() => {
      if (!room || room.link !== link || link.peers().length) return;
      mateGone();
    }, GRACE_MS);
  });
  link.onMsg((m, from) => onMsg(m, from));
}

function mateGone() {
  if (!room) return;
  if (room.host) {
    const name = room.mate?.name ?? 'Seu parceiro';
    room.mate = null;
    const wasPlaying = room.phase === 'playing';
    room.phase = 'lobby';
    endGame();
    changed();
    if (wasPlaying) {
      openModal(`<h2>${esc(name)} saiu</h2><p class="muted">A sala continua aberta. Chame outro amigo ou espere ele voltar.</p><button class="btn gold" data-act="ok" style="width:100%">Ok</button>`, {
        ok: () => {
          closeModal();
          nav.room();
        },
      });
    }
  } else {
    leaveRoom(false);
    openModal(`<h2>A sala foi fechada</h2><p class="muted">O anfitrião saiu.</p><button class="btn gold" data-act="ok" style="width:100%">Ok</button>`, {
      ok: () => {
        closeModal();
        nav.together();
      },
    });
  }
}

function onMsg(m: Msg, from: string) {
  if (!room) return;
  if (room.host) {
    switch (m.t) {
      case 'hello':
        sendState();
        if (room.phase === 'playing' && game) room.link.send({ t: 'log', level: game.level, hostWho: room.hostWho, log: game.log });
        break;
      case 'in':
        if (game && !game.ended) commit((1 - room.hostWho) as Who, m.d as Dir);
        break;
      case 'sync?':
        if (game) room.link.send({ t: 'log', level: game.level, hostWho: room.hostWho, log: game.log });
        break;
      case 'retry':
        if (game) hostStart(game.level);
        break;
      case 'bye':
        mateGone();
        break;
    }
    return;
  }
  // Convidado.
  switch (m.t) {
    case 'state': {
      room.hostWho = m.hostWho as Who;
      room.level = m.level as number;
      if (m.phase === 'playing' && !game) room.link.send({ t: 'sync?' });
      changed();
      break;
    }
    case 'start':
      room.hostWho = m.hostWho as Who;
      startGame(m.level as number);
      break;
    case 'mv':
      onMove(m.seq as number, m.c as string);
      break;
    case 'no':
      if (game) {
        game.waiting = Math.max(0, game.waiting - 1);
        blocked(myWho(), m.d as Dir);
      }
      break;
    case 'log':
      room.hostWho = m.hostWho as Who;
      resync(m.level as number, m.log as string);
      break;
    case 'lobby':
      room.phase = 'lobby';
      endGame();
      closeModal();
      changed();
      nav.room();
      break;
    case 'full':
      if (m.to === room.me.id) {
        leaveRoom(false);
        toast('Essa sala já está cheia.');
        nav.together();
      }
      break;
    case 'bye':
      mateGone();
      break;
  }
  void from;
}

// =====================================================================
// Partida
// =====================================================================

setPlayOverride({
  active: () => !!game,
  input: (d, repeat) => onInput(d, repeat),
  pause: () => pauseMenu(),
  restart: () => askRestart(),
});

function startGame(level: number) {
  if (!room) return;
  const L = COOP_LEVELS[level];
  room.phase = 'playing';
  room.level = level;
  const start = settle(parseCoop(L));
  game = { level, start, state: start, log: '', ended: false, anim: Promise.resolve(), pending: 0, waiting: 0, syncing: false };
  const scene = boardScene();
  const brasa = playerOf(0);
  const geada = playerOf(1);
  scene.setOutfit(brasa?.skin ?? 'classic', brasa?.pick ?? 'basic');
  scene.setMateOutfit(geada?.skin ?? 'polar', geada?.pick ?? 'basic');
  hideScreen();
  closeModal();
  scene.setRendering(true);
  $('#hud').hidden = false;
  $('#hud').dataset.mode = 'coop';
  $('#hud').style.setProperty('--mode', COLOR);
  $('#app').style.setProperty('--accent', REGIONS[L.region].accent);
  scene.setModeColor(COLOR);
  setBoardBackground(L.region);
  $('#hud-depth').hidden = true;
  const tip = $('#tip-banner');
  tip.hidden = false;
  tip.innerHTML = `<b>${roleMark(myWho())} Você é o ${ROLE_NAME[myWho()]}</b> ${esc(L.tip)}`;
  tip.classList.add('auto-hide');
  // A dica some sozinha depois de alguns segundos para o tabuleiro ganhar espaço; tocar nela também fecha.
  clearTimeout(tipTimer);
  tipTimer = window.setTimeout(() => hideTip(), 6000);
  tip.onclick = () => hideTip();
  setMusicScene('game');
  hud();
  relayout();
  scene.loadBoard(start, L.region);
  // Fases com bombas, gêiseres ou rastejadores: o relógio é do anfitrião e vai no histórico.
  clearInterval(clock);
  if (room.host && isTimed(start)) clock = window.setInterval(hostTick, TICK_MS);
  changed();
}

/** Anfitrião: um tique do relógio do mundo, repassado como um movimento numerado. */
let tipTimer = 0;
function hideTip() {
  clearTimeout(tipTimer);
  const tip = $('#tip-banner');
  if (tip.hidden) return;
  tip.hidden = true;
  tip.onclick = null;
  relayout();
}

function hostTick() {
  if (!game || !room?.host || game.ended) return;
  if (game.pending > 2) return;
  commit(0, 4);
}

/** Movimentos de verdade (os tiques do relógio não contam). */
const movesOf = (log: string) => log.replace(/W/g, '').length;

function endGame() {
  clearInterval(clock);
  if (!game) return;
  game = null;
  $('#hud').hidden = true;
  clearTimeout(tipTimer);
  $('#tip-banner').hidden = true;
  $('#tip-banner').onclick = null;
  boardScene().setRendering(false);
  setMusicScene('menu');
  void pushStats();
}

function hud() {
  if (!game || !room) return;
  const L = COOP_LEVELS[game.level];
  const s = game.state;
  const mode = $('#hud-mode');
  if (mode.querySelector('b')?.textContent !== 'Dupla') {
    mode.innerHTML = `<i>${actionIcon('friends')}</i><b>Dupla</b>`;
  }
  const location = $('#hud-location');
  const phase = `fase ${game.level + 1}/${COOP_LEVELS.length}`;
  if (location.textContent !== phase) location.textContent = phase;
  $('#hud-name').textContent = L.name;
  $('#hud-gems b').textContent = `${s.gems}/${s.need}`;
  $('#hud-gems').classList.toggle('done', s.gems >= s.need);
  const mv = movesOf(game.log);
  $('#hud-moves b').textContent = String(mv);
  $('#hud-moves small').textContent = 'MOV';
  $('#hud-par').textContent = L.par ? `/${L.par}` : '';
  $('#hud-moves').classList.toggle('over', !!L.par && mv > L.par);
  const me = myWho();
  const chip = (w: Who) => {
    const p = playerOf(w);
    return `<span class="chip role ${w === 0 ? 'r-fire' : 'r-frost'} ${w === me ? 'me' : ''}">${roleMark(w)} <span class="coop-role-name">${esc(p?.name || 'Explorador')}</span><small class="coop-role-label">${ROLE_NAME[w]}${w === me ? ' · Você' : ''}</small></span>`;
  };
  const chips = $('#hud-chips');
  const html = chip(0) + chip(1) + (s.keys > 0 ? `<span class="chip" aria-label="${s.keys} chaves">${actionIcon('key')} ${s.keys}</span>` : '');
  if (chips.innerHTML !== html) chips.innerHTML = html;
  $('#hud [data-act=undo]').hidden = true;
  $('#hud [data-act=dynamite]').hidden = true;
  $('#hud [data-act=wait]').hidden = true;
  $('#hud [data-act=restart]').hidden = false;
}

function onInput(d: Dir, repeat: boolean) {
  if (!game || !room || game.ended || modalOpen() || d === 4 || game.syncing) return;
  if (repeat && game.pending > 0) return;
  if (game.pending >= 2) return;
  if (room.host) commit(myWho(), d);
  else {
    if (game.waiting >= 2) return;
    game.waiting++;
    room.link.send({ t: 'in', d });
  }
}

/** Anfitrião: aplica um movimento e repassa ao convidado. */
function commit(who: Who, d: Dir) {
  if (!game || !room?.host) return;
  if (!apply(who, d)) {
    if (who === myWho()) blocked(who, d);
    else room.link.send({ t: 'no', d });
    return;
  }
  room.link.send({ t: 'mv', seq: game.log.length, c: game.log[game.log.length - 1] });
}

/** Convidado: chegou o movimento número `seq` do anfitrião. */
function onMove(seq: number, c: string) {
  if (!game || !room) return;
  if (seq <= game.log.length) return;
  if (seq > game.log.length + 1) return requestSync();
  const [{ who, d }] = decodeCoop(c);
  if (who === myWho() && d !== 4) game.waiting = Math.max(0, game.waiting - 1);
  if (!apply(who, d)) requestSync();
}

function requestSync() {
  if (!game || !room || game.syncing) return;
  game.syncing = true;
  room.link.send({ t: 'sync?' });
}

/** Refaz o tabuleiro a partir do histórico completo (entrou no meio ou perdeu mensagens). */
function resync(level: number, log: string) {
  if (!game || game.level !== level) startGame(level);
  if (!game) return;
  let s: State | null = game.start;
  for (const { who, d } of decodeCoop(log)) {
    const n: State | null = coopStep(s!, who, d, undefined, true);
    if (!n) break;
    s = n;
  }
  game.state = s!;
  game.log = log;
  game.syncing = false;
  game.waiting = 0;
  game.pending = 0;
  game.anim = Promise.resolve();
  game.ended = s!.won || !!s!.dead;
  boardScene().snap(s!);
  hud();
  if (s!.won) win();
  else if (s!.dead) death(s!, null);
}

function apply(who: Who, d: Dir): boolean {
  if (!game) return false;
  const rec: Recorder = { events: [], frames: [] };
  const next = coopStep(game.state, who, d, rec, true);
  if (!next) return false;
  const g = game;
  g.state = next;
  g.log += encodeMove(who, d);
  g.pending++;
  if (next.won || next.dead) g.ended = true;
  const scene = boardScene();
  g.anim = g.anim.then(async () => {
    if (game !== g) return;
    if (rec.events.some((e) => e.t === 'hit' || e.t === 'lit')) scene.bump(d, true, who);
    await scene.play(rec.frames, next, rec.events);
    if (game !== g) return;
    g.pending--;
    hud();
    if (next.won) win();
    else if (next.dead) death(next, rec);
  });
  return true;
}

function blocked(who: Who, d: Dir) {
  sfx('blocked');
  boardScene().bump(d, false, who);
}

const COOP_DEATH: Record<DeathReason, string> = {
  crush: 'esmagado por uma rocha',
  lava: 'caiu na lava',
  spikes: 'pisou nos espinhos',
  geyser: 'pego pelo gêiser',
  crawler: 'encostou num rastejador',
  blast: 'pego pela explosão',
  shade: 'pego por um vulto',
  sting: 'picado pela vespa',
};

function death(s: State, rec: Recorder | null) {
  if (!game || !room) return;
  const ev = rec?.events.find((e) => e.t === 'death');
  const who: Who = ev && ev.t === 'death' ? deadWho(s, ev.a) : 0;
  const host = room.host;
  const finished = game;
  setTimeout(() => {
    if (game !== finished || !room) return;
    openModal(
      `<div class="skull">${actionIcon('alert')}</div><h2>${roleMark(who)} ${who === myWho() ? 'Você' : esc(playerOf(who)?.name ?? 'Seu parceiro')}: ${COOP_DEATH[s.dead!]}</h2>
       <p class="muted">Uma morte encerra a tentativa dos dois. Tentem de novo juntos.</p>
       <div class="col">
         <button class="btn gold" data-act="retry">${actionIcon('restart')} Tentar de novo</button>
         ${host ? roomBack : ''}
         ${quitButton}
       </div>`,
      {
        retry: (b) => {
          if (room?.host) hostStart(game!.level);
          else {
            room?.link.send({ t: 'retry' });
            b.setAttribute('disabled', '');
            b.textContent = 'Esperando o anfitrião…';
          }
        },
        lobby: () => backToLobby(),
        quit: () => quitRoom(),
      },
      { cls: 'blocking' },
    );
  }, prefersReducedMotion() ? 100 : 360);
}

function win() {
  if (!game || !room) return;
  const L = COOP_LEVELS[game.level];
  const moves = movesOf(game.log);
  const par = L.par ?? moves;
  const got = moves <= par ? 3 : moves <= Math.ceil(par * 1.35) ? 2 : 1;
  const prev = save.coop.stars[L.id] ?? 0;
  const first = !prev;
  markPlayedToday();
  if (got > prev) save.coop.stars[L.id] = got;
  let up = 0;
  if (first) {
    save.diamonds += 5;
    up = addXp(60);
  }
  persist();
  void pushStats();
  const next = game.level + 1 < COOP_LEVELS.length ? game.level + 1 : -1;
  const host = room.host;
  const finished = game;
  setTimeout(() => {
    if (game !== finished || !room) return;
    openModal(
      `<small class="eyebrow">Modo Dupla · fase ${game.level + 1}</small><h2>${esc(L.name)}: concluída!</h2>
       <div class="big-stars">${stars(got)}</div>
       <p>${moves} movimentos dos dois · meta ${par}</p>
       ${first ? `<span class="reward">${coopGem} +5</span><span class="reward">${actionIcon('xp')} +60 XP</span>` : ''}
       ${up ? `<p class="muted small">Subiu de nível! +${up * 10} ${coopGem}</p>` : ''}
       <div class="col" style="margin-top:12px">
         ${
           host
             ? `${next >= 0 ? '<button class="btn gold" data-act="next">Próxima fase ›</button>' : '<p class="muted">Vocês terminaram todas as fases da Dupla!</p>'}
                <button class="btn stone" data-act="retry">${actionIcon('restart')} Jogar de novo</button>
                ${roomBack}`
             : `<p class="muted">Esperando ${esc(room.mate?.name ?? 'o anfitrião')} escolher a próxima…</p>`
         }
         ${quitButton}
       </div>`,
      {
        next: () => hostStart(next),
        retry: () => hostStart(game!.level),
        lobby: () => backToLobby(),
        quit: () => quitRoom(),
      },
      { cls: 'blocking' },
    );
  }, prefersReducedMotion() ? 160 : 700);
}

function askRestart() {
  if (!game || !room) return;
  if (room.host) hostStart(game.level);
  else {
    room.link.send({ t: 'retry' });
    toast('Pedido de recomeçar enviado.');
  }
}

function backToLobby() {
  if (!room?.host) return;
  room.phase = 'lobby';
  room.link.send({ t: 'lobby' });
  endGame();
  closeModal();
  changed();
  nav.room();
}

function quitRoom() {
  closeModal();
  leaveRoom();
  nav.together();
}

function pauseMenu() {
  if (!game || !room || modalOpen()) return;
  const host = room.host;
  openModal(
    `<small class="eyebrow" style="color:${COLOR}">${actionIcon('friends')} Modo Dupla</small><h2>Pausa</h2>
     <p class="muted coop-pause-note">${actionIcon('clock')} O jogo não para para o seu parceiro.</p>
     <div class="col">
       <button class="btn gold" data-act="resume">${actionIcon('play')} Continuar</button>
       <button class="btn stone" data-act="restart">${actionIcon('restart')} ${host ? 'Recomeçar (os dois)' : 'Pedir para recomeçar'}</button>
       ${host ? roomBack : ''}
       ${quitButton}
     </div>`,
    {
      resume: () => closeModal(),
      restart: () => {
        closeModal();
        askRestart();
      },
      lobby: () => backToLobby(),
      quit: () => quitRoom(),
    },
  );
}

/** Convite recebido: faixa no alto da tela (não trava o jogo). Um toque em Entrar e você está na sala. */
let bannerTimer = 0;
export function showInvite(inv: Invite) {
  if (room && room.code === inv.code) return;
  sfx('key');
  haptic('medium');
  document.querySelector('.invite-banner')?.remove();
  clearTimeout(bannerTimer);
  const face = inv.from.skin ? minerPreview(inv.from.skin, inv.from.pick ?? 'basic', 96, 'face') : '';
  const el = document.createElement('div');
  el.className = 'invite-banner';
  el.classList.toggle('ib-still', prefersReducedMotion());
  el.setAttribute('role', 'region');
  el.setAttribute('aria-label', 'Convite de Dupla');
  el.innerHTML = `${face ? `<img src="${face}" alt="">` : `<span class="ib-ic">${actionIcon('friends')}</span>`}
    <div class="ib-text" role="status"><small>Convite de Dupla</small><b>${esc(inv.from.name)} te chamou!</b><span class="ib-code">${actionIcon('code')} Sala <strong>${esc(inv.code)}</strong></span></div>
    <button class="ib-go" data-act="go">${actionIcon('play')} Entrar</button>
    <button class="ib-x" data-act="x" aria-label="Agora não">${actionIcon('close')}</button>`;
  document.body.append(el);
  requestAnimationFrame(() => el.classList.add('in'));
  let expiry = 0;
  let closing = false;
  const close = () => {
    if (closing) return;
    closing = true;
    clearTimeout(expiry);
    if (prefersReducedMotion()) el.remove();
    else {
      el.classList.remove('in');
      setTimeout(() => el.remove(), 300);
    }
  };
  bannerTimer = expiry = window.setTimeout(close, 25000);
  el.addEventListener('click', async (e) => {
    const b = (e.target as HTMLElement).closest<HTMLElement>('[data-act]');
    if (!b) return;
    if (b.dataset.act === 'x') return close();
    b.setAttribute('disabled', '');
    b.textContent = 'Entrando…';
    // Sai do que estiver fazendo e entra na sala.
    if (game) leaveRoom();
    else if (inGame()) quitToMenu();
    closeModal();
    const r = await joinRoom(inv.code);
    close();
    if (r === 'ok') nav.room();
    else toast(r === 'full' ? 'A sala já está cheia.' : r === 'notfound' ? 'A sala não existe mais.' : 'Sem conexão agora.');
  });
}
