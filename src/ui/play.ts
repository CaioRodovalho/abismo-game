import { CAMPAIGN_ART_DIR } from '../game/campaignArt.ts';
import { actionIcon, type ActionIcon } from './actionIcon.ts';
import { prefersReducedMotion } from '../game/visualMotion.ts';
import { relicArt } from './relicArt.ts';
import { GEM_ART } from '../game/assetPaths.ts';
import { applyCard, cardById, drawCards, newRun, RARITY, type CardDef, type RunState } from '../core/cards.ts';
import { MECHANICS, mechanicsIn } from '../core/mechanics.ts';
import { hashSeed, Rng } from '../core/rng.ts';
import type { DeathReason, Dir, GameEvent, Level, RegionId, State } from '../core/types.ts';
import { setMusicScene, sfx } from '../game/audio.ts';
import { BoardScene } from '../game/BoardScene.ts';
import { CAMPAIGN, refreshUnlocks, starsFor } from '../game/campaign.ts';
import { REGION_ORDER } from '../game/regions.ts';
import { generateRoom, roomReady, solveFrom } from '../game/jobs.ts';
import { decodePath } from '../core/solver.ts';
import {
  markPlayedToday,
  titleOf,
  totalStars,
  regionMastered,
  addRelic,
  addXp,
  DAILY_ENTRY,
  DAILY_REWARD,
  dailyLimit,
  dailyStatus,
  dayKey,
  MAX_ENERGY,
  RELIC_SET_GEMS,
  rollRelic,
  spendEnergy,
  trackMission,
} from '../game/meta.ts';
import { setSpecialStatus, specialById, specialChambers, specialLimit, specialStatus, type SpecialDef } from '../game/events.ts';
import { dailyLevel, poolFallback, poolRoom, roomRegion } from '../game/pool.ts';
import { REGIONS } from '../game/regions.ts';
import { haptic } from '../game/platform.ts';
import { persist, save } from '../game/save.ts';
import { Session } from '../game/session.ts';
import { animateRewards, costPop, gemBurst } from './fx.ts';
import { $, artIcon, bind, cardIcon, closeModal, esc, hideScreen, mechanicIcon, modalOpen, openModal, stars, toast } from './dom.ts';
import { nav } from './nav.ts';
import { pushStats, submitDaily, trackLevel } from '../online/online.ts';
import { walletHtml } from './wallet.ts';
import { dailyShareText, shareText } from './share.ts';

const GEM = `<img src="${GEM_ART}" alt="diamantes">`;
const BOLT = '<img src="assets/ui/ico-energy-abismo.svg" alt="energia">';
/** Cargas de desfazer por tentativa numa fase da campanha (voltam ao recomeçar). */
const LEVEL_UNDOS = 3;
/** Intervalo do tempo que corre sozinho nas cavernas com criaturas, bombas e gêiseres. */
const TICK_MS = 900;

const DEATH_TEXT: Record<DeathReason, string> = {
  crush: 'Esmagado pelas rochas!',
  lava: 'Caiu na lava!',
  spikes: 'Pisou nos espinhos!',
  geyser: 'Atingido pelo gêiser!',
  crawler: 'Pego pelo rastejador!',
  blast: 'Pego pela explosão!',
  shade: 'Pego por um vulto no escuro!',
  sting: 'Picado pela vespa!',
};

type Mode = 'campaign' | 'expedition' | 'daily' | 'special' | 'creative';

/** Como cada modo se apresenta durante a partida (etiqueta, ícone e cor). */
const MODE_LOOK: Record<Mode, { label: string; icon: ActionIcon; color: string }> = {
  campaign: { label: 'Fases', icon: 'pickaxe', color: '#ffc35a' },
  expedition: { label: 'Infinito', icon: 'map', color: '#59e0ff' },
  daily: { label: 'Puzzle do dia', icon: 'clock', color: '#c890ff' },
  special: { label: 'Desafio', icon: 'badge', color: '#ff7a7a' },
  creative: { label: 'Criativo', icon: 'edit', color: '#7fe08a' },
};

const BOARD_BG: Record<RegionId, string> = { forest: 'scenes/forest-board.webp', ice: 'exp-ice.webp', fire: 'region-fire.webp', crystal: 'exp-crystal.webp', fungi: 'region-fungi.webp', mine: 'region-mine.webp', shadow: 'region-shadow.webp', ruins: 'region-ruins.webp', hive: 'region-hive.webp' };

export function setBoardBackground(region: RegionId, editor = false, campaignArt = false) {
  const root = $('#game-root');
  $('#hud').classList.toggle('campaign-essencia', campaignArt);
  if (campaignArt) {
    root.classList.remove('illustrated');
    const biome = `url(assets/ui/${BOARD_BG[region]})`;
    const art = region === 'forest' ? `url(${CAMPAIGN_ART_DIR}/cavern.webp), ${biome}` : biome;
    root.style.backgroundImage = `linear-gradient(180deg, #070e15a6, #0a152638 36%, #070e1540 70%, #070e15a6), ${art}`;
    return;
  }
  const illustrated = region === 'ruins' || region === 'hive';
  const forestShade = editor
    ? 'rgba(5,9,18,.72), rgba(5,9,18,.84)'
    : 'rgba(5,9,18,.34), rgba(5,9,18,.5)';
  const standardShade = editor ? 'rgba(5,9,18,.8), rgba(5,9,18,.92)' : 'rgba(5,9,18,.78), rgba(5,9,18,.9)';
  const shade = illustrated
    ? 'rgba(5,9,18,.83), rgba(5,9,18,.46) 42%, rgba(5,9,18,.72)'
    : region === 'forest' ? forestShade : standardShade;
  root.classList.toggle('illustrated', illustrated);
  root.style.backgroundImage = `linear-gradient(180deg, ${shade}), url(assets/ui/${BOARD_BG[region]})`;
}

let scene: BoardScene;

/**
 * Outra partida que assume o tabuleiro e o HUD (Modo Juntos). Enquanto `active()`,
 * gestos, pausa e recomeçar vão para ela, não para a partida solo.
 */
export interface PlayOverride {
  active(): boolean;
  input(d: Dir, repeat: boolean): void;
  pause(): void;
  restart(): void;
}
let override: PlayOverride | null = null;
export const setPlayOverride = (o: PlayOverride | null) => void (override = o);
const overriding = () => !!override?.active();
/** A cena do tabuleiro (para o Modo Juntos). */
export const boardScene = () => scene;
let session: Session | null = null;
let mode: Mode = 'campaign';
let region: RegionId = 'forest';
/** Recorde do Infinito quando a descida começou (para mostrar o quanto falta). */
let runStartBest = 0;
let levelIndex = 0;
let run: RunState | null = null;
let revives = 0;
let queued: Dir | null = null;
let ended = false;
/** Cargas de desfazer restantes nesta tentativa (campanha). */
let undosLeft = LEVEL_UNDOS;
let tickTimer = 0;
/** Puzzle diário: todo gesto conta, inclusive os bloqueados. */
let gestures = 0;
let gestureLimit = 0;
let dailyStart = 0;
/** Expedição especial: 3 câmaras seguidas. */
let special: SpecialDef | null = null;
let chambers: Level[] = [];
let chamber = 0;
let moveLimit = 0;

export function initPlay(board: BoardScene) {
  scene = board;
  scene.onInput = (d, repeat) => input(d, repeat);
  scene.gemTarget = () => {
    const r = $('#hud-gems').getBoundingClientRect();
    return BoardScene.cssToCanvas(r.left + 16, r.top + r.height / 2);
  };
  bind($('#hud'), {
    pause: () => pause(),
    undo: () => (overriding() ? undefined : undo()),
    restart: () => (overriding() ? override!.restart() : restartConfirm()),
    dynamite: () => (overriding() ? undefined : blast()),
    // Tempo congelado: fica parado e deixa o mundo andar um turno (bichos, pavio, gêiseres).
    wait: () => (overriding() || !frozen() ? undefined : void input(4)),
    'run-cards': () => showRunCards(),
  });
  window.addEventListener('keydown', (e) => {
    if ((!session && !overriding()) || modalOpen() || $('#hud').hidden) return;
    const map: Record<string, Dir> = { ArrowUp: 0, KeyW: 0, ArrowRight: 1, KeyD: 1, ArrowDown: 2, KeyS: 2, ArrowLeft: 3, KeyA: 3 };
    if (overriding()) {
      if (e.code in map) {
        e.preventDefault();
        override!.input(map[e.code], e.repeat);
      } else if (e.code === 'Escape') override!.pause();
      return;
    }
    if (e.code in map) {
      e.preventDefault();
      // Tecla segurada não enfileira passos extras (evita andar demais).
      input(map[e.code], e.repeat);
    } else if (e.code === 'KeyZ' || e.code === 'Backspace') undo();
    else if (e.code === 'KeyR') restartConfirm();
    else if (e.code === 'Escape') pause();
  });
}

