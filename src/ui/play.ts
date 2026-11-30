import { applyCard, cardById, drawCards, newRun, RARITY, type CardDef, type RunState } from '../core/cards.ts';
import { MECHANICS, mechanicsIn } from '../core/mechanics.ts';
import { hashSeed, Rng } from '../core/rng.ts';
import { decodePath } from '../core/solver.ts';
import type { DeathReason, Dir, GameEvent, Level, RegionId, State } from '../core/types.ts';
import { relicIcon } from '../game/art.ts';
import { setMusicScene, sfx } from '../game/audio.ts';
import { BoardScene } from '../game/BoardScene.ts';
import { CAMPAIGN, refreshUnlocks, starsFor } from '../game/campaign.ts';
import { generateRoom, solveFrom } from '../game/jobs.ts';
import {
  addRelic,
  addXp,
  DAILY_ENTRY,
  DAILY_REWARD,
  dailyLimit,
  dailyStatus,
  dayKey,
  MAX_ENERGY,
  rollRelic,
  spendEnergy,
  trackMission,
} from '../game/meta.ts';
import { setSpecialStatus, specialById, specialChambers, specialLimit, specialStatus, type SpecialDef } from '../game/events.ts';
import { dailyLevel, poolRoom } from '../game/pool.ts';
import { REGIONS } from '../game/regions.ts';
import { persist, save } from '../game/save.ts';
import { Session } from '../game/session.ts';
import { animateRewards, gemBurst } from './fx.ts';
import { $, bind, closeModal, esc, hideScreen, modalOpen, openModal, stars, toast } from './dom.ts';
import { nav } from './nav.ts';

const HINT_PRICE = 10;
const GEM = '<img src="assets/ui/ico-gem.png" alt="💎">';

const DEATH_TEXT: Record<DeathReason, string> = {
  crush: 'Esmagado pelas rochas!',
  lava: 'Caiu na lava!',
  spikes: 'Pisou nos espinhos!',
  geyser: 'Atingido pelo gêiser!',
  crawler: 'Pego pelo rastejador!',
  blast: 'Pego pela explosão!',
};

type Mode = 'campaign' | 'expedition' | 'daily' | 'special';

const BOARD_BG: Record<RegionId, string> = { forest: 'exp-ruins.webp', ice: 'exp-ice.webp', fire: 'region-fire.webp', crystal: 'exp-crystal.webp' };

let scene: BoardScene;
let session: Session | null = null;
let mode: Mode = 'campaign';
let region: RegionId = 'forest';
let levelIndex = 0;
let run: RunState | null = null;
let revives = 0;
let queued: Dir | null = null;
let sight = false;
let ended = false;
/** Puzzle diário: todo gesto conta, inclusive os bloqueados. */
let gestures = 0;
let gestureLimit = 0;
/** Expedição especial: 3 câmaras seguidas. */
let special: SpecialDef | null = null;
let chambers: Level[] = [];
let chamber = 0;
let moveLimit = 0;