/** Área livre para o tabuleiro, em px do canvas. */
export function boardRect() {
  const hud = $('#hud');
  const top = hud.hidden ? 0 : $('.hud-top', hud).getBoundingClientRect().bottom;
  const chips = $('#hud-chips');
  const chipsBottom = chips.childElementCount ? chips.getBoundingClientRect().bottom : top;
  const depth = $('#hud-depth');
  const depthBottom = depth.hidden ? top : depth.getBoundingClientRect().bottom;
  const tip = $('#tip-banner');
  const tipBottom = tip.hidden ? top : tip.getBoundingClientRect().bottom;
  const bottom = hud.hidden ? window.innerHeight : $('.hud-bottom', hud).getBoundingClientRect().top;
  const pad = 12;
  const a = BoardScene.cssToCanvas(pad, Math.max(top, depthBottom, tipBottom, chipsBottom) + pad);
  const b = BoardScene.cssToCanvas(window.innerWidth - pad, bottom - pad);
  return { x: a.x, y: a.y, w: b.x - a.x, h: b.y - a.y };
}

export function relayout() {
  scene?.setRect(boardRect());
}

// ---------- Início de partidas ----------

/** Energia para entrar numa fase: fases já concluídas são grátis. */
export function campaignCost(r: RegionId, index: number) {
  return save.stars[CAMPAIGN[r][index].id] ? 0 : 1;
}

export function playCampaign(r: RegionId, index: number) {
  const cost = campaignCost(r, index);
  if (cost && !spendEnergy()) return leave(() => nav.energy(() => playCampaign(r, index)));
  mode = 'campaign';
  run = null;
  region = r;
  levelIndex = index;
  // O explorador fica na trilha onde o jogador entrou (até repetindo fase já concluída).
  save.lastPlayed = { region: r, index };
  persist();
  start(CAMPAIGN[r][index]);
  if (cost) costPop(document.querySelector('#hud-chips .chip.energy'), `${BOLT} −1`);
}

/** Modo Criativo: testar a própria caverna (para publicar) ou jogar a de outro jogador. */
export interface CreativeHooks {
  kind: 'test' | 'play';
  /** Venceu: recebe os movimentos (a tela de resultado é de quem chamou). */
  onWin(moves: number): void;
  /** Saiu sem vencer. */
  onLeave(): void;
}
let creative: CreativeHooks | null = null;

export function playCreative(level: Level, hooks: CreativeHooks) {
  mode = 'creative';
  run = null;
  region = level.region;
  creative = hooks;
  start(level);
}

/** Sai de uma partida do Criativo para quem chamou. */
function leaveCreative() {
  const h = creative;
  creative = null;
  leave(() => h?.onLeave());
}

/** Modo Infinito: todas as camadas misturadas, uma diferente a cada caverna. */
export function playExpedition() {
  if (!spendEnergy()) return leave(() => nav.energy(() => playExpedition()));
  mode = 'expedition';
  revives = 0;
  runStartBest = save.infiniteBest;
  const seed = (Date.now() ^ (Math.random() * 1e9)) >>> 0;
  region = roomRegion(seed, 1);
  run = newRun('mix', seed);
  // Enquanto as primeiras cavernas vêm prontas do banco, o gerador já adianta as primeiras
  // que vão precisar ser criadas (lá pela caverna 30). Quando chegar nelas, já estão prontas.
  let first = 1;
  while (first < 400 && poolRoom(roomRegion(seed, first), first, seed)) first++;
  prefetch(seed, first);
  descend();
}

/** Quantas cavernas geradas ficam adiantadas na fila. */
const AHEAD = 3;
/** Quanto tempo esperar a caverna gerada antes de usar uma do banco (ms). */
const WAIT_GENERATED = 1800;

/** Gera em segundo plano as próximas cavernas que não vêm do banco, a partir de `from`. */
function prefetch(seed: number, from: number) {
  let queued = 0;
  for (let r = from; r < from + 40 && queued < AHEAD; r++) {
    const reg = roomRegion(seed, r);
    if (poolRoom(reg, r, seed)) continue;
    void generateRoom(reg, r, seed);
    queued++;
  }
}

/** Puzzle diário: paga a entrada e marca a tentativa do dia. */
export function playDaily() {
  if (dailyStatus() !== 'none') return toast('Você já usou a tentativa de hoje.');
  if (save.diamonds < DAILY_ENTRY) return toast('Diamantes insuficientes.');
  save.diamonds -= DAILY_ENTRY;
  save.daily = { day: dayKey(), status: 'playing' };
  persist();
  const level = dailyLevel(dayKey());
  mode = 'daily';
  run = null;
  region = level.region;
  gestures = 0;
  gestureLimit = dailyLimit(level.par ?? 30);
  start(level);
  dailyStart = Date.now();
}

/** Expedição especial: paga a entrada e joga as 3 câmaras da semana. */
export function playSpecial(id: string) {
  const sp = specialById(id);
  if (specialStatus(id) !== 'none') return toast('Você já jogou este desafio hoje.');
  if (save.diamonds < sp.entry) return toast('Diamantes insuficientes.');
  save.diamonds -= sp.entry;
  setSpecialStatus(id, 'lost');
  mode = 'special';
  run = null;
  special = sp;
  region = sp.region;
  chambers = specialChambers(sp);
  chamber = 0;
  startChamber();
}

function startChamber() {
  const lvl = chambers[chamber];
  moveLimit = special?.limit ? specialLimit(lvl.par ?? 20) : 0;
  start(lvl);
}

async function descend() {
  if (!run) return;
  const room = run.room;
  region = roomRegion(run.seed, room);
  hideScreen();
  openModal(
    `<div class="loading"><img class="shaft-mark" src="icons/abismo-brand-192.png" alt="" width="54" height="54"><p class="shaft-label">Mais fundo · ${room * INF_METERS} m</p><h2>Caverna ${room}</h2><p>Descendo para ${esc(REGIONS[region].name)}…</p></div>`,
    {},
    { cls: 'blocking' },
  );
  const seed = run.seed;
  const here = region;
  // 1) Banco pronto. 2) Caverna gerada em segundo plano (espera no máximo ~2 s).
  // 3) Se ainda não ficou pronta, uma caverna difícil do banco na hora: ninguém fica esperando.
  let level = poolRoom(here, room, seed);
  if (!level) {
    const gen = generateRoom(here, room, seed);
    level = roomReady(here, room, seed)
      ? await gen
      : await Promise.race([gen, new Promise<null>((r) => setTimeout(() => r(null), WAIT_GENERATED))]);
    level ??= poolFallback(here, room, seed);
  }
  // Mantém as próximas cavernas sendo geradas enquanto o jogador pensa nesta.
  prefetch(seed, room + 1);
  if (!run || run.room !== room) return;
  // Só a geração da próxima caverna determina a espera.
  closeModal();
  if (!level) {
    toast('Não foi possível gerar a caverna. Tente novamente.');
    nav.home();
    return;
  }
  start(level);
}

function start(level: Level) {
  hideScreen();
  closeModal();
  ended = false;
  queued = null;
  undosLeft = LEVEL_UNDOS;
  session = new Session(level, run ? 'expedition' : 'campaign', run ?? undefined);
  scene.setOutfit(save.skin, save.pick, mode === 'campaign' && level.id === 'forest-1');
  scene.setRendering(true);
  $('#hud').hidden = false;
  $('#app').style.setProperty('--accent', REGIONS[region].accent);
  $('#hud').dataset.mode = mode;
  $('#hud').style.setProperty('--mode', MODE_LOOK[mode].color);
  scene.setModeColor(MODE_LOOK[mode].color);
  const campaignArt = mode === 'campaign';
  setBoardBackground(region, false, campaignArt);
  const tip = $('#tip-banner');
  const tipText =
    mode === 'daily'
      ? `Termine em até ${gestureLimit} gestos. Sem desfazer!`
      : mode === 'special'
        ? `Câmara ${chamber + 1}/3 · ${special!.rule}. ${special!.undo ? 'Dá para desfazer até depois de morrer.' : 'Morrer encerra o desafio.'}`
        : mode === 'creative' && creative?.kind === 'test'
          ? 'Vença a sua caverna para poder publicar. Sem desfazer, igual para quem for jogar. Seus movimentos viram o recorde a bater.'
          : level.tip;
  tip.hidden = !tipText;
  tip.classList.remove('hint-on');
  tip.innerHTML = tipText ? `<b>${mode === 'daily' ? 'Desafio' : mode === 'special' ? 'Regra' : 'Lembrete'}</b> ${esc(tipText)}` : '';
  myDirs = [];
  if (mode === 'campaign') trackLevel(level.id, 'try');
  if (hint && (mode !== 'campaign' || hint.id !== level.id)) hint = null;
  if (hint) renderHint();
  setMusicScene('game');
  hud();
  relayout();
  scene.loadBoard(session.state, region, true, campaignArt);
  if (mode !== 'daily' && mode !== 'special') introduce(level, session.state);
  stopClock();
  armTick();
}

// ---------- O tempo corre sozinho ----------

/** Carta "Visão do Guardião" numa caverna com tempo: o mundo só anda quando o jogador age. */
const frozen = () => !!session?.timed && !!run?.freeze;

/** Intervalo do tempo nesta caverna (0 = parado). */
function tickInterval() {
  if (!session?.timed) return 0;
  if (run?.freeze) return 0;
  return TICK_MS * 1.4 ** (run?.slow ?? 0);
}

/**
 * Agenda o próximo passo do mundo. O relógio tem ritmo fixo: os passos do jogador
 * não reiniciam nem aceleram a contagem (`retry` = tentar de novo logo, ex.: animação em curso).
 */
function armTick(retry = false) {
  const ms = tickInterval();
  if (!ms || ended || !session) {
    clearTimeout(tickTimer);
    tickTimer = 0;
    return;
  }
  if (tickTimer && !retry) return;
  clearTimeout(tickTimer);
  tickTimer = window.setTimeout(() => {
    tickTimer = 0;
    void autoTick();
  }, retry ? 120 : ms);
  const ring = document.querySelector<HTMLElement>('#hud-chips .chip.time i');
  if (ring) {
    ring.style.animation = 'none';
    void ring.offsetWidth;
    ring.style.animation = `time-fill ${ms}ms linear forwards`;
  }
}

/** Jogo parado por menu, pausa ou app em segundo plano. */
const halted = () => modalOpen() || !$('#screen').hidden || document.hidden || $('#hud').hidden;

async function autoTick() {
  if (!session || ended) return;
  if (halted()) return armTick();
  if (scene.busy) return armTick(true);
  const r = session.tick();
  if (!r) return armTick();
  track(r.rec.events);
  await scene.play(r.rec.frames, r.next, r.rec.events);
  hud();
  if (r.next.won) return win();
  if (r.next.dead) return death(r.next.dead);
  const q = queued;
  queued = null;
  if (q !== null) void input(q);
  else armTick();
}

/** Mostra a ficha de mecânicas que o jogador ainda não viu. */
function introduce(level: Level, s: State) {
  const found = [...new Set([...(level.intro ?? []), ...mechanicsIn(s)])].filter((m) => MECHANICS[m] && !save.seenMechanics.includes(m));
  if (session?.timed && !save.seenMechanics.includes('wait') && !found.includes('wait')) found.push('wait');
  if (!found.length) return;
  save.seenMechanics.push(...found);
  persist();
  sfx('rare');
  openModal(
    `<div class="intro"><small class="eyebrow">${found.length > 1 ? 'Novas mecânicas' : 'Nova mecânica'}</small>
     ${found.map((m) => `<div class="mech"><span class="mech-icon">${mechanicIcon(MECHANICS[m])}</span><div><b>${MECHANICS[m].name}</b><p>${MECHANICS[m].desc}</p></div></div>`).join('')}
     <button class="btn gold" data-act="ok">ENTENDI</button></div>`,
    { ok: () => closeModal() },
  );
}

// ---------- HUD ----------

type HudChip = [slot: string, html: string];
const chipMarkup = new WeakMap<HTMLElement, string>();

function syncHudChips(chips: HudChip[]) {
  const bar = $('#hud-chips');
  const rendered = new Map<string, HTMLElement>();
  const wanted = new Set(chips.map(([slot]) => slot));
  for (const el of Array.from(bar.children) as HTMLElement[]) {
    const slot = el.dataset.hudSlot;
    if (!slot || !wanted.has(slot)) el.remove();
    else rendered.set(slot, el);
  }
  let previous: HTMLElement | null = null;
  for (const [slot, html] of chips) {
    let el = rendered.get(slot);
    if (!el || chipMarkup.get(el) !== html) {
      const t = document.createElement('template');
      t.innerHTML = html;
      const fresh = t.content.firstElementChild as HTMLElement;
      if (!el) {
        el = fresh;
        el.dataset.hudSlot = slot;
      } else {
        // Atualizar no mesmo nó preserva o foco do botão de cartas.
        el.className = fresh.className;
        const label = fresh.getAttribute('aria-label');
        if (label) el.setAttribute('aria-label', label);
        else el.removeAttribute('aria-label');
        el.replaceChildren(...fresh.childNodes);
      }
      chipMarkup.set(el, html);
    }
    const target: Element | null = previous ? previous.nextElementSibling : bar.firstElementChild;
    if (target !== el) bar.insertBefore(el, target);
    previous = el;
  }
}

function hud() {
  if (!session) return;
  const s = session.state;
  const lvl = session.level;
  const daily = mode === 'daily';
  if ($('#hud-name').textContent !== lvl.name) $('#hud-name').textContent = lvl.name;
  const sp = mode === 'special';
  const look = MODE_LOOK[mode];
  const where = mode === 'creative'
    ? creative?.kind === 'test'
      ? 'teste'
      : REGIONS[region].name
    : sp
      ? `câmara ${chamber + 1}/3`
      : daily
      ? REGIONS[region].name
      : run
        ? `caverna ${run.room}`
        : `fase ${levelIndex + 1}`;
  const modeTag = $('#hud-mode');
  if (modeTag.querySelector('b')?.textContent !== look.label) {
    modeTag.innerHTML = `<i>${actionIcon(look.icon)}</i><b>${look.label}</b>`;
  }
  const location = $('#hud-location');
  if (location.textContent !== where) location.textContent = where;
  $('#hud-gems b').textContent = `${s.gems}/${s.need}`;
  $('#hud-gems').classList.toggle('done', s.gems >= s.need);
  $('#hud-moves b').textContent = String(daily ? gestures : session.moves);
  // No Puzzle do dia conta gesto (até os bloqueados), não movimento: o rótulo diz isso.
  $('#hud-moves small').textContent = daily ? 'GESTOS' : 'MOV';
  $('#hud-par').textContent = daily ? `/${gestureLimit}` : moveLimit && sp ? `/${moveLimit}` : lvl.par ? `/${lvl.par}` : '';
  $('#hud-moves').classList.toggle('over', daily ? gestureLimit - gestures <= 3 : sp && moveLimit ? moveLimit - session.moves <= 3 : !!lvl.par && session.moves > lvl.par);
  const chips: HudChip[] = [];
  if (mode === 'campaign' || mode === 'expedition') chips.push(['energy', `<span class="chip energy ${save.energy <= 1 ? 'warn' : ''}">${BOLT}${save.energy}/${MAX_ENERGY}</span>`]);
  if (session.timed && run?.freeze) chips.push(['freeze', `<span class="chip">${actionIcon('clock')} Tempo congelado</span>`]);
  if (s.keys > 0) chips.push(['keys', `<span class="chip" aria-label="${s.keys} chaves">${actionIcon('key')} ${s.keys}</span>`]);
  if (run) {
    chips.unshift(['life', `<span class="chip lives" aria-label="${run.lives} de ${run.maxLives} vidas">${actionIcon('life').repeat(Math.max(0, run.lives))}<i>${actionIcon('life').repeat(Math.max(0, run.maxLives - run.lives))}</i></span>`]);
    chips.push(['runGems', `<span class="chip">${GEM}${run.diamonds}</span>`]);
    if (s.helmet > 0) chips.push(['helm', `<span class="chip" aria-label="Proteção: ${s.helmet}">${actionIcon('armor')} ${s.helmet}</span>`]);
    if (run.cards.length) chips.push(['cards', `<button class="chip" data-act="run-cards">${actionIcon('cards')} ${run.cards.length} cartas</button>`]);
  }
  depthHud();
  syncHudChips(chips);

  const undoBtn = $('[data-act=undo]');
  undoBtn.hidden = daily || (sp && !special!.undo) || mode === 'creative';
  const charges = undoCharges();
  undoBtn.toggleAttribute('disabled', !session.canUndo() || charges === 0);
  $('em', undoBtn).textContent = charges === Infinity ? '' : String(charges);
  $('[data-act=restart]').hidden = daily || (sp && !special!.undo);
  $('[data-act=wait]').hidden = !frozen();
  const dyn = $('[data-act=dynamite]');
  dyn.hidden = !run || run.dynamite <= 0;
  $('em', dyn).textContent = run ? String(run.dynamite) : '';
}