export function initPlay(board: BoardScene) {
  scene = board;
  scene.onInput = (d) => input(d);
  scene.gemTarget = () => {
    const r = $('#hud-gems').getBoundingClientRect();
    return BoardScene.cssToCanvas(r.left + 16, r.top + r.height / 2);
  };
  bind($('#hud'), {
    pause: () => pause(),
    undo: () => undo(),
    restart: () => restartConfirm(),
    hint: () => hint(),
    wait: () => input(4),
    dynamite: () => blast(),
  });
  window.addEventListener('keydown', (e) => {
    if (!session || modalOpen() || $('#hud').hidden) return;
    const map: Record<string, Dir> = { ArrowUp: 0, KeyW: 0, ArrowRight: 1, KeyD: 1, ArrowDown: 2, KeyS: 2, ArrowLeft: 3, KeyA: 3, Space: 4 };
    if (e.code in map) {
      e.preventDefault();
      input(map[e.code]);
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
  const tip = $('#tip-banner');
  const tipBottom = tip.hidden ? top : tip.getBoundingClientRect().bottom;
  const bottom = hud.hidden ? window.innerHeight : $('.hud-bottom', hud).getBoundingClientRect().top;
  const pad = 12;
  const a = BoardScene.cssToCanvas(pad, Math.max(top, tipBottom, chipsBottom) + pad);
  const b = BoardScene.cssToCanvas(window.innerWidth - pad, bottom - pad);
  return { x: a.x, y: a.y, w: b.x - a.x, h: b.y - a.y };
}

export function relayout() {
  scene?.setRect(boardRect());
}

// ---------- Início de partidas ----------

export function playCampaign(r: RegionId, index: number) {
  mode = 'campaign';
  run = null;
  region = r;
  levelIndex = index;
  start(CAMPAIGN[r][index]);
}

export function playExpedition(r: RegionId) {
  mode = 'expedition';
  region = r;
  revives = 0;
  run = newRun(r, (Date.now() ^ (Math.random() * 1e9)) >>> 0);
  descend();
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
  hideScreen();
  openModal(
    `<div class="loading"><div class="pick-spin">⛏</div><h2>Caverna ${room}</h2><p>Descendo ao ${esc(REGIONS[region].name)}...</p></div>`,
    {},
    { cls: 'blocking' },
  );
  const seed = run.seed;
  const level = poolRoom(region, room, seed) ?? (await generateRoom(region, room, seed));
  // Se a próxima caverna não vier do banco, gera em segundo plano enquanto o jogador pensa.
  if (!poolRoom(region, room + 1, seed)) void generateRoom(region, room + 1, seed);
  if (!run || run.room !== room) return;
  await new Promise((r) => setTimeout(r, 450));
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
  sight = false;
  session = new Session(level, run ? 'expedition' : 'campaign', run ?? undefined);
  scene.setOutfit(save.skin, save.pick);
  scene.setRendering(true);
  $('#hud').hidden = false;
  $('#app').style.setProperty('--accent', REGIONS[region].accent);
  $('#game-root').style.backgroundImage = `linear-gradient(180deg, rgba(5,9,18,.78), rgba(5,9,18,.9)), url(assets/ui/${BOARD_BG[region]})`;
  const tip = $('#tip-banner');
  const tipText =
    mode === 'daily'
      ? `Termine em até ${gestureLimit} gestos. Sem desfazer e sem dicas!`
      : mode === 'special'
        ? `Câmara ${chamber + 1}/3 · ${special!.rule}. ${special!.undo ? 'Dá para desfazer até depois de morrer.' : 'Morrer encerra o desafio.'}`
        : level.tip;
  tip.hidden = !tipText;
  tip.innerHTML = tipText ? `<b>${mode === 'daily' ? 'Desafio' : mode === 'special' ? 'Regra' : 'Dica'}</b> ${esc(tipText)}` : '';
  setMusicScene('game');
  hud();
  relayout();
  scene.loadBoard(session.state, region);
  if (mode !== 'daily' && mode !== 'special') introduce(level, session.state);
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
     ${found.map((m) => `<div class="mech"><span class="mech-icon">${MECHANICS[m].icon}</span><div><b>${MECHANICS[m].name}</b><p>${MECHANICS[m].desc}</p></div></div>`).join('')}
     <button class="btn gold" data-act="ok">ENTENDI</button></div>`,
    { ok: () => closeModal() },
  );
}

// ---------- HUD ----------

function hud() {
  if (!session) return;
  const s = session.state;
  const lvl = session.level;
  const daily = mode === 'daily';
  $('#hud-name').textContent = lvl.name;
  const sp = mode === 'special';
  $('#hud-sub').textContent = sp
    ? `ESPECIAL · ${special!.name.toUpperCase()} · CÂMARA ${chamber + 1}/3`
    : daily
    ? `PUZZLE DIÁRIO · ${REGIONS[region].biome.toUpperCase()}`
    : run
      ? `INFINITO · ${REGIONS[region].biome.toUpperCase()} · CAVERNA ${run.room}`
      : `${REGIONS[region].biome.toUpperCase()} · FASE ${levelIndex + 1}`;
  $('#hud-gems b').textContent = `${s.gems}/${s.need}`;
  $('#hud-gems').classList.toggle('done', s.gems >= s.need);
  $('#hud-moves b').textContent = String(daily ? gestures : session.moves);
  $('#hud-par').textContent = daily ? `/${gestureLimit}` : moveLimit && sp ? `/${moveLimit}` : lvl.par ? `/${lvl.par}` : '';
  $('#hud-moves').classList.toggle('over', daily ? gestureLimit - gestures <= 3 : sp && moveLimit ? moveLimit - session.moves <= 3 : !!lvl.par && session.moves > lvl.par);
  const chips: string[] = [];
  if (mode === 'campaign' || mode === 'expedition') chips.push(`<span class="chip ${save.energy <= 1 ? 'warn' : ''}"><img src="assets/ui/ico-bolt.png" alt="">${save.energy}/${MAX_ENERGY}</span>`);
  if (s.keys > 0) chips.push(`<span class="chip">🔑 ${s.keys}</span>`);
  if (run) {
    chips.unshift(`<span class="chip lives">${'❤'.repeat(Math.max(0, run.lives))}<i>${'❤'.repeat(Math.max(0, run.maxLives - run.lives))}</i></span>`);
    chips.push(`<span class="chip">${GEM}${run.diamonds}</span>`);
    if (s.helmet > 0) chips.push(`<span class="chip">⛑ ${s.helmet}</span>`);
    if (run.cards.length) chips.push(`<button class="chip" data-act-cards>🂠 ${run.cards.length} cartas</button>`);
  }
  const bar = $('#hud-chips');
  bar.innerHTML = chips.join('');
  bar.querySelector('[data-act-cards]')?.addEventListener('click', showRunCards);

  const undoBtn = $('[data-act=undo]');
  undoBtn.hidden = daily || (sp && !special!.undo);
  undoBtn.toggleAttribute('disabled', !session.canUndo() || (!!run && !run.unlimitedUndo && run.undos <= 0));
  $('em', undoBtn).textContent = run && !run.unlimitedUndo ? String(run.undos) : '';
  $('[data-act=restart]').hidden = daily || (sp && !special!.undo);
  $('[data-act=wait]').hidden = !session.timed;
  const dyn = $('[data-act=dynamite]');
  dyn.hidden = !run || run.dynamite <= 0;
  $('em', dyn).textContent = run ? String(run.dynamite) : '';
  const hintBtn = $('[data-act=hint]');
  hintBtn.hidden = daily || sp;
  $('em', hintBtn).textContent = run ? String(run.hints + (run.sight > 0 ? 1 : 0)) : save.freeHints > 0 ? `${save.freeHints} grátis` : `${HINT_PRICE}💎`;
}

// ---------- Jogadas ----------

function track(events: GameEvent[]) {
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

async function input(d: Dir) {
  if (!session || ended || modalOpen()) return;
  if (scene.busy) {
    queued = d;
    return;
  }
  if (d === 4 && !session.timed) return;
  if (mode === 'daily') gestures++;
  const r = session.move(d);
  if (!r) {
    sfx('blocked');
    scene.bump(d);
    if (mode === 'daily') {
      hud();
      if (gestures >= gestureLimit) dailyFail('Limite de gestos atingido!');
    }
    return;
  }
  if (r.rec.events.some((e) => e.t === 'hit' || e.t === 'lit')) scene.bump(d, true);
  track(r.rec.events);
  hud();
  await scene.play(r.rec.frames, r.next, r.rec.events);
  hud();
  if (r.next.won) return win();
  if (r.next.dead) return death(r.next.dead);
  if (mode === 'daily' && gestures >= gestureLimit) return dailyFail('Limite de gestos atingido!');
  if (mode === 'special' && moveLimit && session.moves >= moveLimit) return specialFail('Limite de movimentos atingido!');
  if (sight) void hint(true);
  const q = queued;
  queued = null;
  if (q !== null) void input(q);
}

function undo() {
  if (!session || scene.busy || !session.canUndo() || mode === 'daily') return;
  if (mode === 'special' && !special?.undo) return;
  if (run && !run.unlimitedUndo) {
    if (run.undos <= 0) return toast('Sem cargas de desfazer.');
    run.undos--;
  }
  const s = session.undo();
  if (!s) return;
  queued = null;
  sfx('undo');
  ended = false;
  scene.jump(s);
  hud();
}

function restartConfirm() {
  if (!session || scene.busy || mode === 'daily') return;
  if (mode === 'special' && !special?.undo) return;
  if (session.moves === 0) return;
  if (run) {
    openModal(
      `<h2>Recomeçar a caverna?</h2><p>No Modo Infinito, recomeçar custa <b>1 vida</b>.</p>
       <div class="row"><button class="btn stone" data-act="no">Cancelar</button><button class="btn danger" data-act="yes">Recomeçar ❤-1</button></div>`,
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
  scene.snap(session.restart());
  hud();
}

async function hint(auto = false) {
  if (!session || scene.busy || ended || mode === 'daily' || mode === 'special') return;
  if (!auto) {
    if (run) {
      if (run.sight > 0 && !sight) {
        run.sight--;
        sight = true;
        toast('👁 Visão do Guardião: a rota será revelada a cada passo.');
      } else if (!sight && run.hints <= 0) return toast('Sem dicas. Cartas Lampião e Mapa dão mais.');
    } else if (save.freeHints <= 0 && save.diamonds < HINT_PRICE) {
      return toast(`Dicas custam ${HINT_PRICE} 💎.`);
    }
  }
  const at = session.state;
  // A fase já tem a solução gravada: use-a enquanto o jogador está no início.
  let path: Dir[] | null = null;
  const sol = session.level.solution ? decodePath(session.level.solution) : null;
  if (sol && session.history.length === 0) path = sol;
  else {
    $('[data-act=hint]').classList.add('thinking');
    path = await solveFrom(at);
    $('[data-act=hint]').classList.remove('thinking');
  }
  if (session.state !== at) return;
  if (!path || !path.length) {
    toast('Sem saída daqui. Desfaça alguns passos.', 2600);
    return;
  }
  if (!auto) {
    if (run) {
      if (!sight) run.hints--;
    } else if (save.freeHints > 0) save.freeHints--;
    else save.diamonds -= HINT_PRICE;
    session.usedHint = true;
    persist();
    hud();
  }
  scene.showHint(path[0]);
}

async function blast() {
  if (!session || !run || run.dynamite <= 0 || scene.busy || ended) return;
  run.dynamite--;
  const r = session.blast();
  track(r.rec.events);
  hud();
  await scene.play(r.rec.frames, r.next, r.rec.events);
  hud();
}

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
  trackMission('caves');
  save.stats.caves++;
  if (mode === 'daily') return dailyWin();
  if (mode === 'special') return specialWin();
  if (run) return expeditionWin();
  const lvl = session.level;
  const moves = session.moves;
  const got = starsFor(lvl, moves);
  const before = save.stars[lvl.id] ?? 0;
  let reward = 0;
  if (before === 0) reward += 10;
  if (got > before) reward += (got - before) * 5;
  save.stars[lvl.id] = Math.max(before, got);
  save.moves[lvl.id] = Math.min(save.moves[lvl.id] ?? Infinity, moves);
  save.diamonds += reward;
  const xp = (before === 0 ? 20 : 6) + got * 5;
  const up = addXp(xp);
  const unlocked = refreshUnlocks();
  persist();
  const hasNext = levelIndex + 1 < CAMPAIGN[region].length;
  setTimeout(() => {
    const m = openModal(
      `<small class="eyebrow">Caverna concluída</small>
       <h2>${esc(lvl.name)}</h2>
       <div class="big-stars">${stars(got)}</div>
       <p class="moves-line">${moves} movimentos ${lvl.par ? `· meta <b>${lvl.par}</b>` : ''}</p>
       ${got < 3 && lvl.par ? `<p class="muted small">Complete em ${lvl.par} movimentos para 3 estrelas.</p>` : ''}
       ${reward ? `<span class="reward gem-reward" data-gems-reward="${reward}">${GEM} +<b>${reward}</b></span>` : ''}<span class="reward">⭐ +${xp} XP</span>
       ${levelUpNote(up)}
       ${unlocked.map((r) => `<div class="unlock">🔓 ${REGIONS[r].name} liberado!</div>`).join('')}
       <div class="row">
         <button class="btn stone" data-act="levels">Fases</button>
         <button class="btn stone" data-act="again">↻</button>
         ${hasNext ? '<button class="btn gold" data-act="next">Próxima</button>' : ''}
       </div>`,
      {
        levels: () => leave(() => nav.levels(region)),
        again: () => guard(() => playCampaign(region, levelIndex)),
        next: () => guard(() => playCampaign(region, levelIndex + 1)),
      },
    );
    popStars(m);
    animateRewards(m, 1000);
  }, 420);
}

/** Exige energia para começar outra partida. */
function guard(fn: () => void) {
  if (save.energy > 0) return fn();
  leave(() => nav.energy(fn));
}

function dailyWin() {
  save.daily = { day: dayKey(), status: 'won' };
  save.diamonds += DAILY_REWARD;
  save.dailyWins++;
  const up = addXp(80);
  persist();
  setTimeout(() => {
    const m = openModal(
      `<small class="eyebrow">Puzzle diário</small><img class="chest-img" src="assets/ui/chest.png" alt=""><h2>Desafio vencido!</h2>
       <div class="big-stars">${stars(3)}</div>
       <p>${gestures} de ${gestureLimit} gestos</p>
       <span class="reward gem-reward" data-gems-reward="${DAILY_REWARD}">${GEM} +<b>${DAILY_REWARD}</b></span><span class="reward">⭐ +80 XP</span>
       ${levelUpNote(up)}
       <button class="btn gold" data-act="ok" style="width:100%;margin-top:16px">Voltar ao início</button>`,
      { ok: () => leave(() => nav.home()) },
    );
    popStars(m);
    animateRewards(m, 1000);
  }, 420);
}

function dailyFail(reason: string) {
  ended = true;
  save.daily = { day: dayKey(), status: 'lost' };
  persist();
  setTimeout(() => {
    openModal(
      `<div class="skull">✖</div><h2>${reason}</h2><p>O puzzle diário só pode ser jogado uma vez. Volte amanhã para um novo desafio!</p>
       <button class="btn gold" data-act="ok" style="width:100%;margin-top:14px">Voltar ao início</button>`,
      { ok: () => leave(() => nav.home()) },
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
      `<div class="skull">✖</div><h2>${reason}</h2><p>O desafio da semana terminou. Amanhã você pode tentar de novo.</p>
       <button class="btn gold" data-act="ok" style="width:100%;margin-top:14px">Voltar ao início</button>`,
      { ok: () => leave(() => nav.home()) },
    );
  }, 650);
}

function specialDeath(why: DeathReason) {
  if (!special?.undo) return specialFail(DEATH_TEXT[why]);
  setTimeout(() => {
    openModal(
      `<div class="skull">✖</div><h2>${DEATH_TEXT[why]}</h2><p>Neste desafio você pode voltar um passo.</p>
       <div class="row"><button class="btn stone" data-act="quit">Desistir</button><button class="btn gold" data-act="undo">↶ Desfazer</button></div>`,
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
  const gain = (4 + r.pouch + Math.floor(r.room / 3)) * r.multiplier;
  r.diamonds += gain;
  save.diamonds += gain;
  const best = save.expeditionBest[region] ?? 0;
  if (r.room > best) save.expeditionBest[region] = r.room;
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
    if (up) toast(`⬆ Subiu de nível! +${up * 10} 💎`);
    void gemBurst(gain, { x: innerWidth / 2, y: innerHeight * 0.4 });
    if (relic) {
      const res = addRelic(relic);
      sfx('rare');
      openModal(
        `<div class="relic-found"><small class="eyebrow">Relíquia encontrada!</small><img src="${relicIcon(relic.colors)}" alt=""><h2>${relic.name}</h2>
         <p>${res.duplicate ? `Repetida: +${res.diamonds} 💎` : res.setBonus ? `Coleção de ${REGIONS[relic.region].name} completa! +25 💎` : 'Guardada no museu de relíquias.'}</p>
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

function death(why: DeathReason) {
  if (!session) return;
  ended = true;
  if (mode === 'daily') return dailyFail(DEATH_TEXT[why]);
  if (mode === 'special') return specialDeath(why);
  if (run && run.phoenix > 0) {
    run.phoenix--;
    setTimeout(() => {
      toast('🪶 A Pena de Fênix te trouxe de volta!');
      const s = session!.undo();
      if (s) scene.jump(s);
      ended = false;
      hud();
    }, 650);
    return;
  }
  spendEnergy();
  hud();
  const noEnergy = save.energy <= 0;
  const energyLine = `<p class="muted small">⚡ Energia: ${save.energy}/${MAX_ENERGY}${noEnergy ? ' — acabou!' : ''}</p>`;
  setTimeout(() => {
    if (noEnergy) {
      openModal(
        `<div class="skull">✖</div><h2>${DEATH_TEXT[why]}</h2><p>Sua energia acabou. Recarregue para continuar esta caverna.</p>${energyLine}
         <div class="row"><button class="btn stone" data-act="quit">Sair</button><button class="btn gold" data-act="refill">⚡ Recarregar</button></div>`,
        {
          quit: () => leave(() => nav.home()),
          refill: () => {
            closeModal();
            nav.energy(() => {
              hideScreen();
              if (run) loseLife();
              else undoAfterDeath();
            });
          },
        },
      );
      return;
    }
    if (run) {
      const canUndo = run.unlimitedUndo || run.undos > 0;
      openModal(
        `<div class="skull">✖</div><h2>${DEATH_TEXT[why]}</h2>
         <p>${canUndo ? 'Volte um passo usando uma carga de desfazer, ou recomece a caverna perdendo uma vida.' : 'Recomece a caverna perdendo uma vida.'}</p>${energyLine}
         <div class="row">
          ${canUndo ? `<button class="btn gold" data-act="undo">↶ Voltar${run.unlimitedUndo ? '' : ` (${run.undos})`}</button>` : ''}
          <button class="btn ${canUndo ? 'stone' : 'gold'}" data-act="retry">Recomeçar ❤-1</button>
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
        },
      );
      return;
    }
    openModal(
      `<div class="skull">✖</div><h2>${DEATH_TEXT[why]}</h2><p>Desfaça o último passo ou recomece a caverna.</p>${energyLine}
       <div class="row"><button class="btn stone" data-act="retry">↻ Recomeçar</button><button class="btn gold" data-act="undo">↶ Desfazer</button></div>`,
      {
        undo: () => {
          closeModal();
          undoAfterDeath();
        },
        retry: () => {
          closeModal();
          restart();
        },
      },
    );
  }, 650);
}

function undoAfterDeath() {
  if (!session) return;
  const s = session.undo();
  if (!s) return;
  ended = false;
  queued = null;
  sfx('undo');
  scene.jump(s);
  hud();
}

function loseLife() {
  if (!run) return;
  run.lives--;
  if (run.lives <= 0) return offerRevive();
  toast(`❤ ${run.lives} ${run.lives === 1 ? 'vida restante' : 'vidas restantes'}`);
  restart();
}

/** Sem vidas: renascer pagando diamantes (o preço dobra a cada vez). */
function offerRevive() {
  if (!run) return;
  const price = 15 * 2 ** revives;
  openModal(
    `<div class="skull">✖</div><h2>Sem vidas!</h2><p>Renasça na mesma caverna e mantenha a profundidade.</p>
     <div class="row"><button class="btn stone" data-act="end">Encerrar</button><button class="btn gold" data-act="revive" ${save.diamonds < price ? 'disabled' : ''}>Renascer · ${GEM} ${price}</button></div>`,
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

function gameOver() {
  if (!run) return;
  const r = run;
  const best = save.expeditionBest[region] ?? 0;
  openModal(
    `<small class="eyebrow">Fim da descida</small><h2>Caverna ${r.room}</h2>
     <p>Você chegou à caverna <b>${r.room}</b> do ${esc(REGIONS[region].name)}.${r.room - 1 >= best && r.room > 1 ? ' <b style="color:#ffd56a">Novo recorde!</b>' : ''}</p>
     <span class="reward">${GEM} +${r.diamonds} coletados</span>
     <div class="row"><button class="btn stone" data-act="home">Início</button><button class="btn gold" data-act="again">Jogar de novo</button></div>`,
    {
      home: () => leave(() => nav.home()),
      again: () => guard(() => playExpedition(region)),
    },
  );
  run = null;
}

// ---------- Cartas ----------

function cardHtml(c: CardDef, faceDown = false, idx = 0) {
  return `<button class="card ${c.rarity} ${faceDown ? 'down' : ''}" data-act="pick" data-i="${idx}" style="--rc:${RARITY[c.rarity].color};--d:${idx * 90}ms">
    <span class="card-inner">
      <span class="card-back"><i>✦</i></span>
      <span class="card-front">
        <span class="card-rarity">${RARITY[c.rarity].name}</span>
        <span class="card-icon">${c.icon}</span>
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
  const m = openModal(
    `<small class="eyebrow">Caverna ${run.room - 1} concluída</small>
     <h2>Escolha uma carta</h2><p class="muted" id="card-help">Toque para revelar</p>
     <div class="card-row">${options.map((c, i) => cardHtml(c, true, i)).join('')}</div>`,
    {
      pick: (el) => {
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
        applyCard(run!, c.id);
        if (!save.cardsFound.includes(c.id)) save.cardsFound.push(c.id);
        persist();
        el.classList.add('chosen');
        sfx('star', 2);
        setTimeout(() => {
          closeModal();
          void descend();
        }, 550);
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
        return `<div class="card-mini ${c.rarity}" style="--rc:${RARITY[c.rarity].color}"><span>${c.icon}</span><div><b>${esc(c.name)}${n > 1 ? ` ×${n}` : ''}</b><small>${esc(c.desc)}</small></div></div>`;
      })
      .join('')}</div><button class="btn gold" data-act="ok">Voltar</button>`,
    { ok: () => closeModal() },
  );
}

// ---------- Pausa / saída ----------

export function pause() {
  if (!session || modalOpen()) return;
  const quitLabel = mode === 'daily' ? 'Desistir do desafio' : mode === 'special' || run ? mode === 'special' ? 'Abandonar desafio' : 'Encerrar descida' : 'Sair para as fases';
  openModal(
    `<h2>Pausa</h2><p class="muted">${esc(session.level.name)}</p>
     <div class="col">
      <button class="btn gold" data-act="resume">Continuar</button>
      ${mode === 'daily' || (mode === 'special' && !special?.undo) ? '' : '<button class="btn stone" data-act="restart">↻ Recomeçar</button>'}
      <button class="btn stone" data-act="settings">⚙ Ajustes</button>
      <button class="btn danger" data-act="quit">${quitLabel}</button>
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
        else if (run) gameOver();
        else leave(() => nav.levels(region));
      },
    },
  );
}

function leave(then: () => void) {
  closeModal();
  session = null;
  run = null;
  $('#hud').hidden = true;
  scene.setRendering(false);
  setMusicScene('menu');
  then();
}

export function inGame() {
  return !!session && !$('#hud').hidden;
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
  };
}