/** Metros por caverna no Infinito (o mesmo passo da trilha das fases). */
const INF_METERS = 12;

/**
 * Painel do Infinito: em que caverna e profundidade você está, em que camada,
 * e quanto falta para o seu recorde (o do começo da descida).
 */
function depthHud() {
  const box = $('#hud-depth');
  box.hidden = !run;
  if (!run) return;
  const room = run.room;
  const best = runStartBest;
  const key = `${room}:${best}:${region}`;
  if (box.dataset.layout === key) return;
  box.dataset.layout = key;
  // Recorde = maior caverna concluída. Bater = concluir a caverna best + 1.
  const left = best + 2 - room;
  const pct = best ? Math.min(100, ((room - 1) / (best + 1)) * 100) : 100;
  const state = !best ? 'first' : left <= 0 ? 'beaten' : left === 1 ? 'close' : 'chase';
  const line =
    state === 'first'
      ? 'Primeira descida: cada caverna é recorde'
      : state === 'beaten'
        ? `🏆 Novo recorde! ${room - 1 - best} além do anterior (${best})`
        : state === 'close'
          ? `🔥 Conclua esta caverna e bata seu recorde (${best})`
          : `Recorde: caverna ${best} · faltam ${left} caverna${left > 1 ? 's' : ''}`;
  box.dataset.state = state;
  box.innerHTML = `<div class="hd-row"><span class="hd-room"><small>Caverna</small><b>${room}</b></span>
      <span class="hd-meta"><b>${room * INF_METERS} m</b><small>${esc(REGIONS[region].name)}</small></span></div>
    <div class="hd-bar"><i style="width:${pct}%"></i>${best ? '<em aria-hidden="true"></em>' : ''}</div>
    <p class="hd-line">${line}</p>`;
}

/** Cargas de desfazer disponíveis agora (Infinity = sem limite). */
function undoCharges() {
  // Criativo: cavernas de jogadores não têm desfazer (senão fica fácil demais). Só recomeçar.
  if (mode === 'creative') return 0;
  if (mode === 'daily') return 0;
  if (mode === 'special') return special?.undo ? Infinity : 0;
  if (run) return run.unlimitedUndo ? Infinity : run.undos;
  return undosLeft;
}

/** Gasta uma carga de desfazer. Retorna false se não houver. */
function spendUndo(): boolean {
  const n = undoCharges();
  if (n <= 0) {
    toast(run ? 'Sem cargas de desfazer. Cartas Fôlego e Mapa dão mais.' : 'Sem desfazer nesta tentativa. Recomeçar devolve as 3 cargas.', 2400);
    haptic('error');
    return false;
  }
  if (n !== Infinity) {
    if (run) run.undos--;
    else undosLeft--;
    costPop($('[data-act=undo]'), '↶ −1');
  }
  return true;
}

// ---------- Jogadas ----------

function track(events: GameEvent[]) {
  if (mode === 'creative') return;
  let digs = 0;
  let gems = 0;
  for (const e of events) {
    if (e.t === 'dig' || e.t === 'hit') digs++;
    if (e.t === 'gem') gems++;
  }
  if (digs) {
    trackMission('digs', digs);
    save.stats.digs += digs;
  }
  if (gems) {
    trackMission('gems', gems);
    save.stats.gems += gems;
  }
}

async function input(d: Dir, repeat = false) {
  if (overriding()) return override!.input(d, repeat);
  if (!session || ended || modalOpen() || (d === 4 && !frozen())) return;
  if (scene.busy) {
    // Só gestos novos entram na fila; arrastar o dedo ou segurar a tecla não acumula passos.
    if (!repeat) queued = d;
    return;
  }
  if (mode === 'daily') gestures++;
  const r = session.move(d);
  if (!r) {
    sfx('blocked');
    scene.bump(d);
    if (mode === 'daily') {
      hud();
      if (gestures >= gestureLimit) dailyFail('Limite de gestos atingido!');
    }
    armTick();
    return;
  }
  if (r.rec.events.some((e) => e.t === 'hit' || e.t === 'lit')) scene.bump(d, true);
  myDirs.push(d);
  if (hint) renderHint();
  track(r.rec.events);
  hud();
  await scene.play(r.rec.frames, r.next, r.rec.events);
  hud();
  if (r.next.won) return win();
  if (r.next.dead) return death(r.next.dead);
  if (mode === 'daily' && gestures >= gestureLimit) return dailyFail('Limite de gestos atingido!');
  if (mode === 'special' && moveLimit && session.moves >= moveLimit) return specialFail('Limite de movimentos atingido!');
  const q = queued;
  queued = null;
  if (q !== null) void input(q);
  else armTick();
}

function undo() {
  if (!session || scene.busy || !session.canUndo() || mode === 'daily' || mode === 'creative') return;
  if (mode === 'special' && !special?.undo) return;
  if (!spendUndo()) return;
  const s = session.undo();
  if (!s) return;
  myDirs.pop();
  if (hint) renderHint();
  queued = null;
  sfx('undo');
  ended = false;
  scene.rewindTo(s);
  hud();
  armTick();
}

function restartConfirm() {
  if (!session || scene.busy || mode === 'daily') return;
  if (mode === 'special' && !special?.undo) return;
  if (session.moves === 0) return;
  if (run) {
    openModal(
      `<h2>Recomeçar a caverna?</h2>
       ${costList([{ icon: '❤', label: 'Vida', value: '−1', note: `restam ${run.lives - 1} de ${run.maxLives}`, kind: 'life' }])}
       <p class="muted small">No Modo Infinito, recomeçar custa 1 vida.</p>
       <div class="row"><button class="btn stone" data-act="no">Cancelar</button><button class="btn danger" data-act="yes">Recomeçar · ❤ −1</button></div>`,
      {
        no: () => closeModal(),
        yes: () => {
          closeModal();
          loseLife();
        },
      },
    );
    return;
  }
  restart();
}

function restart() {
  if (!session) return;
  ended = false;
  queued = null;
  undosLeft = LEVEL_UNDOS;
  myDirs = [];
  if (hint) renderHint();
  if (mode === 'campaign' && session.moves > 0) trackLevel(session.level.id, 'try');
  scene.snap(session.restart());
  hud();
  armTick();
}

async function blast() {
  if (!session || !run || run.dynamite <= 0 || scene.busy || ended) return;
  run.dynamite--;
  stopClock();
  const r = session.blast();
  track(r.rec.events);
  hud();
  await scene.play(r.rec.frames, r.next, r.rec.events);
  hud();
  armTick();
}

// ---------- Custos à vista ----------

interface Cost {
  icon: string;
  label: string;
  value: string;
  note?: string;
  kind: 'energy' | 'life' | 'gem' | 'undo' | 'skill' | 'free';
}

/** Recibo do que a derrota (ou a ação) gastou, para não haver surpresa. */
function costList(costs: Cost[]) {
  return `<div class="costs">${costs
    .map((c) => `<div class="cost ${c.kind}"><span class="cost-ic">${c.icon}</span><span class="cost-label">${c.label}${c.note ? `<small>${c.note}</small>` : ''}</span><b>${c.value}</b></div>`)
    .join('')}</div>`;
}

/** Botão de escolha com o custo escrito embaixo. */
function choice(act: string, title: string, cost: string, primary = false, disabled = false) {
  return `<button class="choice ${primary ? 'primary' : ''}" data-act="${act}" ${disabled ? 'disabled' : ''}><b>${title}</b><small>${cost}</small></button>`;
}

/** Morrer não gasta energia: ela só é usada ao entrar numa fase nova. */
const freeEnergy = (): Cost => ({
  icon: BOLT,
  label: 'Energia',
  value: '0',
  note: 'morrer não gasta energia',
  kind: 'free',
});

// ---------- Fim de fase ----------

function levelUpNote(levels: number) {
  return levels > 0 ? `<div class="unlock">⬆ Subiu de nível! +${levels * 10} 💎</div>` : '';
}

function popStars(m: HTMLElement) {
  m.querySelectorAll('.big-stars .star.on').forEach((el, i) => {
    setTimeout(() => {
      el.classList.add('pop');
      sfx('star', i);
    }, 250 + i * 260);
  });
}

function win() {
  if (!session) return;
  ended = true;
  stopClock();
  if (mode === 'creative') {
    // Criativo não conta para missões (senão daria para criar cavernas fáceis só para isso).
    const moves = session.moves;
    const h = creative;
    creative = null;
    setTimeout(() => leave(() => h?.onWin(moves)), 900);
    return;
  }
  trackMission('caves');
  save.stats.caves++;
  markPlayedToday();
  if (mode === 'daily') return dailyWin();
  if (mode === 'special') return specialWin();
  if (run) return expeditionWin();
  const lvl = session.level;
  const moves = session.moves;
  const got = starsFor(lvl, moves);
  deathsAt.delete(lvl.id);
  hint = null;
  trackLevel(lvl.id, 'win', moves);
  const before = save.stars[lvl.id] ?? 0;
  const titleBefore = titleOf(totalStars()).name;
  const masteredBefore = regionMastered(region);
  let reward = 0;
  if (before === 0) reward += 2;
  if (got > before) reward += got - before;
  save.stars[lvl.id] = Math.max(before, got);
  save.moves[lvl.id] = Math.min(save.moves[lvl.id] ?? Infinity, moves);
  save.diamonds += reward;
  const xp = (before === 0 ? 20 : 6) + got * 5;
  const up = addXp(xp);
  const unlocked = refreshUnlocks();
  const titleNow = titleOf(totalStars()).name;
  const crownNow = !masteredBefore && regionMastered(region);
  // Venceu: o explorador avança para a fase seguinte (ou para o começo da próxima região).
  if (levelIndex + 1 < CAMPAIGN[region].length) save.lastPlayed = { region, index: levelIndex + 1 };
  else {
    const nextR = REGION_ORDER[REGION_ORDER.indexOf(region) + 1];
    if (nextR && save.unlocked.includes(nextR)) save.lastPlayed = { region: nextR, index: 0 };
  }
  persist();
  const hasNext = levelIndex + 1 < CAMPAIGN[region].length;
  // Fim da camada ou camada nova liberada: o botão principal é "Continuar", que mostra o mapa novo.
  const following = REGION_ORDER[REGION_ORDER.indexOf(region) + 1];
  const opened = unlocked[0] ?? (!hasNext && following && save.unlocked.includes(following) ? following : undefined);
  const reveal = !!unlocked.length || !hasNext;
  setTimeout(() => {
    const m = openModal(
      `<small class="eyebrow">${hasNext ? 'Caverna concluída' : `${REGIONS[region].name} concluído!`}</small>
       <h2>${esc(lvl.name)}</h2>
       <div class="big-stars">${stars(got)}</div>
       <p class="moves-line">${moves} movimentos ${lvl.par ? `· meta <b>${lvl.par}</b>` : ''}</p>
       ${got < 3 && lvl.par ? `<p class="muted small">Complete em ${lvl.par} movimentos para 3 estrelas.</p>` : ''}
       ${reward ? `<span class="reward gem-reward" data-gems-reward="${reward}">${GEM} +<b>${reward}</b></span>` : ''}<span class="reward">⭐ +${xp} XP</span>
       ${levelUpNote(up)}
       ${titleNow !== titleBefore ? `<div class="unlock">${artIcon('icon-title.webp')} Novo título: ${titleNow}!</div>` : ''}
       ${crownNow ? `<div class="unlock">${artIcon('icon-crown.webp')} 3 estrelas em todo ${REGIONS[region].name}! Pegue a coroa em Perfil › Medalhas.</div>` : ''}
       ${unlocked.map((r) => `<div class="unlock">🔓 Nova região: ${REGIONS[r].name}!</div>`).join('')}
       ${
         reveal
           ? `<button class="btn gold big" data-act="continue" style="width:100%;margin-top:16px">Continuar</button>
              <div class="row" style="margin-top:12px">
                <button class="btn stone" data-act="again">${actionIcon('restart')} Jogar de novo</button>
                ${hasNext ? '<button class="btn stone" data-act="next">Próxima fase</button>' : ''}
              </div>`
           : `<div class="row">
                <button class="btn stone" data-act="levels">${actionIcon('map')} Mapa</button>
                <button class="btn stone" data-act="again" aria-label="Jogar de novo">${actionIcon('restart')}</button>
                <button class="btn gold" data-act="next">Próxima</button>
              </div>`
       }`,
      {
        levels: () => leave(() => nav.levels(region)),
        again: () => guard(() => playCampaign(region, levelIndex), 0),
        next: () => guard(() => playCampaign(region, levelIndex + 1), campaignCost(region, levelIndex + 1)),
        // Só comemora região que ainda não teve o aviso; senão vai direto até ela na trilha.
        continue: () => leave(() => (opened && !save.seenOpen.includes(opened) ? nav.unlocked(opened) : nav.levels(opened ?? region))),
      },
    );
    popStars(m);
    animateRewards(m, got === 3 ? 420 : 120);
  }, prefersReducedMotion() ? 0 : got === 3 ? 280 : 100);
}

/** Exige energia para começar outra partida (fases já concluídas são grátis). */
function guard(fn: () => void, cost = 1) {
  if (!cost || save.energy > 0) return fn();
  leave(() => nav.energy(fn));
}

/** Guarda o resultado do Puzzle do dia e envia ao placar online (reenvia depois se faltar internet). */
function recordDaily(won: boolean) {
  const log = { day: dayKey(), won, gestures, timeMs: Date.now() - dailyStart, sent: false };
  save.dailyLog = log;
  persist();
  void submitDaily(log.day, won, log.gestures, log.timeMs).then((ok) => {
    if (ok && save.dailyLog === log) {
      log.sent = true;
      persist();
    }
  });
}

const fmtSecs = (ms: number) => `${Math.floor(ms / 60000)}:${String(Math.floor((ms / 1000) % 60)).padStart(2, '0')}`;

function dailyWin() {
  recordDaily(true);
  save.daily = { day: dayKey(), status: 'won' };
  save.diamonds += DAILY_REWARD;
  save.dailyWins++;
  const up = addXp(80);
  persist();
  setTimeout(() => {
    const m = openModal(
      `<small class="eyebrow">Puzzle diário</small><img class="chest-img" src="assets/ui/chest.png" alt=""><h2>Desafio vencido!</h2>
       <div class="big-stars">${stars(3)}</div>
       <p>${gestures} de ${gestureLimit} gestos · ${fmtSecs(save.dailyLog?.timeMs ?? 0)}</p>
       <span class="reward gem-reward" data-gems-reward="${DAILY_REWARD}">${GEM} +<b>${DAILY_REWARD}</b></span><span class="reward">⭐ +80 XP</span>
       ${levelUpNote(up)}
       <button class="btn gold big" data-act="share" style="width:100%;margin-top:16px">📤 Compartilhar resultado</button>
       <div class="row" style="margin-top:10px"><button class="btn stone" data-act="board">🏆 Placar</button><button class="btn stone" data-act="ok">Início</button></div>`,
      { ok: () => leave(() => nav.home()), board: () => leave(() => nav.board()), share: () => void shareText(dailyShareText()) },
    );
    popStars(m);
    animateRewards(m, 1000);
  }, 420);
}

function dailyFail(reason: string) {
  ended = true;
  stopClock();
  recordDaily(false);
  save.daily = { day: dayKey(), status: 'lost' };
  persist();
  setTimeout(() => {
    openModal(
      `<div class="skull">${actionIcon('alert')}</div><h2>${reason}</h2>
       ${costList([
         { icon: '🧩', label: 'Tentativa do dia', value: 'usada', note: 'volta amanhã', kind: 'skill' },
         { icon: GEM, label: 'Entrada', value: `${DAILY_ENTRY}`, note: 'paga ao começar, não volta', kind: 'gem' },
         { icon: BOLT, label: 'Energia', value: '0', note: 'o puzzle do dia não gasta energia', kind: 'free' },
       ])}
       <button class="btn gold" data-act="share" style="width:100%;margin-top:14px">📤 Compartilhar resultado</button>
       <div class="row" style="margin-top:10px"><button class="btn stone" data-act="board">🏆 Placar</button><button class="btn stone" data-act="ok">Início</button></div>`,
      { ok: () => leave(() => nav.home()), board: () => leave(() => nav.board()), share: () => void shareText(dailyShareText()) },
    );
  }, 650);
}

function specialWin() {
  if (!special) return;
  const sp = special;
  if (chamber < 2) {
    setTimeout(() => {
      sfx('key');
      toast(`Câmara ${chamber + 1}/3 concluída!`);
      chamber++;
      startChamber();
    }, 700);
    return;
  }
  setSpecialStatus(sp.id, 'won');
  save.specialWins++;
  save.diamonds += sp.reward;
  const up = addXp(120);
  persist();
  setTimeout(() => {
    const m = openModal(
      `<small class="eyebrow">Desafio da semana</small><img class="chest-img" src="assets/ui/chest.png" alt=""><h2>${esc(sp.name)} concluída!</h2>
       <div class="big-stars">${stars(3)}</div>
       <span class="reward gem-reward" data-gems-reward="${sp.reward}">${GEM} +<b>${sp.reward}</b></span><span class="reward">⭐ +120 XP</span>
       ${levelUpNote(up)}
       <button class="btn gold" data-act="ok" style="width:100%;margin-top:16px">Voltar ao início</button>`,
      { ok: () => leave(() => nav.home()) },
    );
    popStars(m);
    animateRewards(m, 1000);
  }, 420);
}

function specialFail(reason: string) {
  ended = true;
  setTimeout(() => {
    openModal(
      `<div class="skull">${actionIcon('alert')}</div><h2>${reason}</h2>
       ${costList([
         { icon: '🏆', label: 'Tentativa do dia', value: 'usada', note: 'tente de novo amanhã', kind: 'skill' },
         { icon: GEM, label: 'Entrada', value: `${special?.entry ?? 0}`, note: 'paga ao entrar, não volta', kind: 'gem' },
         { icon: BOLT, label: 'Energia', value: '0', note: 'desafios não gastam energia', kind: 'free' },
       ])}
       <button class="btn gold" data-act="ok" style="width:100%;margin-top:14px">Voltar ao início</button>`,
      { ok: () => leave(() => nav.home()) },
    );
  }, 650);
}

function specialDeath(why: DeathReason) {
  if (!special?.undo) return specialFail(DEATH_TEXT[why]);
  setTimeout(() => {
    openModal(
      `<div class="skull">${actionIcon('alert')}</div><h2>${DEATH_TEXT[why]}</h2>
       ${costList([{ icon: BOLT, label: 'Energia', value: '0', note: 'desafios não gastam energia', kind: 'free' }])}
       <div class="choices">
         ${choice('undo', `${actionIcon('undo')} Desfazer`, 'Grátis neste desafio', true)}
         ${choice('quit', 'Desistir', 'Encerra o desafio de hoje')}
       </div>`,
      {
        quit: () => {
          closeModal();
          specialFail('Desafio abandonado');
        },
        undo: () => {
          closeModal();
          undoAfterDeath();
        },
      },
    );
  }, 650);
}

function expeditionWin() {
  if (!run || !session) return;
  const r = run;
  const gain = (1 + r.pouch + Math.floor(r.room / 4)) * r.multiplier;
  r.diamonds += gain;
  save.diamonds += gain;
  if (r.room > save.infiniteBest) save.infiniteBest = r.room;
  const brokeRecord = runStartBest > 0 && r.room === runStartBest + 1;
  const up = addXp(10 + r.room);
  const relic = rollRelic(region, new Rng(hashSeed(r.seed, 'relic', r.room)));
  persist();
  const cleared = r.room;
  r.room++;
  const next = () => {
    if (cleared % 3 === 0) cardChoice(Math.floor(cleared / 3) - 1);
    else void descend();
  };
  setTimeout(() => {
    if (brokeRecord) toast(`🏆 Novo recorde no Infinito: caverna ${r.room}!`, 2600);
    if (up) setTimeout(() => toast(`⬆ Subiu de nível! +${up * 10} 💎`), brokeRecord ? 2700 : 0);
    void gemBurst(gain, { x: innerWidth / 2, y: innerHeight * 0.4 });
    if (relic) {
      const res = addRelic(relic);
      sfx('rare');
      openModal(
        `<div class="relic-found"><small class="eyebrow">Relíquia encontrada!</small><img src="${relicArt(relic)}" alt=""><h2>${relic.name}</h2>
         <p>${res.duplicate ? `Repetida: +${res.diamonds} 💎` : res.setBonus ? `Coleção de ${REGIONS[relic.region].name} completa! +${RELIC_SET_GEMS} 💎` : 'Guardada no museu de relíquias.'}</p>
         <button class="btn gold" data-act="ok" style="width:100%;margin-top:10px">Continuar</button></div>`,
        {
          ok: () => {
            closeModal();
            next();
          },
        },
        { cls: 'blocking' },
      );
    } else next();
  }, 500);
}

// ---------- Dica depois de várias mortes (Fases) ----------

/** Mortes na mesma fase até aparecer a dica. */
const HINT_AFTER = 4;
const deathsAt = new Map<string, number>();
/** Caminho sugerido em exibição: os primeiros `show` passos da solução. */
let hint: { id: string; dirs: Dir[]; show: number } | null = null;
/** Passos feitos nesta tentativa (para acender as setas da dica). */
let myDirs: Dir[] = [];
const ARROW = ['↑', '→', '↓', '←', '⏳'];

const DEATH_HINT: Record<DeathReason, string> = {
  crush: 'Uma rocha cai assim que o espaço embaixo dela fica livre. Antes de cavar debaixo de uma rocha, saia da coluna dela: dá para segurar uma rocha parada na cabeça, mas não uma que já está caindo.',
  lava: 'Encostar na lava é fatal. Empurre uma rocha para dentro dela: a rocha esfria e vira chão firme para você passar.',
  spikes: 'Pisar nos espinhos é fatal. Uma rocha em cima deles vira caminho, e o cogumelo-mola salta por cima.',
  geyser: 'O gêiser brilha vermelho um turno antes de jorrar e jorra a cada 4 turnos. Passe logo depois de uma erupção.',
  crawler: 'O rastejador faz sempre o mesmo vai e vem. Observe o caminho dele e derrube uma rocha em cima: ele vira diamante.',
  blast: 'A bomba explode 3 turnos depois de acesa e atinge tudo em volta. Acenda e saia de perto antes de ela estourar.',
  shade: 'Vultos não entram na luz. Acenda as tochas pelo caminho antes de entrar nos túneis escuros.',
  sting: 'A vespa sobe e desce sempre na mesma coluna. Espere ela passar, prenda ela no mel ou derrube uma rocha em cima: vira diamante. E lembre que no mel você fica preso um gesto.',
};

/** A mecânica que mais importa nesta fase (a que ela ensina, ou a mais "nova" que aparece). */
function focusMechanic(level: Level, s: State): string | null {
  const order = Object.keys(MECHANICS);
  const found = [...(level.intro ?? []), ...mechanicsIn(s)].filter((m) => MECHANICS[m] && m !== 'dig');
  if (!found.length) return null;
  return level.intro?.find((m) => MECHANICS[m]) ?? found.sort((a, b) => order.indexOf(b) - order.indexOf(a))[0];
}

function hintBox(level: Level, why: DeathReason) {
  const m = session ? focusMechanic(level, session.start) : null;
  return `<div class="hint-box"><b>${artIcon('icon-hint.webp')} Dica</b><p>${DEATH_HINT[why]}</p>${
    m ? `<p class="hint-mech"><span>${mechanicIcon(MECHANICS[m])}</span> <b>${MECHANICS[m].name}:</b> ${MECHANICS[m].desc}</p>` : ''
  }</div>`;
}

/** Recomeça a fase e mostra os primeiros passos da solução no aviso de cima. */
async function startHint() {
  if (!session) return;
  const level = session.level;
  restart();
  let dirs = level.solution ? decodePath(level.solution) : null;
  if (!dirs) {
    toast('Calculando o caminho…');
    dirs = await solveFrom(session.start);
  }
  if (!session || session.level.id !== level.id) return;
  if (!dirs?.length) return toast('Não deu para calcular o caminho agora. Siga a dica!');
  dirs = dirs.filter((d) => d !== 4);
  hint = { id: level.id, dirs, show: Math.min(dirs.length, Math.max(3, Math.min(10, Math.ceil(dirs.length * 0.4)))) };
  renderHint();
  relayout();
}

function renderHint() {
  const tip = document.querySelector<HTMLElement>('#tip-banner');
  if (!tip || !hint || !session || hint.id !== session.level.id) return;
  let ok = 0;
  while (ok < myDirs.length && ok < hint.show && myDirs[ok] === hint.dirs[ok]) ok++;
  const off = myDirs.length > ok && ok < hint.show;
  const done = ok >= hint.show && myDirs.length >= hint.show;
  tip.hidden = false;
  tip.classList.add('hint-on');
  tip.innerHTML = done
    ? `<b>${artIcon('icon-hint.webp')} Boa!</b> Daqui em diante é com você.`
    : `<b>${artIcon('icon-hint.webp')} Comece assim</b><span class="hint-path">${hint.dirs
        .slice(0, hint.show)
        .map((d, k) => `<i class="${k < ok ? 'ok' : k === ok && !off ? 'next' : ''}">${ARROW[d]}</i>`)
        .join('')}</span>${off ? '<small>Saiu do caminho: toque em ↶ para voltar.</small>' : ''}`;
}

function death(why: DeathReason) {
  if (!session) return;
  ended = true;
  stopClock();
  if (mode === 'daily') return dailyFail(DEATH_TEXT[why]);
  if (mode === 'special') return specialDeath(why);
  if (run && run.phoenix > 0) {
    // Habilidade: a Pena de Fênix volta um passo e não cobra energia nem vida.
    run.phoenix--;
    setTimeout(() => {
      openModal(
        `<div class="skull phoenix">${cardIcon('phoenix')}</div><small class="eyebrow journey-kicker">Fim da tentativa</small><h2>${DEATH_TEXT[why]}</h2>
         ${costList([
           { icon: cardIcon('phoenix'), label: 'Pena de Fênix', value: '−1', note: `restam ${run!.phoenix}`, kind: 'skill' },
           { icon: BOLT, label: 'Energia', value: '0', note: 'a pena protegeu você', kind: 'free' },
           { icon: '❤', label: 'Vidas', value: '0', note: `continua com ${run!.lives}`, kind: 'free' },
         ])}
         <button class="btn gold big" data-act="ok" style="width:100%;margin-top:14px">Voltar um passo</button>`,
        {
          ok: () => {
            closeModal();
            const s = session!.undo();
            if (s) scene.rewindTo(s);
            ended = false;
            hud();
            armTick();
          },
        },
        { cls: 'blocking journey-modal' },
      );
    }, prefersReducedMotion() ? 0 : 240);
    return;
  }
  hud();
  const charges = undoCharges();
  const canUndo = charges > 0 && session.canUndo();
  const undoNote = !session.canUndo() ? 'Nenhum passo para desfazer' : charges === Infinity ? 'Ampulheta: desfazer ilimitado' : charges > 0 ? `Usa 1 carga · restam ${charges}` : run ? 'Sem cargas de desfazer' : 'Sem cargas nesta tentativa';
  setTimeout(() => {
    if (run) {
      const last = run.lives <= 1;
      openModal(
        `<div class="skull">${actionIcon('alert')}</div><small class="eyebrow journey-kicker">Fim da tentativa</small><h2>${DEATH_TEXT[why]}</h2>
         ${costList([freeEnergy()])}
         <div class="choices">
           ${choice('undo', `${actionIcon('undo')} Voltar um passo`, undoNote, canUndo, !canUndo)}
           ${choice('retry', `${actionIcon('restart')} Recomeçar a caverna`, last ? `Custa ❤ 1 · era sua última vida!` : `Custa ❤ 1 · restam ${run.lives - 1}`, !canUndo)}
           ${choice('end', `${actionIcon('exit')} Encerrar e voltar ao início`, `Guarda os ${run.diamonds} 💎 e o recorde desta descida`)}
         </div>`,
        {
          undo: () => {
            closeModal();
            undo();
          },
          retry: () => {
            closeModal();
            loseLife();
          },
          end: () => {
            closeModal();
            gameOver();
          },
        },
      );
      return;
    }
    const lvl = session!.level;
    const deaths = mode === 'campaign' ? (deathsAt.get(lvl.id) ?? 0) + 1 : 0;
    if (mode === 'campaign') {
      deathsAt.set(lvl.id, deaths);
      trackLevel(lvl.id, 'death');
    }
    const helps = deaths >= HINT_AFTER;
    const canPath = helps && !session!.timed;
    openModal(
      `<div class="skull">${actionIcon('alert')}</div><small class="eyebrow journey-kicker">Fim da tentativa</small><h2>${DEATH_TEXT[why]}</h2>
       ${helps ? hintBox(lvl, why) : costList([freeEnergy()])}
       <div class="choices">
         ${canPath ? choice('hint', `${artIcon('icon-hint.webp')} Recomeçar com o caminho`, 'Grátis · mostra os primeiros passos da solução', true) : ''}
         ${choice('retry', `${actionIcon('restart')} Recomeçar a fase`, mode === 'creative' ? 'Grátis · volta para o começo da caverna' : 'Grátis · volta para o começo da fase', !canPath)}
         ${choice('menu', mode === 'creative' ? (creative?.kind === 'test' ? '✎ Voltar ao editor' : '⌂ Sair da caverna') : '⌂ Voltar ao menu', 'Sai sem gastar nada')}
       </div>`,
      {
        undo: () => {
          closeModal();
          undoAfterDeath();
        },
        retry: () => {
          closeModal();
          restart();
        },
        hint: () => {
          closeModal();
          void startHint();
        },
        menu: () => (mode === 'creative' ? leaveCreative() : leave(() => nav.levels(region))),
      },
    );
  }, prefersReducedMotion() ? 0 : 240);
}

function undoAfterDeath() {
  if (!session) return;
  if (mode === 'campaign' && !spendUndo()) return restart();
  const s = session.undo();
  if (!s) return;
  myDirs.pop();
  if (hint) renderHint();
  ended = false;
  queued = null;
  sfx('undo');
  scene.rewindTo(s);
  hud();
  armTick();
}

function loseLife() {
  if (!run) return;
  run.lives--;
  if (run.lives <= 0) return offerRevive();
  toast(`❤ −1 · ${run.lives} ${run.lives === 1 ? 'vida restante' : 'vidas restantes'}`);
  restart();
}

/** Sem vidas: renascer pagando diamantes (o preço dobra a cada vez). */
function offerRevive() {
  if (!run) return;
  const price = 30 * 2 ** revives;
  openModal(
    `<div class="skull">${actionIcon('alert')}</div><h2>Sem vidas!</h2>
     <p>Renasça na mesma caverna e mantenha a profundidade.</p>
     ${costList([{ icon: GEM, label: 'Renascer', value: `${price}`, note: 'o preço dobra a cada vez', kind: 'gem' }])}
     ${walletHtml(price)}
     <div class="choices">
       ${choice('revive', `Renascer · ${GEM} ${price}`, save.diamonds < price ? 'Diamantes insuficientes' : 'Volta com 1 vida', true, save.diamonds < price)}
       ${choice('end', `${actionIcon('exit')} Encerrar e voltar ao início`, `Guarda os ${run.diamonds} 💎 e o recorde desta descida`)}
     </div>`,
    {
      end: () => gameOver(),
      revive: () => {
        if (!run || save.diamonds < price) return;
        save.diamonds -= price;
        revives++;
        run.lives = 1;
        persist();
        closeModal();
        sfx('rare');
        restart();
      },
    },
    { cls: 'blocking' },
  );
}

/** Fim da descida: volta direto para o início, com um resumo rápido. */
function gameOver() {
  if (!run) return;
  const r = run;
  const best = runStartBest;
  const record = r.room - 1 > best;
  run = null;
  leave(() => {
    nav.home();
    toast(`Descida encerrada na caverna ${r.room} · 💎 +${r.diamonds}${record ? ' · 🏆 Novo recorde!' : ''}`, 3200);
  });
}

// ---------- Cartas ----------

function cardHtml(c: CardDef, faceDown = false, idx = 0) {
  return `<button class="card ${c.rarity} ${faceDown ? 'down' : ''}" data-act="pick" data-i="${idx}" style="--rc:${RARITY[c.rarity].color};--d:${idx * 90}ms">
    <span class="card-inner">
      <span class="card-back" aria-hidden="true"></span>
      <span class="card-front">
        <span class="card-rarity">${RARITY[c.rarity].name}</span>
        <span class="card-icon">${cardIcon(c.id)}</span>
        <b class="card-name">${esc(c.name)}</b>
        <span class="card-desc">${esc(c.desc)}</span>
      </span>
    </span>
  </button>`;
}

function cardChoice(choiceIndex: number) {
  if (!run) return;
  const rng = new Rng(hashSeed(run.seed, 'cards', choiceIndex));
  const options = drawCards(run, choiceIndex, rng);
  let revealed = false;
  let picked = false;
  const m = openModal(
    `<small class="eyebrow">Caverna ${run.room - 1} concluída</small>
     <h2>Escolha uma carta</h2><p class="muted" id="card-help">Toque para revelar</p>
     <div class="card-row">${options.map((c, i) => cardHtml(c, true, i)).join('')}</div>`,
    {
      pick: (el) => {
        if (picked) return;
        if (!revealed) {
          revealed = true;
          sfx('card');
          m.querySelectorAll('.card').forEach((c) => c.classList.remove('down'));
          $('#card-help', m).textContent = 'Escolha uma';
          const top = options.reduce((a, c) => Math.max(a, RARITY[c.rarity].order), 0);
          if (top >= 2) setTimeout(() => sfx('rare'), 350);
          return;
        }
        const c = options[Number(el.dataset.i)];
        if (!c) return;
        picked = true;
        m.querySelectorAll('.card').forEach((card) => card.setAttribute('disabled', ''));
        applyCard(run!, c.id);
        if (!save.cardsFound.includes(c.id)) save.cardsFound.push(c.id);
        persist();
        el.classList.add('chosen');
        sfx('star', 2);
        setTimeout(() => {
          closeModal();
          void descend();
        }, prefersReducedMotion() ? 0 : 250);
      },
    },
    { cls: 'blocking' },
  );
}

function showRunCards() {
  if (!run) return;
  const counts = new Map<string, number>();
  run.cards.forEach((c) => counts.set(c, (counts.get(c) ?? 0) + 1));
  openModal(
    `<h2>Suas cartas</h2><div class="card-list">${[...counts]
      .map(([id, n]) => {
        const c = cardById(id as CardDef['id']);
        return `<div class="card-mini ${c.rarity}" style="--rc:${RARITY[c.rarity].color}">${cardIcon(c.id)}<div><b>${esc(c.name)}${n > 1 ? ` ×${n}` : ''}</b><small>${esc(c.desc)}</small></div></div>`;
      })
      .join('')}</div><button class="btn gold" data-act="ok">Voltar</button>`,
    { ok: () => closeModal() },
  );
}

// ---------- Pausa / saída ----------

export function pause() {
  if (overriding()) return override!.pause();
  if (!session || modalOpen()) return;
  const quitLabel = mode === 'creative' ? (creative?.kind === 'test' ? 'Voltar ao editor' : 'Sair da caverna') : mode === 'daily' ? 'Desistir do desafio' : mode === 'special' || run ? mode === 'special' ? 'Abandonar desafio' : 'Encerrar descida' : 'Sair para as fases';
  openModal(
    `<small class="eyebrow journey-kicker" style="color:${MODE_LOOK[mode].color}">${actionIcon(MODE_LOOK[mode].icon)} ${MODE_LOOK[mode].label}</small><h2>Pausa</h2><p class="muted journey-context">${esc(session.level.name)}</p>
     <div class="journey-actions">
      <button class="btn gold" data-act="resume">${actionIcon('play')} Continuar</button>
      ${mode === 'daily' || (mode === 'special' && !special?.undo) ? '' : `<button class="btn stone" data-act="restart">${actionIcon('restart')} Recomeçar</button>`}
      <button class="btn stone" data-act="settings">${actionIcon('gear')} Ajustes</button>
      <button class="btn ${mode === 'campaign' ? 'stone' : 'danger'}" data-act="quit">${actionIcon('exit')} ${quitLabel}</button>
     </div>`,
    {
      resume: () => closeModal(),
      restart: () => {
        closeModal();
        if (run) restartConfirm();
        else restart();
      },
      settings: () => {
        closeModal();
        nav.settings(() => hideScreen(), true);
      },
      quit: () => {
        closeModal();
        if (mode === 'daily') dailyFail('Desafio abandonado');
        else if (mode === 'special') specialFail('Desafio abandonado');
        else if (mode === 'creative') leaveCreative();
        else if (run) gameOver();
        else leave(() => nav.levels(region));
      },
    },
    { cls: 'journey-modal' },
  );
}

/** Para o relógio do mundo (fim de partida, morte, dinamite...). */
function stopClock() {
  clearTimeout(tickTimer);
  tickTimer = 0;
}

function leave(then: () => void) {
  stopClock();
  closeModal();
  session = null;
  run = null;
  $('#hud').hidden = true;
  scene.setRendering(false);
  setMusicScene('menu');
  // Ao sair da partida, atualiza o perfil público (nível, recorde, diamantes...).
  void pushStats();
  then();
}

/** Sai da partida solo em andamento, sem tela de fim (ex.: entrou numa sala por convite). */
export function quitToMenu() {
  creative = null;
  if (session) leave(() => {});
}

export function inGame() {
  return (!!session || overriding()) && !$('#hud').hidden;
}

export function autoPause() {
  if (inGame() && !modalOpen()) pause();
}

// Gancho para testes automatizados (somente em desenvolvimento; removido do build de produção).
if (import.meta.env.DEV) {
  (window as unknown as Record<string, unknown>).__abismo = {
    solution: () => session?.level.solution ?? null,
    state: () => session?.state ?? null,
    busy: () => scene?.busy ?? false,
    die: (why: DeathReason = 'crawler') => death(why),
    win: () => win(),
    campaign: playCampaign,
    expedition: playExpedition,
    save: () => save,
  };
}
