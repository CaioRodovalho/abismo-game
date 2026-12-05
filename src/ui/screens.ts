import { actionIcon, type ActionIcon } from './actionIcon.ts';
import { getReducedEffects, prefersReducedMotion, setReducedEffects } from '../game/visualMotion.ts';
import { relicArt } from './relicArt.ts';
import { GEM_ART } from '../game/assetPaths.ts';
import { CARDS, RARITY, type Rarity } from '../core/cards.ts';
import { MECHANICS } from '../core/mechanics.ts';
import type { RegionId } from '../core/types.ts';
import { boardPreview, minerPreview, pickIcon } from '../game/art.ts';
import { configureAudio, setMusicScene, sfx } from '../game/audio.ts';
import { CAMPAIGN, completedIn, levelOpen, previousRegion, refreshUnlocks, starsIn } from '../game/campaign.ts';
import { PICKS, pickById, SKINS, skinById } from '../game/cosmetics.ts';
import {
  ACHIEVEMENTS,
  DAILY_ENTRY,
  DAILY_REWARD,
  MAX_ENERGY,
  MISSIONS,
  RELICS,
  achievementClaimable,
  achievementDone,
  achievementPoints,
  achievementsPending,
  buyRefill,
  COSMETIC_GOALS,
  goalReached,
  claimAchievement,
  claimMission,
  dailyLimit,
  dailyStatus,
  dayKey,
  playStreak,
  FEATURES,
  featureOpen,
  featureMissing,
  takeNewFeatures,
  type Feature,
  totalStars,
  titleOf,
  TITLES,
  claimMastery,
  masteryClaimable,
  regionMastered,
  MASTERY_GEMS,
  energyRefillIn,
  fmtTime,
  levelInfo,
  missionClaimable,
  missionProgress,
  missionsPending,
  msToMidnight,
  refillPrice,
  regenEnergy,
  RELIC_DUP_GEMS,
  RELIC_SET_GEMS,
  relicsFound,
  energyFullIn,
  type Achievement,
} from '../game/meta.ts';
import {
  CHECKIN,
  checkinDone,
  checkinIndex,
  checkinReady,
  claimCheckin,
  claimEventReward,
  EVENT_TRACK,
  eventClaimable,
  eventPending,
  eventPoints,
  SPECIALS,
  specialChambers,
  specialLimit,
  specialStatus,
  specialsAvailable,
  trackCycle,
  weekInfo,
} from '../game/events.ts';
import { MinerPuppet, type PuppetMode } from '../game/miner.ts';
import { initNotifications, notifyChallenge, scheduleReminders } from '../game/notify.ts';
import { disableWebPush, enableWebPush, webPushPermission, webPushSupported } from '../game/webpush.ts';
import {
  addFriend,
  removeFriend,
  acceptFriend,
  dropRequest,
  friendState,
  globalRank,
  hardestLevels,
  levelStat,
  type LevelStat,
  incomingRequests,
  requestFriend,
  type RankMetric,
  testPush,
  PUSH_FN,
  challenge,
  ensureProfile,
  friends,
  inbox,
  leaderboard,
  markSeen,
  myProfile,
  myStats,
  onlineEnabled,
  publicProfile,
  pushStats,
  submitDaily,
  type Challenge,
  type Friend,
  type PublicProfile,
} from '../online/online.ts';
import { exitApp, haptic, isNative, setHaptics } from '../game/platform.ts';
import { dailyLevel } from '../game/pool.ts';
import { REGION_ORDER, REGIONS } from '../game/regions.ts';
import { isBlankSave, persist, resetSave, save } from '../game/save.ts';
import { dailyShareText, inviteLink, shareText, SITE } from './share.ts';
import { accountSlot, fillAccount, googleButton, guestLoss, guestModal, startGoogle } from './accountUi.ts';
import { account, guestDaysLeft } from '../online/account.ts';
import { creativePage, fillFriendCaves } from './creative.ts';
import { $, $$, artIcon, cardIcon, closeModal, esc, hideScreen, mechanicIcon, modalOpen, openModal, regionMedal, showScreen, stars, toast } from './dom.ts';
import { animateRewards, gemBurst, gemCounterLocked, holdGemCounter } from './fx.ts';
import { canInstall, installSheet, isStandalone, maybeOfferInstall } from './install.ts';
import { nav } from './nav.ts';
import { walletHtml } from './wallet.ts';
import { ROLE_ICON, ROLE_NAME, type Who } from '../core/coop.ts';
import { COOP_LEVELS } from '../levels/coop.ts';
import { localMode, onLobby, onlinePlayers, updateLobby } from '../online/link.ts';
import {
  coopDone,
  coopStarsTotal,
  coopUnlocked,
  createRoom,
  currentRoom,
  inRoom,
  inviteFriend,
  joinRoom,
  leaveRoom,
  myWho,
  onRoomChange,
  pickLevel,
  playerOf,
  startRoom,
  swapRoles,
} from './together.ts';

const VERSION = '9.1.6';
const UI = (n: string) => `assets/ui/${n}`;
const MODE_ART: Record<Feature, string> = {
  infinite: 'mode-infinite.webp',
  daily: 'mode-daily.webp',
  specials: 'mode-weekly.webp',
  together: 'mode-coop.webp',
  creative: 'mode-creative.webp',
};
const GEM = `<img src="${GEM_ART}" alt="diamantes">`;
const GEM_INLINE = `<img class="ui-gem-inline" src="${GEM_ART}" alt="diamantes">`;
const CRYSTAL = `<img src="${UI('event-hex.png')}" alt="🔮">`;
/** Metros de profundidade por fase (régua da Descida). */
const METERS = 12;
/** Distância vertical entre as fases na trilha (px). */
/** Distância vertical entre duas fases na trilha (em onda, então dá para ser curta). */
const ROW = 62;

type Act = (el: HTMLElement) => void;
type Actions = Record<string, Act>;
type Pt = { x: number; y: number };

/** Centro de um elemento na tela (guardado antes de redesenhar a tela). */
function centerOf(el: Element | null | undefined): Pt | undefined {
  if (!el) return undefined;
  const r = el.getBoundingClientRect();
  return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
}

const reduceMotion = prefersReducedMotion;

// =====================================================================
// Moldura: barra superior e cinto de ferramentas (fixos), páginas que deslizam
// =====================================================================

type Tab = 'shop' | 'forge' | 'home' | 'modes' | 'rewards' | 'profile';
/** Abas da barra de baixo, na ordem. Loja e Perfil abrem pela barra de cima. */
const TABS: Tab[] = ['home', 'modes', 'rewards', 'forge'];

interface PageOpts {
  tab: Tab;
  /** Identifica a página: mesma chave = redesenho sem transição (mantém a rolagem). */
  key: string;
  /** Página interna (com botão voltar). */
  back?: (() => void) | null;
  title?: string;
  sub?: string;
  cls?: string;
  /** Sem barra superior e sem cinto (ajustes durante a partida). */
  solo?: boolean;
}

let currentBack: (() => void) | null = null;
let current: { tab: Tab; key: string; depth: number } | null = null;
let actions: Actions = {};

function frameHtml() {
  return `<div class="mx-frame">
    <header class="mx-top">
      <button class="mx-me" data-act="profile" aria-label="Perfil">
        <span class="mx-ring"><img data-face alt=""></span>
        <span class="mx-me-text"><b data-name></b><small data-lv></small></span>
      </button>
      <button class="res" data-act="energy" aria-label="Energia"><img src="${UI('ico-energy-abismo.svg')}" alt=""><span data-energy></span><small data-refill></small></button>
      <button class="res" data-act="gems" aria-label="Diamantes"><img src="${GEM_ART}" alt=""><span data-gems></span><i>+</i></button>
      ${onlineEnabled() ? `<button class="mx-gear mx-friends" data-act="friends" aria-label="Amigos"><img src="${UI('ico-friends-abismo.svg')}" alt=""></button>` : ''}
      <button class="mx-gear" data-act="gear" aria-label="Ajustes"><img src="${UI('ico-settings-abismo.svg')}" alt=""></button>
    </header>
    <main class="mx-stage"></main>
    <nav class="mx-dock" aria-label="Navegação">
      <span class="mx-lamp" aria-hidden="true"></span>
      <button data-act="tab" data-tab="home"><img src="${UI('nav-start-abismo.svg')}" alt=""><span>Início</span></button>
      <button data-act="tab" data-tab="modes"><img src="${UI('nav-modes.svg')}" alt=""><span>Modos</span></button>
      <button data-act="tab" data-tab="rewards"><img src="${UI('nav-rewards-abismo.svg')}" alt=""><span>Recompensas</span></button>
      <button data-act="tab" data-tab="forge"><img src="${UI('nav-outfit-abismo.svg')}" alt=""><span>Visual</span></button>
    </nav>
  </div>`;
}

/** Abre a página raiz de uma aba. */
function openTab(t: Tab) {
  ({ shop: shopPage, forge: () => forgePage(), home: () => home(), modes: modesPage, rewards: rewardsPage, profile: () => profilePage() })[t]();
}
const backToTab = () => openTab(current?.tab ?? 'home');

const shellActions: Actions = {
  profile: () => {
    const t = current?.tab ?? 'home';
    if (current?.key !== 'profile') profilePage(t === 'profile' ? undefined : () => openTab(t));
  },
  energy: () => energyPage(),
  gems: () => {
    const t = current?.tab ?? 'home';
    if (current?.key !== 'shop') shopPage(t === 'shop' ? undefined : () => openTab(t));
  },
  gear: () => {
    const t = current?.tab ?? 'home';
    settings(() => openTab(t));
  },
  // Amigos ficam na barra de cima, à vista em qualquer aba.
  friends: () => {
    const t = current?.tab ?? 'home';
    friendsPage(() => openTab(t));
  },
  tab: (el) => {
    const t = el.dataset.tab as Tab;
    // Já na tela inicial: o botão Descer alterna entre o topo e a trilha.
    if (t === 'home' && current?.key === 'home') {
      const sc = document.querySelector<HTMLElement>('.dz:not(.leaving) .mx-scroll');
      if (sc && sc.scrollTop > 40) return sc.scrollTo({ top: 0, behavior: reduceMotion() ? 'auto' : 'smooth' });
      return scrollToCurrent(true);
    }
    openTab(t);
  },
  back: () => currentBack?.(),
};

/** Garante a moldura na tela e devolve-a. */
function ensureFrame(): HTMLElement {
  const screen = $('#screen');
  const existing = screen.hidden ? null : screen.querySelector<HTMLElement>('.mx-frame');
  if (existing) return existing;
  current = null;
  const el = showScreen(frameHtml(), {}, 'mx');
  el.addEventListener('click', (e) => {
    const t = (e.target as HTMLElement).closest<HTMLElement>('[data-act]');
    if (!t || !el.contains(t) || t.hasAttribute('disabled') || t.closest('.leaving')) return;
    // A barra fixa não herda ações com o mesmo nome de uma página (ex.: abas do Criativo).
    const fn = t.closest('.mx-top, .mx-dock') ? shellActions[t.dataset.act!] : actions[t.dataset.act!];
    if (fn) {
      sfx('tap');
      fn(t);
    }
  });
  return el.querySelector<HTMLElement>('.mx-frame')!;
}

/** Atualiza avatar, nível, selos do cinto e qual aba está acesa. */
function refreshChrome(frame: HTMLElement, tab: Tab) {
  const x = levelInfo();
  const face = minerPreview(save.skin, save.pick, 112, 'face');
  for (const img of $$<HTMLImageElement>('[data-face]', frame)) if (img.getAttribute('src') !== face) img.src = face;
  $('[data-name]', frame).textContent = save.name || 'Explorador';
  $('[data-lv]', frame).textContent = `Nível ${x.lv}`;
  $('.mx-ring', frame).style.setProperty('--xp', `${(x.rest / x.need) * 360}deg`);
  const badges: Partial<Record<Tab, number | string>> = {
    modes: (dailyStatus() === 'none' && featureOpen('daily') ? 1 : 0) + (featureOpen('specials') ? specialsAvailable() : 0) + pendingChallenges.length,
    rewards: (checkinReady() ? 1 : 0) + missionsPending() + achievementsPending() + eventPending(),
    forge: earnedReady(),
  };
  for (const b of $$('.mx-dock [data-tab]', frame)) {
    const t = b.dataset.tab as Tab;
    b.classList.toggle('on', t === tab);
    if (t === tab) b.setAttribute('aria-current', 'page');
    else b.removeAttribute('aria-current');
    b.querySelector('.badge-dot')?.remove();
    const n = badges[t];
    if (n) b.insertAdjacentHTML('beforeend', `<span class="badge-dot">${n}</span>`);
  }
  // Amigos: bolinha com os desafios de amigos ainda não vistos.
  const fr = frame.querySelector<HTMLElement>('.mx-friends');
  if (fr) {
    fr.querySelector('.badge-dot')?.remove();
    const n = pendingChallenges.length + pendingRequests.length;
    if (n) fr.insertAdjacentHTML('beforeend', `<span class="badge-dot">${n}</span>`);
  }
  // Conta temporária (sem Google) com progresso: "!" na engrenagem, onde fica o botão do Google.
  const gear = frame.querySelector<HTMLElement>('[data-act=gear]');
  if (gear) {
    gear.querySelector('.badge-dot')?.remove();
    if (guestDaysLeft() !== null && !isBlankSave()) gear.insertAdjacentHTML('beforeend', '<span class="badge-dot warn">!</span>');
  }
  // Loja e Perfil não estão na barra de baixo: a luz some.
  frame.style.setProperty('--tab', String(TABS.indexOf(tab)));
  frame.classList.toggle('no-tab', !TABS.includes(tab));
  refreshTop();
}

type Swap = 'none' | 'fwd' | 'rev' | 'push' | 'pop' | 'fade';

/** Mostra uma página dentro da moldura, com a transição certa para a navegação feita. */
export function page(o: PageOpts, body: string, acts: Actions): HTMLElement {
  regenEnergy();
  setMusicScene('menu');
  if (modalOpen() && !$('#modal').classList.contains('blocking')) closeModal();
  const frame = ensureFrame();
  frame.classList.toggle('solo', !!o.solo);
  currentBack = o.back ?? null;
  actions = { ...shellActions, ...acts };
  const depth = o.back ? 1 : 0;
  const stage = $('.mx-stage', frame);
  for (const l of $$('.mx-page.leaving', stage)) l.remove();
  const old = stage.querySelector<HTMLElement>('.mx-page');
  const same = !!old && current?.key === o.key;
  const keep = same ? (old!.querySelector('.mx-scroll')?.scrollTop ?? 0) : 0;
  let kind: Swap = 'none';
  if (old && !same && current) {
    if (current.tab !== o.tab && depth === 0 && current.depth === 0) kind = TABS.indexOf(o.tab) > TABS.indexOf(current.tab) ? 'fwd' : 'rev';
    else if (depth > current.depth) kind = 'push';
    else if (depth < current.depth) kind = 'pop';
    else kind = 'fade';
  } else if (!old) kind = 'fade';
  current = { tab: o.tab, key: o.key, depth };
  refreshChrome(frame, o.tab);

  const head = o.title
    ? `<header class="mx-head">${o.back ? `<button class="mx-back" data-act="back" aria-label="Voltar">${actionIcon('back')}</button>` : ''}<div><h1>${o.title}</h1>${o.sub ? `<p>${o.sub}</p>` : ''}</div></header>`
    : '';
  // Controles de escolha funcionam como botões nativos, inclusive com Tab e Enter.
  // Mantém o foco na escolha ativa depois de trocar o filtro (a página é reconstruída).
  const focused = old?.querySelector<HTMLButtonElement>('.seg button:focus-visible');
  const focusAct = focused?.dataset.act;
  const fresh = document.createElement('section');
  fresh.className = `mx-page ${o.cls ?? ''}`;
  fresh.innerHTML = `<div class="mx-scroll">${head}${body}</div>`;
  for (const img of fresh.querySelectorAll('img')) img.decoding = 'async';
  for (const group of $$<HTMLElement>('.seg', fresh)) {
    group.setAttribute('role', 'group');
    for (const button of $$<HTMLButtonElement>('button', group)) button.setAttribute('aria-pressed', String(button.classList.contains('on')));
  }
  stage.appendChild(fresh);
  if (focusAct) {
    $$<HTMLButtonElement>('.seg button.on', fresh).find((b) => b.dataset.act === focusAct)?.focus({ preventScroll: true });
  }
  if (same) {
    fresh.dataset.same = '1';
    fresh.querySelector('.mx-scroll')!.scrollTop = keep;
  }
  if (old) {
    if (kind === 'none' || reduceMotion()) old.remove();
    else {
      old.classList.add('leaving');
      animateSwap(old, fresh, kind);
    }
  } else if (kind === 'fade' && !reduceMotion()) {
    fresh.animate([{ opacity: 0, transform: 'scale(.985)' }, { opacity: 1, transform: 'none' }], { duration: 260, easing: 'ease-out' });
  }
  return fresh;
}

const EASE = 'cubic-bezier(.22,.9,.24,1)';

function animateSwap(old: HTMLElement, fresh: HTMLElement, kind: Swap) {
  const frames: Record<Exclude<Swap, 'none'>, [Keyframe[], Keyframe[]]> = {
    fwd: [
      [{ transform: 'translateX(0)', opacity: 1 }, { transform: 'translateX(-28%)', opacity: 0 }],
      [{ transform: 'translateX(28%)', opacity: 0 }, { transform: 'translateX(0)', opacity: 1 }],
    ],
    rev: [
      [{ transform: 'translateX(0)', opacity: 1 }, { transform: 'translateX(28%)', opacity: 0 }],
      [{ transform: 'translateX(-28%)', opacity: 0 }, { transform: 'translateX(0)', opacity: 1 }],
    ],
    push: [
      [{ transform: 'translateX(0)', filter: 'brightness(1)' }, { transform: 'translateX(-22%)', filter: 'brightness(.45)' }],
      [{ transform: 'translateX(100%)' }, { transform: 'translateX(0)' }],
    ],
    pop: [
      [{ transform: 'translateX(0)' }, { transform: 'translateX(100%)' }],
      [{ transform: 'translateX(-22%)', filter: 'brightness(.45)' }, { transform: 'translateX(0)', filter: 'brightness(1)' }],
    ],
    fade: [
      [{ opacity: 1 }, { opacity: 0 }],
      [{ opacity: 0, transform: 'translateY(10px)' }, { opacity: 1, transform: 'none' }],
    ],
  };
  const [out, inn] = frames[kind as Exclude<Swap, 'none'>];
  if (kind === 'pop') old.style.zIndex = '2';
  const d = kind === 'fade' ? 220 : 320;
  old.animate(out, { duration: d, easing: EASE, fill: 'forwards' }).onfinish = () => old.remove();
  fresh.animate(inn, { duration: d, easing: EASE });
}

export function refreshTop() {
  regenEnergy();
  if (!gemCounterLocked()) for (const el of $$('[data-gems]')) el.textContent = String(save.diamonds);
  for (const el of $$('[data-energy]')) el.textContent = `${save.energy}/${MAX_ENERGY}`;
  const refill = energyRefillIn();
  for (const el of $$('[data-refill]')) el.textContent = refill ? fmtTime(refill) : '';
}

// Relógios ao vivo (energia, missões, puzzle diário, check-in).
setInterval(() => {
  if ($('#screen')?.hidden) return;
  refreshTop();
  for (const el of $$('[data-midnight]')) el.textContent = fmtTime(msToMidnight());
}, 1000);

/** Liga os <canvas data-puppet> da página a exploradores animados. */
function puppets(root: HTMLElement): MinerPuppet[] {
  const dpr = Math.min(window.devicePixelRatio || 1, 2.5);
  return $$<HTMLCanvasElement>('canvas[data-puppet]', root).map((cv) => {
    const size = Number(cv.dataset.size || 160);
    cv.width = Math.round(size * dpr);
    cv.height = Math.round(size * dpr);
    cv.style.width = cv.style.height = `${size}px`;
    const frame = cv.dataset.frame ? (cv.dataset.frame.split(',').map(Number) as [number, number, number]) : undefined;
    const p = new MinerPuppet(cv, skinById(cv.dataset.skin || save.skin).colors, pickById(cv.dataset.pick || save.pick).colors, frame);
    p.mode = (cv.dataset.mode as PuppetMode) || 'idle';
    return p;
  });
}

// ---------- Energia ----------

/** Executa a ação só se houver energia (ou se for grátis); senão abre a tela de recarga. */
function withEnergy(fn: () => void, cost = 1) {
  regenEnergy();
  if (!cost || save.energy > 0) fn();
  else energyPage(fn);
}

/** Energia para entrar numa fase da campanha: fases já concluídas são grátis. */
const levelCost = (r: RegionId, i: number) => (save.stars[CAMPAIGN[r][i].id] ? 0 : 1);
const BOLT = `<img class="bolt" src="${UI('ico-bolt.png')}" alt="⚡">`;

function notEnoughGems() {
  toast('Diamantes insuficientes.');
  haptic('error');
  shopPage();
}

// ---------- Prêmio com celebração ----------

interface RewardShow {
  eyebrow: string;
  title: string;
  img: string;
  gems: number;
  crystals?: number;
  note?: string;
  imgCls?: string;
}

/** Modal de prêmio: arte girando com raios de luz e números subindo. Ao coletar, os diamantes voam até o contador. */
function rewardModal(r: RewardShow, after: () => void) {
  sfx('win');
  haptic('success');
  const release = holdGemCounter(r.gems);
  const m = openModal(
    `<div class="reward-show"><span class="rays"></span><img class="rs-img ${r.imgCls ?? ''}" src="${r.img}" alt=""></div>
     <small class="eyebrow">${r.eyebrow}</small><h2>${r.title}</h2>
     <div class="reward-big">
       ${r.gems ? `<span class="reward gem-reward" data-gems-reward="${r.gems}">${GEM}+<b>${r.gems}</b></span>` : ''}
       ${r.crystals ? `<span class="reward crystal-reward">${CRYSTAL}+<b>${r.crystals}</b></span>` : ''}
     </div>
     ${r.note ? `<p class="muted small">${r.note}</p>` : ''}
     <button class="btn gold big" data-act="ok">Coletar</button>`,
    {
      ok: () => {
        const from = centerOf(m.querySelector('.gem-reward'));
        closeModal();
        after();
        if (r.gems) void gemBurst(r.gems, from, { label: false });
      },
    },
    { cls: 'celebrate blocking', onClose: release },
  );
  animateRewards(m, 300);
}

// =====================================================================
// A Descida (início): a campanha como um corte vertical da terra
// =====================================================================

/**
 * Onde o explorador está: a última fase em que o jogador entrou (mesmo repetindo uma já
 * concluída). Ao vencer, ele já avança para a seguinte (play.ts). Sem registro, ou se a fase
 * não está aberta, é a primeira não concluída.
 */
function hereLevel(): { region: RegionId; index: number } {
  const lp = save.lastPlayed;
  if (lp && CAMPAIGN[lp.region]?.[lp.index] && levelOpen(lp.region, lp.index)) return lp;
  return nextLevel();
}

function nextLevel(): { region: RegionId; index: number } {
  for (const r of REGION_ORDER) {
    if (!save.unlocked.includes(r)) continue;
    const i = CAMPAIGN[r].findIndex((l) => !save.stars[l.id]);
    if (i >= 0) return { region: r, index: i };
  }
  const last = [...save.unlocked].pop() ?? 'forest';
  return { region: last, index: CAMPAIGN[last].length - 1 };
}

/** Índice global da fase (para a régua de profundidade). */
function globalIndex(region: RegionId, index: number) {
  let g = 0;
  for (const r of REGION_ORDER) {
    if (r === region) return g + index;
    g += CAMPAIGN[r].length;
  }
  return g;
}

/**
 * A trilha é uma onda que atravessa a tela de um lado ao outro (uma volta a cada 6 fases).
 * Assim as fases ficam mais juntas na vertical e se chega rápido onde o jogador parou.
 */
const nodeX = (g: number) => 50 + Math.sin((g * Math.PI) / 3 + Math.PI / 6) * 36;

/** Caminho suave (SVG) entre as fases de uma camada. */
function trailPath(g0: number, from: number, to: number) {
  let d = '';
  for (let i = from; i <= to; i++) {
    const x = nodeX(g0 + i).toFixed(2);
    const y = i * ROW + ROW / 2;
    if (i === from) d += `M${x} ${y}`;
    else {
      const px = nodeX(g0 + i - 1).toFixed(2);
      d += ` C${px} ${y - ROW * 0.5} ${x} ${y - ROW * 0.5} ${x} ${y}`;
    }
  }
  return d;
}

/** Silhueta da superfície: montanhas, a boca da caverna e o guincho com a corda. */
const SURFACE_SVG = `<svg class="dz-land" viewBox="0 0 400 150" preserveAspectRatio="xMidYMax slice" aria-hidden="true">
  <path d="M0 92 L38 60 L66 78 L104 34 L142 74 L170 58 L206 86 L246 40 L284 70 L318 48 L356 80 L400 56 V150 H0 Z" fill="#17233a"/>
  <path d="M0 112 L52 94 L96 104 L140 88 L180 102 L222 92 L262 106 L310 90 L352 104 L400 94 V150 H0 Z" fill="#101a2c"/>
  <path d="M0 128 C70 118 130 122 168 126 L176 150 H0 Z M232 126 C270 120 330 116 400 124 V150 H224 Z" fill="#0b1322"/>
  <path d="M168 126 C182 110 218 110 232 126 L236 150 H164 Z" fill="#03060c"/>
  <g stroke="#6b4a2e" stroke-width="5" stroke-linecap="round"><path d="M176 128 L200 82 L224 128"/></g>
  <rect x="188" y="76" width="24" height="9" rx="3" fill="#8a6038"/>
  <circle cx="200" cy="80" r="6" fill="#3a2a1e" stroke="#c99a5a" stroke-width="2"/>
  <path d="M200 86 V150" stroke="#d8b27a" stroke-width="2" stroke-dasharray="4 3"/>
  <circle cx="214" cy="96" r="3.2" fill="#ffd36a"/><circle cx="214" cy="96" r="12" fill="#ffd36a" opacity=".18"/>
</svg>`;

/**
 * Tela inicial. Abre no topo (portas Fases e Infinito à vista).
 * `atTrail` = voltar de uma fase: abre já na trilha, onde o explorador está.
 */
export function home(focus?: RegionId, atTrail = false) {
  refreshUnlocks();
  if (!save.name) return askName(() => home());
  const here = hereLevel();
  const gHere = globalIndex(here.region, here.index);
  const ready = checkinReady();
  const pending = missionsPending();
  let g0 = 0;
  const layers = REGION_ORDER.map((r) => {
    const def = REGIONS[r];
    const art = `;--region-art:url('${new URL(UI(`region-${r}.webp`), document.baseURI)}')`;
    const list = CAMPAIGN[r];
    const open = save.unlocked.includes(r);
    const startG = g0;
    g0 += list.length;
    const lastDone = list.reduce((a, l, i) => (save.stars[l.id] ? i : a), -1);
    const nodes = list
      .map((l, i) => {
        const g = startG + i;
        const ok = open && levelOpen(r, i);
        const st = save.stars[l.id] ?? 0;
        const isHere = open && r === here.region && i === here.index;
        return `<button class="dz-node ${st ? 'done' : ''} ${isHere ? 'here' : ''} ${ok ? '' : 'locked'}" style="left:${nodeX(g)}%;top:${i * ROW + ROW / 2}px"
            data-act="lv" data-r="${r}" data-i="${i}" data-depth="${g * METERS}" ${isHere ? 'aria-current="step"' : ''} aria-label="Fase ${i + 1}: ${esc(l.name)}">
          <span class="dz-disc">${ok ? i + 1 : '<i class="lock"></i>'}</span>
          ${st ? `<span class="dz-stars">${stars(st)}</span>` : ''}
          ${l.intro?.length && ok && !st ? '<span class="dz-new" title="Nova mecânica">!</span>' : ''}
        </button>`;
      })
      .join('');
    const prev = previousRegion(r);
    const have = prev ? completedIn(prev) : 0;
    const prevOpen = !prev || save.unlocked.includes(prev);
    const gate = open
      ? ''
      : `<div class="dz-gate">
          <p>${def.pitch}</p>
          ${
            prevOpen
              ? `<div class="bar"><i style="width:${Math.min(100, (have / def.unlockAfter) * 100)}%"></i><span>${have}/${def.unlockAfter} fases em ${prev ? REGIONS[prev].name : ''}</span></div>
                 <button class="btn gold small" data-act="unlock" data-r="${r}">Liberar agora · ${GEM} ${def.price}</button>`
              : `<p class="muted small">Libere ${prev ? REGIONS[prev].name : ''} primeiro.</p>`
          }
        </div>`;
    const hereHtml =
      open && r === here.region
        ? `<div class="dz-me" style="left:${nodeX(gHere)}%;top:${here.index * ROW + ROW / 2}px"><span class="dz-light"></span><canvas data-puppet data-size="78" data-frame="-4,-6,72"></canvas></div>`
        : '';
    return `<section class="dz-layer dz-${r} ${open ? '' : 'sealed'}" data-region="${r}" style="--ac:${def.accent}${art}">
      <header class="dz-head">
        <img class="dz-medal" src="${UI(`medal-${r}.webp`)}" alt="">
        <div class="dz-title"><h2>${def.name}</h2><p>${startG * METERS} a ${(g0 - 1) * METERS} m de profundidade</p></div>
        ${open ? `<span class="dz-score"><b>★ ${starsIn(r)}</b><small>de ${list.length * 3}</small></span>` : '<span class="dz-score sealed"><i class="lock"></i></span>'}
      </header>
      ${gate}
      <div class="dz-trail" style="height:${list.length * ROW}px">
        <svg viewBox="0 0 100 ${list.length * ROW}" preserveAspectRatio="none" aria-hidden="true">
          <path class="rope" d="${trailPath(startG, 0, list.length - 1)}"/>
          ${lastDone >= 0 && open ? `<path class="rope lit" d="${trailPath(startG, 0, Math.min(list.length - 1, lastDone + 1))}"/>` : ''}
        </svg>
        ${nodes}${hereHtml}
      </div>
    </section>`;
  }).join('');

  const el = page(
    { tab: 'home', key: 'home', cls: 'dz' },
    `<section class="dz-surface">
       <div class="dz-sky"><i></i><i></i><i></i><i></i><i></i><i></i></div>
       <h1 class="dz-logo"><img class="dz-wordmark-art" src="${UI('scenes/abismo-wordmark.webp')}" alt="Abismo" width="240" height="70"><small>Guardiões das Profundezas</small></h1>
       ${streakChip()}
       <div class="dz-doors">
         <button class="dz-door d-camp" data-act="fases">
           <img src="${UI(`medal-${here.region}.webp`)}" alt="">
           <b>Fases</b><small>Uma mecânica nova por vez</small>
           <span class="dz-door-stat">★ ${totalStars()}/${totalLevels * 3}</span>
           <span class="dz-door-stat">${REGIONS[here.region].name} · fase ${here.index + 1}</span>
         </button>
         <button class="dz-door d-inf" data-act="infinito">
           <img src="${UI(MODE_ART.infinite)}" alt="">
           <b>Infinito</b><small>Tudo misturado, sem fim</small>
           <span class="dz-door-stat">${save.infiniteBest ? `Recorde: caverna ${save.infiniteBest}` : 'Sem recorde ainda'}</span>
           <span class="dz-door-stat">${BOLT}1 por descida</span>
         </button>
       </div>
       <div class="dz-today">
         <button class="dz-pill ${ready ? 'ready' : ''}" data-act="checkin">
           <img src="${UI('rewards/daily-chest.svg')}" alt="">
           <span><b>${ready ? 'Recompensa do dia' : 'Próxima recompensa'}</b><small>${ready ? `Dia ${checkinIndex() + 1} de 7` : `em <span data-midnight>${fmtTime(msToMidnight())}</span>`}</small></span>
         </button>
         <button class="dz-pill" data-act="missions">
           <img src="${UI('badge-mountain.png')}" alt="">
           <span><b>Missões</b><small>${pending ? `${pending} prêmio${pending > 1 ? 's' : ''} para pegar` : `${save.missions.claimed.length}/${MISSIONS.length} feitas hoje`}</small></span>
         </button>
       </div>
       ${onlineEnabled() ? '<div class="dz-guest" data-guest hidden></div>' : ''}
       ${onlineEnabled() ? '<button class="dz-friends" data-act="friends"><span class="dzf-faces" data-faces></span><span class="dzf-text"><b>Amigos</b><small data-friends-line>Compare recordes com seus amigos</small></span><i class="go">›</i></button>' : ''}
       ${SURFACE_SVG}
     </section>
     <div class="dz-depth" aria-hidden="true"><b data-depth>0</b> m</div>
     ${layers}
     <footer class="dz-floor"><p>O fundo do Abismo guarda mais segredos. Novas regiões chegam em breve.</p></footer>`,
    {
      lv: (b) => levelSheet(b.dataset.r as RegionId, Number(b.dataset.i)),
      fases: () => scrollToCurrent(true),
      friends: () => friendsPage(() => home()),
      infinito: () => infinitePage(),
      unlock: (b) => unlockModal(b.dataset.r as RegionId),
      checkin: () => dailyRewardsPage(),
      streak: () => streakModal(),
      locked: (b) => lockedToast(b.dataset.f as Feature),
      missions: () => rewardsPage(),
      go: () => withEnergy(() => nav.playCampaign(here.region, here.index), levelCost(here.region, here.index)),
    },
  );
  el.insertAdjacentHTML(
    'beforeend',
    `<button class="dz-go" data-act="go" aria-label="Continuar · ${REGIONS[here.region].name} · fase ${here.index + 1}"><span class="dz-go-icon">${actionIcon('play')}</span><span><b>Continuar</b><small>Fase ${here.index + 1} · ${levelCost(here.region, here.index) ? `${BOLT}1` : 'grátis'}</small></span></button>`,
  );
  const [me] = puppets(el);
  el.querySelector('.dz-me')?.addEventListener('click', () => {
    me?.dig();
    sfx('dig');
    haptic('light');
  });
  lockButtons(el, [['infinite', 'infinito']]);
  const prompted = maybeSamsungTip() || announceRegions() || announceFeature();
  if (!prompted) {
    if (canInstall()) maybeOfferInstall();
    else maybeOfferPush();
  }
  void guestCheck(el, prompted);
  void fillFriendsStrip(el);
  // Ao abrir pelo menu, começa no topo. Voltando de uma fase, começa na trilha.
  if (focus && focus !== here.region) scrollToRegion(el, focus);
  else if (atTrail && (!el.dataset.same || focus)) scrollToCurrent(false, el);
  else if (!el.dataset.same) el.querySelector<HTMLElement>('.mx-scroll')?.scrollTo({ top: 0 });
  wireDepth(el);
}

/** Posição vertical de um elemento dentro da área rolável. */
const yIn = (sc: HTMLElement, el: Element) => el.getBoundingClientRect().top - sc.getBoundingClientRect().top + sc.scrollTop;

function scrollToCurrent(smooth: boolean, root: ParentNode = document) {
  const sc = root.querySelector<HTMLElement>('.dz:not(.leaving) .mx-scroll');
  const me = sc?.querySelector('.dz-me');
  if (!sc) return;
  const top = Math.max(0, me ? yIn(sc, me) - sc.clientHeight * 0.55 : 0);
  // Longe demais: pula quase até lá e só desliza o último pedaço (não fica rolando por segundos).
  if (smooth && Math.abs(top - sc.scrollTop) > sc.clientHeight * 1.5) {
    sc.scrollTo({ top: top + (top > sc.scrollTop ? -1 : 1) * sc.clientHeight * 0.6, behavior: 'auto' });
  }
  sc.scrollTo({ top, behavior: smooth && !reduceMotion() ? 'smooth' : 'auto' });
}

function scrollToRegion(root: HTMLElement, r: RegionId, smooth = false) {
  const sc = root.querySelector<HTMLElement>('.mx-scroll');
  const layer = root.querySelector<HTMLElement>(`.dz-layer[data-region="${r}"]`);
  const topBar = document.querySelector<HTMLElement>('.mx-top')?.offsetHeight ?? 60;
  if (sc && layer) sc.scrollTo({ top: yIn(sc, layer) - topBar + 6, behavior: smooth && !reduceMotion() ? 'smooth' : 'auto' });
}

/** Mecânicas que a região ensina (as fichas dos tutoriais dela). */
function regionMechanics(r: RegionId) {
  const ids = [...new Set(CAMPAIGN[r].flatMap((l) => l.intro ?? []))];
  return ids.map((id) => MECHANICS[id as keyof typeof MECHANICS]).filter(Boolean);
}

function mechChips(r: RegionId) {
  const list = regionMechanics(r);
  return list.length
    ? `<div class="rn-mechs">${list.map((m) => `<span class="rn-mech"><i>${mechanicIcon(m)}</i>${m.name}</span>`).join('')}</div>`
    : '';
}

function markRegionSeen(r: RegionId, open: boolean) {
  if (!save.seenRegions.includes(r)) save.seenRegions.push(r);
  if (open && !save.seenOpen.includes(r)) save.seenOpen.push(r);
  persist();
}

/**
 * Região liberada (por fases ou comprada): volta à Descida, comemora com um aviso bem claro
 * e desce até ela, que se abre com as fases aparecendo uma a uma.
 */
export function revealRegion(r: RegionId) {
  markRegionSeen(r, true);
  home();
  const def = REGIONS[r];
  sfx('win');
  haptic('success');
  openModal(
    `<div class="reward-show"><span class="rays"></span><img class="rs-img medal" src="${UI(`medal-${r}.webp`)}" alt=""></div>
     <small class="eyebrow rn-eyebrow" style="--ac:${def.accent}">🔓 Nova região liberada</small><h2>${def.icon} ${def.name}</h2>
     <p>${def.pitch}</p>
     ${mechChips(r)}
     <p class="muted small">${CAMPAIGN[r].length} fases novas te esperam lá embaixo.</p>
     <button class="btn gold big" data-act="go" style="width:100%">Descer até lá</button>`,
    {
      go: () => {
        closeModal();
        const page = document.querySelector<HTMLElement>('.dz:not(.leaving)');
        if (!page) return;
        scrollToRegion(page, r, true);
        setTimeout(() => {
          page.querySelector(`.dz-layer[data-region="${r}"]`)?.classList.add('unsealing');
          sfx('key');
        }, reduceMotion() ? 0 : 520);
      },
    },
    { cls: 'celebrate blocking' },
  );
}

/** Região que chegou numa atualização (ainda lacrada): avisa que existe e como liberar. */
function newRegionModal(r: RegionId) {
  markRegionSeen(r, false);
  const def = REGIONS[r];
  const prev = previousRegion(r);
  const have = prev ? completedIn(prev) : 0;
  sfx('key');
  haptic('success');
  openModal(
    `<div class="reward-show"><span class="rays"></span><img class="rs-img medal" src="${UI(`medal-${r}.webp`)}" alt=""></div>
     <small class="eyebrow rn-eyebrow" style="--ac:${def.accent}">✨ Região nova no Abismo</small><h2>${def.icon} ${def.name}</h2>
     <p>${def.pitch}</p>
     ${mechChips(r)}
     ${
       prev
         ? `<div class="unlock-req"><span>Para liberar: conclua <b>${def.unlockAfter} fases</b> em ${REGIONS[prev].name} ou use 💎 ${def.price}</span>
            ${save.unlocked.includes(prev) ? `<div class="bar"><i style="width:${Math.min(100, (have / def.unlockAfter) * 100)}%"></i><span>${have}/${def.unlockAfter}</span></div>` : ''}</div>`
         : ''
     }
     <button class="btn gold big" data-act="go" style="width:100%">Ver no mapa</button>`,
    {
      go: () => {
        closeModal();
        const page = document.querySelector<HTMLElement>('.dz:not(.leaving)');
        if (page) scrollToRegion(page, r, true);
      },
    },
    { cls: 'celebrate' },
  );
}

/**
 * Na Descida: se alguma região foi liberada sem a comemoração aparecer, ou chegou uma região
 * nova numa atualização, mostra o aviso (uma por vez). Retorna true se mostrou.
 */
function announceRegions(): boolean {
  if (modalOpen()) return false;
  const opened = save.unlocked.find((r) => !save.seenOpen.includes(r));
  if (opened) {
    setTimeout(() => !modalOpen() && revealRegion(opened), 350);
    return true;
  }
  const added = REGION_ORDER.find((r) => !save.seenRegions.includes(r));
  if (added) {
    setTimeout(() => !modalOpen() && newRegionModal(added), 350);
    return true;
  }
  return false;
}

/** Régua de profundidade: mostra quantos metros abaixo está o centro da tela. */
function wireDepth(root: HTMLElement) {
  const sc = root.querySelector<HTMLElement>('.mx-scroll');
  const out = root.querySelector<HTMLElement>('[data-depth]');
  const box = root.querySelector<HTMLElement>('.dz-depth');
  if (!sc || !out || !box) return;
  const marks = $$('.dz-node', root).map((n) => ({ el: n, y: yIn(sc, n), depth: Number(n.dataset.depth) }));
  const heads = $$('.dz-head', root).map((h) => yIn(sc, h));
  const me = root.querySelector('.dz-me');
  const meY = me ? yIn(sc, me) : -1;
  const go = root.querySelector<HTMLElement>('.dz-go');
  const topH = document.querySelector<HTMLElement>('.mx-top')?.offsetHeight ?? 74;
  let raf = 0;
  let idle = 0;
  const update = () => {
    raf = 0;
    const mid = sc.scrollTop + sc.clientHeight * 0.5;
    let depth = 0;
    for (const m of marks) {
      if (m.y > mid) break;
      depth = m.depth;
    }
    out.textContent = String(depth);
    // A régua some quando o título de uma região passa por baixo dela (não cobre o nome).
    const band = sc.scrollTop + topH;
    const overHead = heads.some((y) => y > band - 120 && y < band + 60);
    box.classList.toggle('show', sc.scrollTop > 160 && !overHead);
    // "Continuar" sai da frente quando o explorador já está na tela (dá para tocar nele direto).
    const meVisible = meY > sc.scrollTop + topH && meY < sc.scrollTop + sc.clientHeight - 120;
    if (go && go.offsetParent) {
      // Mede a âncora, não a caixa animada; evita piscar se a transição mudar sua posição.
      const parent = go.offsetParent.getBoundingClientRect();
      const gx = parent.left + go.offsetLeft;
      const gy = parent.top + go.offsetTop;
      const scTop = sc.getBoundingClientRect().top;
      const nearby = gy - scTop + sc.scrollTop;
      const coversLevel = marks.some(({ el, y }) => {
        if (y < nearby - 68 || y > nearby + go.offsetHeight + 12) return false;
        const pin = el.getBoundingClientRect();
        return pin.left < gx + go.offsetWidth + 5 && pin.right > gx - 5 &&
          pin.top < gy + go.offsetHeight + 5 && pin.bottom > gy - 5;
      });
      const tucked = meVisible || coversLevel;
      go.classList.toggle('tucked', tucked);
      go.toggleAttribute('inert', tucked);
    }
  };
  sc.addEventListener(
    'scroll',
    () => {
      raf ||= requestAnimationFrame(update);
      // Enquanto rola, o botão fica transparente para não esconder as fases de baixo.
      go?.classList.add('scrolling');
      clearTimeout(idle);
      idle = window.setTimeout(() => {
        go?.classList.remove('scrolling');
        if (!raf) raf = requestAnimationFrame(update);
      }, 220);
    },
    { passive: true },
  );
  requestAnimationFrame(update);
}

/** Ficha da fase: sobe de baixo, com estrelas, meta e o botão de jogar. */
function levelSheet(r: RegionId, i: number) {
  const l = CAMPAIGN[r][i];
  if (!save.unlocked.includes(r)) return unlockModal(r);
  if (!levelOpen(r, i)) {
    toast('Conclua a fase anterior para descer até aqui.');
    haptic('light');
    return;
  }
  const st = save.stars[l.id] ?? 0;
  const best = save.moves[l.id];
  openModal(
    `<span class="sh-grip"></span>
     <header class="sh-biome" style="--ac:${REGIONS[r].accent};--sh-art:url('${new URL(UI(`region-${r}.webp`), document.baseURI)}')">
       <img src="${UI(`markers/${r}.svg`)}" alt="" width="48" height="48">
       <div><p class="sh-where">${REGIONS[r].name} · fase ${i + 1} · ${globalIndex(r, i) * METERS} m</p>
         <h2>${esc(l.name)}</h2></div>
     </header>
     <div class="big-stars">${stars(st)}</div>
     <div class="sh-facts">
       <div><b>${l.par ?? '—'}</b><small>meta de movimentos</small></div>
       <div><b>${best ?? '—'}</b><small>seu melhor</small></div>
     </div>
     ${l.intro?.length ? `<p class="sh-new">Esta fase ensina uma mecânica nova.</p>` : ''}
     <p class="sh-community" data-community hidden></p>
     <button class="btn gold big" data-act="go">${st ? 'Jogar de novo · grátis' : `Jogar · ${BOLT}1`}</button>
     <p class="muted small" style="margin:8px 0 0">${st ? 'Repetir fases concluídas não gasta energia.' : 'Entrar gasta 1 de energia. Morrer e recomeçar não gastam.'}</p>`,
    {
      go: () => {
        closeModal();
        withEnergy(() => nav.playCampaign(r, i), levelCost(r, i));
      },
    },
    { cls: 'sheet sheet-regional' },
  );
  void levelStat(l.id).then((st) => {
    const p = document.querySelector<HTMLElement>('#modal [data-community]');
    if (!p || !st || st.players < 2) return;
    p.hidden = false;
    p.innerHTML = `🏔 Comunidade: <b>${communityLine(st)}</b>`;
  });
}

const pct = (a: number, b: number) => Math.round((a / Math.max(1, b)) * 100);
const communityLine = (st: LevelStat) =>
  `${String(st.avg_tries).replace('.', ',')} tentativa${st.avg_tries === 1 ? '' : 's'} em média · ${pct(st.winners, st.players)}% venceram`;

/** Onde fica cada fase das Fases pelo id. */
function findLevel(id: string): { r: RegionId; i: number } | null {
  for (const r of REGION_ORDER) {
    const i = CAMPAIGN[r].findIndex((l) => l.id === id);
    if (i >= 0) return { r, i };
  }
  return null;
}

/** Ranking das fases mais temidas (dentro de Amigos › Ranking geral) com o melhor jogador de cada uma. */
function fillHardest(box: HTMLElement) {
  void hardestLevels(15).then((list) => {
    if (!box.isConnected) return;
    if (!list) return void (box.innerHTML = offlineNote('Ranking indisponível', true));
    const rows = list.map((st) => ({ st, at: findLevel(st.level_id) })).filter((x) => x.at);
    if (!rows.length) {
      box.innerHTML = menuNotice('map', 'Sem fases no ranking', 'Quando pelo menos duas pessoas jogarem a mesma fase, ela pode aparecer aqui.');
      return;
    }
    const me = myProfile()?.id;
    box.innerHTML = `<ol class="board rank hard-list">${rows
      .map(({ st, at }, k) => {
        const l = CAMPAIGN[at!.r][at!.i];
        const mine = save.stars[l.id] ?? 0;
        const open = save.unlocked.includes(at!.r) && levelOpen(at!.r, at!.i);
        const you = mine ? `<span class="hl-you ok">${'★'.repeat(mine)}${'☆'.repeat(3 - mine)}</span>` : open ? '<span class="hl-you">Você ainda não venceu</span>' : '<span class="hl-you lock">🔒 Mais fundo</span>';
        const best = st.best_id && st.best_name
          ? `<button class="hl-best" data-act="friend" data-id="${st.best_id}" ${st.best_id === me ? 'data-me="1"' : ''}><img src="${faceOf(st.best_skin ?? 'default')}" alt=""><span>👑 Melhor: <b>${esc(st.best_name)}${st.best_id === me ? ' (você)' : ''}</b> · ${st.best_moves} mov.</span><i class="go">›</i></button>`
          : st.winners
            ? '<p class="hl-best none">👑 O melhor aparece na próxima vitória nesta fase.</p>'
            : '<p class="hl-best none">👑 Ninguém venceu ainda. Seja o primeiro!</p>';
        return `<li class="${k < 3 ? `top${k + 1}` : ''}"><button class="row-btn" data-act="lv" data-r="${at!.r}" data-i="${at!.i}">
          <span class="pos">${k + 1}</span><img src="${UI(regionMedal(at!.r))}" alt="">
          <span class="who"><b>${esc(l.name)}</b><small>${REGIONS[at!.r].name} · fase ${at!.i + 1}</small><small>${communityLine(st)} · ${st.players} jogadores</small>${you}</span>
        </button>${best}</li>`;
      })
      .join('')}</ol>`;
  });
}

/** Tocar numa fase do ranking: abre a ficha se o jogador já chegou nela. */
function openRankedLevel(b: HTMLElement) {
  const r = b.dataset.r as RegionId;
  const i = Number(b.dataset.i);
  if (!save.unlocked.includes(r) || !levelOpen(r, i)) {
    toast('Você ainda não chegou nessa fase. Continue descendo!');
    haptic('light');
    return;
  }
  levelSheet(r, i);
}

export function mapPage(focus?: RegionId) {
  home(focus);
}

export function levels(region: RegionId = 'forest') {
  home(region === hereLevel().region ? undefined : region, true);
}

function unlockModal(r: RegionId) {
  const def = REGIONS[r];
  const prev = previousRegion(r);
  const prevOpen = !prev || save.unlocked.includes(prev);
  const have = prev ? completedIn(prev) : 0;
  openModal(
    `<div class="unlock-art"><img src="${UI(`medal-${r}.webp`)}" alt=""><i>🔒</i></div>
     <small class="eyebrow">Camada lacrada</small><h2>${def.name}</h2>
     <p>${def.pitch}</p>
     ${
       prevOpen
         ? `<div class="unlock-req"><span>Conclua <b>${def.unlockAfter} fases</b> em ${prev ? REGIONS[prev].name : ''}</span><div class="bar"><i style="width:${Math.min(100, (have / def.unlockAfter) * 100)}%"></i><span>${have}/${def.unlockAfter}</span></div></div>
            <p class="muted small" style="margin:10px 0 4px">ou libere agora:</p>${walletHtml(def.price)}`
         : `<p class="muted">Libere ${prev ? REGIONS[prev].name : ''} primeiro.</p>`
     }
     <div class="row"><button class="btn stone" data-act="no">Voltar</button><button class="btn gold" data-act="buy" ${prevOpen ? '' : 'disabled'}>${GEM} ${def.price}</button></div>`,
    {
      no: () => closeModal(),
      buy: () => {
        if (save.diamonds < def.price) {
          closeModal();
          return notEnoughGems();
        }
        save.diamonds -= def.price;
        save.unlocked.push(r);
        persist();
        closeModal();
        revealRegion(r);
      },
    },
  );
}

// =====================================================================
// Modos: recompensa diária, missões e desafios
// =====================================================================

const totalLevels = REGION_ORDER.reduce((a, r) => a + CAMPAIGN[r].length, 0);

/** Aba Desafios: Puzzle do dia e Desafios da semana em destaque, placar e amigos. */
export function modesPage() {
  const daily = dailyStatus();
  const specials = specialsAvailable();
  const dailyLine = daily === 'none' ? 'Você tem 1 tentativa hoje' : daily === 'won' ? 'Vencido hoje ✔' : 'Volte amanhã para outro';
  const dailyCta = daily === 'none' ? 'Jogar ›' : '🔒 Ver ›';
  const el = page(
    { tab: 'modes', key: 'modes', title: 'Modos', sub: 'Puzzle do dia, desafios da semana, jogar com amigos e criar cavernas.' },
    `<div class="mx-col">
       ${pendingChallenges
         .map(
           (c) => `<button class="slab duel lit" data-act="duel" data-id="${c.id}"><span class="duel-ic">⚔️</span><span><b>${esc(c.from.name)} te desafiou!</b><small>No Puzzle do dia de hoje. Consegue fazer menos gestos?</small></span><i class="go">›</i></button>`,
         )
         .join('')}
       <button class="chal c-daily" data-act="daily">
         <span class="chal-art"><img src="${UI(MODE_ART.daily)}" alt=""></span>
         <span class="chal-text"><small class="chal-tag">Todo dia</small><b>Puzzle do dia</b><small>${dailyLine}</small><em>Aposte ${GEM_INLINE}${DAILY_ENTRY} · ganhe ${GEM_INLINE}${DAILY_REWARD.toLocaleString('pt-BR')}</em></span>
         <span class="chal-cta">${dailyCta}</span>
         ${daily === 'none' ? '<span class="badge-dot">!</span>' : ''}
       </button>
       <button class="chal c-week" data-act="specials">
         <span class="chal-art"><img src="${UI(MODE_ART.specials)}" alt=""></span>
         <span class="chal-text"><small class="chal-tag">Toda semana</small><b>Desafios da semana</b><small>${specials ? `${specials} disponíve${specials > 1 ? 'is' : 'l'} hoje` : 'Todos jogados hoje'}</small><em>Cada um: 3 câmaras com regras especiais</em></span>
         <span class="chal-cta">${specials ? 'Jogar ›' : 'Ver ›'}</span>
         ${specials ? `<span class="badge-dot">${specials}</span>` : ''}
       </button>

       <button class="chal c-coop" data-act="together">
         <span class="chal-art"><img src="${UI(MODE_ART.together)}" alt=""></span>
         <span class="chal-text"><small class="chal-tag">Online, a dois</small><b>Jogar junto</b><small>${inRoom() ? `Você está na sala ${currentRoom()!.code}` : 'Modo Dupla: um não passa sem o outro'}</small><em>${coopDone()}/${COOP_LEVELS.length} fases · ★ ${coopStarsTotal()}</em></span>
         <span class="chal-cta">${inRoom() ? 'Sala ›' : 'Jogar ›'}</span>
       </button>

       <button class="chal c-creative" data-act="creative">
         <span class="chal-art"><img src="${UI(MODE_ART.creative)}" alt=""></span>
         <span class="chal-text"><small class="chal-tag">Crie e compartilhe</small><b>Modo Criativo</b><small>Monte uma caverna e desafie seus amigos</small><em>${save.creative.drafts.length} rascunho${save.creative.drafts.length === 1 ? '' : 's'} · todas as peças liberadas</em></span>
         <span class="chal-cta">Criar ›</span>
       </button>

     </div>`,
    {
      board: () => boardPage(),
      friends: () => friendsPage(() => modesPage()),
      duel: (b) => {
        const id = Number(b.dataset.id);
        pendingChallenges = pendingChallenges.filter((c) => c.id !== id);
        void markSeen([id]);
        if (dailyStatus() === 'none') dailyPage();
        else boardPage('friends');
      },
      daily: () => dailyPage(),
      specials: () => specialsPage(),
      together: () => togetherPage(),
      creative: () => creativePage(),
      locked: (b) => lockedToast(b.dataset.f as Feature),
    },
  );
  lockButtons(el, [
    ['daily', 'daily'],
    ['specials', 'specials'],
    ['together', 'together'],
    ['creative', 'creative'],
  ]);
}

/** Aba Recompensas: prêmio do dia, missões e conquistas. */
function rewardsPage() {
  const ready = checkinReady();
  const done = checkinDone();
  const idx = checkinIndex();
  const achReady = achPending();
  const missions = MISSIONS.map((m) => {
    const p = Math.min(m.goal, missionProgress(m.id));
    const claimed = save.missions.claimed.includes(m.id);
    const can = missionClaimable(m.id);
    return `<li class="ms ${claimed ? 'claimed' : can ? 'claimable' : ''}">
      <img src="${m.icon}" alt="">
      <div class="ms-text"><b>${m.text}</b><div class="bar ${p >= m.goal ? 'green' : ''}"><i style="width:${(p / m.goal) * 100}%"></i><span>${p}/${m.goal}</span></div></div>
      ${claimed ? '<span class="ms-ok" role="img" aria-label="Resgatada"><svg viewBox="0 0 16 16" fill="none" aria-hidden="true"><path d="m3.5 8 3 3 6-6" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg></span>' : can ? `<button class="btn gold small" data-act="claim" data-id="${m.id}">${GEM}+${m.reward}</button>` : `<span class="reward-chip">${GEM}+${m.reward}</span>`}
    </li>`;
  }).join('');
  const pips = CHECKIN.map((_, i) => `<i class="${i < done ? 'got' : i === idx && ready ? 'now' : ''} ${i === 6 ? 'big' : ''}"></i>`).join('');
  page(
    { tab: 'rewards', key: 'rewards', cls: 'rewards-crafted', title: 'Recompensas', sub: 'Prêmio de todo dia, missões e conquistas.' },
    `<div class="mx-col">
       <button class="slab daily ${ready ? 'lit' : ''}" data-act="checkin">
         <img class="daily-chest" src="${UI('rewards/daily-chest.svg')}" alt="">
         <span class="daily-text"><b>${ready ? `Pegue o prêmio do dia ${idx + 1}` : 'Recompensa diária'}</b>
           <small>${ready ? `${GEM}${CHECKIN[idx].gems} e ${CRYSTAL}${CHECKIN[idx].crystals}` : `Próximo prêmio em <span data-midnight>${fmtTime(msToMidnight())}</span>`}</small>
           <span class="pips" aria-label="${done} de 7 dias">${pips}</span></span>
         ${eventPending() ? `<span class="badge-dot">${eventPending()}</span>` : ''}
       </button>

       <section class="slab">
         <div class="slab-title"><h2>Missões de hoje</h2><span class="timer">Renova em <span data-midnight>${fmtTime(msToMidnight())}</span></span></div>
         <ul class="ms-list">${missions}</ul>
       </section>

       <button class="slab mode-card ${regionsClaimable() ? 'lit' : ''}" data-act="regions">
         <img src="${UI(regionMedal(hereLevel().region))}" alt="" style="object-fit:cover;border-radius:50%">
         <span><b>Medalhas das regiões</b><small>${regionsClaimable() ? `${regionsClaimable()} prêmio${regionsClaimable() > 1 ? 's' : ''} para pegar` : `${regionsFinished()}/${REGION_ORDER.length} concluídas · veja o que falta`}</small></span>
         ${regionsClaimable() ? `<span class="badge-dot">${regionsClaimable()}</span>` : ''}
       </button>

       <button class="slab mode-card ${achReady ? 'lit' : ''}" data-act="ach">
         <img src="${UI('ins-1.png')}" alt="" style="object-fit:contain">
         <span><b>Conquistas</b><small>${achReady ? `${achReady} prêmio${achReady > 1 ? 's' : ''} para pegar` : 'Metas de longo prazo com diamantes de prêmio.'}</small></span>
         ${achReady ? `<span class="badge-dot">${achReady}</span>` : ''}
       </button>
     </div>`,
    {
      checkin: () => dailyRewardsPage(),
      ach: () => collectionPage('ach', rewardsPage),
      regions: () => collectionPage('regions', rewardsPage),
      claim: (el) => {
        const from = centerOf(el);
        const got = claimMission(el.dataset.id as (typeof MISSIONS)[number]['id']);
        if (got) {
          rewardsPage();
          void gemBurst(got, from);
        }
      },
    },
  );
}

// ---------- Recompensa diária (check-in + Trilha dos Cristais) ----------

function dailyRewardsPage() {
  const ready = checkinReady();
  const idx = checkinIndex();
  const done = checkinDone();
  const pts = eventPoints();
  const last = EVENT_TRACK[EVENT_TRACK.length - 1].at;
  const next = EVENT_TRACK.find((r, i) => r.at > pts && !save.crystals.claimed.includes(i));
  const days = CHECKIN.map((d, i) => {
    const state = i < done ? 'done' : i === idx && ready ? 'today' : 'future';
    const big = i === CHECKIN.length - 1;
    return `<div class="ci-day ${state} ${big ? 'big' : ''}">
      <span class="ci-label">${state === 'today' ? 'Hoje' : `Dia ${i + 1}`}</span>
      <img src="${big ? UI('rewards/daily-chest.svg') : GEM_ART}" alt="">
      <b>${GEM}${d.gems}</b>
      <small>${CRYSTAL}${d.crystals}</small>
      ${state === 'done' ? '<span class="ci-check">✔</span>' : ''}
    </div>`;
  }).join('');
  page(
    {
      tab: current?.tab === 'home' ? 'home' : 'rewards',
      key: 'daily-rewards',
      back: current?.tab === 'home' ? () => home() : rewardsPage,
      title: 'Recompensa diária',
      sub: 'Entre todo dia para ganhar diamantes e Cristais do Abismo.',
    },
    `<div class="mx-col">
       <section class="slab polished-checkin">
         <div class="slab-title"><h2>${actionIcon('badge')} Sequência de 7 dias</h2><span class="timer">${done}/7</span></div>
         <div class="ci-grid">${days}</div>
         ${
           ready
             ? `<button class="btn gold big glow" data-act="claim" style="margin-top:14px;width:100%">Pegar prêmio do dia ${idx + 1}</button>`
             : `<div class="ci-wait">✔ Prêmio de hoje pego. Próximo em <b data-midnight>${fmtTime(msToMidnight())}</b></div>`
         }
         <p class="muted small center" style="margin:10px 0 0">Se perder um dia, a sequência volta para o dia 1.</p>
       </section>

       <section class="slab">
         <div class="points-row"><img src="${UI('event-hex.png')}" alt=""><div class="grow"><small>Cristais do Abismo${trackCycle() > 1 ? ` · trilha ${trackCycle()}` : ''}</small><b>${pts}</b></div>
           <span class="reward-chip">${next ? `Próximo prêmio: ${next.at}` : 'Pegue seus prêmios'}</span></div>
         <div class="bar crystal" style="margin-top:8px"><i style="width:${Math.min(100, (pts / last) * 100)}%"></i></div>
         <div class="track">${EVENT_TRACK.map((r, i) => {
           const claimed = save.crystals.claimed.includes(i);
           const can = eventClaimable(i);
           const portrait = r.icon.endsWith('.webp');
           return `<div class="milestone ${claimed ? 'done' : can ? 'ready' : pts < r.at ? 'locked' : ''}">
             <span class="ms-at">${CRYSTAL}${r.at}</span>
             <img class="${portrait ? 'portrait' : ''}" src="${r.icon}" alt="">
             <b>${r.label}</b>
             ${claimed ? '<span class="done-mark"><i>✔</i></span>' : can ? `<button class="btn green small glow" data-act="track" data-i="${i}">Pegar</button>` : '<span class="muted small">🔒</span>'}
           </div>`;
         }).join('')}</div>
         <p class="muted small center" style="margin:10px 0 0">Cristais só vêm da recompensa diária. Ao completar a trilha, ela recomeça.</p>
       </section>
     </div>`,
    {
      claim: () => {
        const got = claimCheckin();
        if (!got) return;
        rewardModal(
          {
            eyebrow: `Recompensa diária · dia ${got.day}`,
            title: got.day === 7 ? 'Baú da semana!' : 'Prêmio do dia!',
            img: UI(got.day === 7 ? 'treasure/chest-open.svg' : 'treasure/handful.svg'),
            gems: got.gems,
            crystals: got.crystals,
            note: got.day === 7 ? 'Sequência completa! Amanhã começa um novo ciclo.' : `Volte amanhã para o dia ${got.day + 1}.`,
          },
          () => dailyRewardsPage(),
        );
      },
      track: (el) => {
        const i = Number(el.dataset.i);
        const r = EVENT_TRACK[i];
        const res = claimEventReward(i);
        if (!res) return;
        rewardModal(
          {
            eyebrow: 'Trilha dos Cristais',
            title: res.text,
            img: r.icon,
            imgCls: r.icon.endsWith('.webp') ? 'portrait' : '',
            gems: res.gems,
            note: res.restarted ? 'Trilha completa! Uma nova trilha começou.' : undefined,
          },
          () => dailyRewardsPage(),
        );
      },
    },
  );
}

// ---------- Modo Infinito ----------

function infinitePage() {
  page(
    { tab: 'home', key: 'infinite', back: () => home(), title: 'Modo Infinito', sub: 'Todas as regiões e mecânicas misturadas. Até onde você consegue descer?' },
    `<div class="mx-col">
       <div class="slab inf-best">
         <img src="${UI(MODE_ART.infinite)}" alt="">
         <span><small>Seu recorde</small><b>${save.infiniteBest ? `Caverna ${save.infiniteBest}` : 'Nenhum ainda'}</b></span>
       </div>
       <ul class="facts">
         <li><span>🌀</span><p>Cada caverna sai de <b>uma das ${REGION_ORDER.length} regiões</b>, com as mecânicas de todas misturadas.</p></li>
         <li><span>⚡</span><p>Cada descida gasta <b>1 de energia</b> ao começar.</p></li>
         <li><span>❤</span><p><b>3 vidas</b> por descida. Recomeçar uma caverna custa 1 vida.</p></li>
         <li><span>🃏</span><p>Escolha uma <b>carta de poder</b> a cada 3 cavernas.</p></li>
         <li><span>💎</span><p>Diamantes e <b>relíquias</b> em toda caverna.</p></li>
       </ul>
       <button class="btn gold big inf-go" data-act="go">⛏ Descer · ${BOLT}1</button>
     </div>`,
    { go: () => withEnergy(() => nav.playExpedition()) },
  );
}

// ---------- Puzzle diário ----------

const DAY_MS = 86_400_000;
const hms = (ms: number) => {
  const t = Math.max(0, Math.ceil(ms / 1000));
  const p = (n: number) => String(n).padStart(2, '0');
  return `${p(Math.floor(t / 3600))}:${p(Math.floor((t / 60) % 60))}:${p(t % 60)}`;
};

/** Puzzle do dia já jogado: cofre trancado com contagem até o próximo. */
function dailyLockedPage() {
  const status = dailyStatus();
  const won = status === 'won';
  const level = dailyLevel(dayKey());
  const log = save.dailyLog?.day === dayKey() ? save.dailyLog : null;
  const tomorrow = dailyLevel(dayKey(new Date(Date.now() + DAY_MS)));
  const preview = boardPreview(level.rows, level.region, 14);
  const el = page(
    { tab: 'modes', key: 'daily', back: modesPage, title: 'Puzzle do dia', sub: 'Uma caverna nova, igual para todos, a cada dia.' },
    `<div class="mx-col">
       <section class="vault ${won ? 'won' : 'lost'}">
         <div class="vault-ring" data-ring style="--p:${(1 - msToMidnight() / DAY_MS) * 100}">
           <div class="vault-core">
             <span class="vault-lock">🔒</span>
             <small>Próximo puzzle em</small>
             <b data-clock>${hms(msToMidnight())}</b>
           </div>
         </div>
         <div class="vault-tomorrow" style="--ac:${REGIONS[tomorrow.region].accent}">Amanhã: <b>${REGIONS[tomorrow.region].name}</b></div>
       </section>
       <section class="slab today-res ${won ? 'won' : 'lost'}">
         <img class="today-pv" src="${preview}" alt="Caverna de hoje">
         <div>
           <small>Hoje · ${REGIONS[level.region].name}</small>
           <b>${won ? '✔ Você venceu!' : '✖ Não foi dessa vez'}</b>
           <p>${log ? (won ? `${log.gestures} gestos · ${fmtClock(log.timeMs)}` : `${log.gestures} gestos usados`) : won ? 'Resultado registrado' : 'A tentativa de hoje acabou'}</p>
           <p class="muted small" data-rank></p>
         </div>
       </section>
       <button class="btn gold big" data-act="share" style="width:100%">📤 Compartilhar resultado</button>
       <button class="big3d b-sky" data-act="board"><span class="b3-ic">${artIcon('nav-trophy.png')}</span><span><b>Placar de hoje</b><small>${won ? 'Veja sua posição e desafie amigos' : 'Veja quem conseguiu e com quantos gestos'}</small></span><i class="go">›</i></button>
       <p class="muted center small" style="margin:4px 0 0">1 tentativa por dia · aposta 💎${DAILY_ENTRY} · prêmio 💎${DAILY_REWARD.toLocaleString('pt-BR')}</p>
     </div>`,
    { board: () => boardPage(), share: () => void shareText(dailyShareText()) },
  );
  // Posição no placar geral (só vitórias entram).
  const rankEl = el.querySelector<HTMLElement>('[data-rank]');
  if (won && rankEl && onlineEnabled()) {
    void leaderboard(dayKey(), 1).then((r) => {
      if (rankEl.isConnected && r?.rank) rankEl.textContent = `${r.rank}º lugar no placar de hoje`;
    });
  }
  // Relógio e anel andando a cada segundo, enquanto a tela estiver aberta.
  const clock = el.querySelector<HTMLElement>('[data-clock]');
  const ring = el.querySelector<HTMLElement>('[data-ring]');
  const t = window.setInterval(() => {
    if (!el.isConnected) return clearInterval(t);
    const ms = msToMidnight();
    if (clock) clock.textContent = hms(ms);
    ring?.style.setProperty('--p', String((1 - ms / DAY_MS) * 100));
    if (ms < 1000) {
      clearInterval(t);
      setTimeout(() => dailyPage(), 1500);
    }
  }, 1000);
}

function dailyPage() {
  const status = dailyStatus();
  if (status === 'won' || status === 'lost') return dailyLockedPage();
  const level = dailyLevel(dayKey());
  const limit = dailyLimit(level.par ?? 30);
  const preview = boardPreview(level.rows, level.region, 22);
  page(
    { tab: 'modes', key: 'daily', back: modesPage, title: 'Puzzle do dia', sub: `Uma caverna difícil, igual para todos. Hoje: ${REGIONS[level.region].name}.` },
    `<div class="mx-col">
       <section class="slab">
         <div class="daily-board">
           <div class="pv"><img class="preview-img ${status === 'none' ? 'hidden-board' : ''}" src="${preview}" alt="Prévia da caverna">${status === 'none' ? '<span>A caverna aparece<br>quando você começar</span>' : ''}</div>
           <div>
             <div class="rule-chip"><img src="${GEM_ART}" alt=""><div><small>Entrada</small><b>${DAILY_ENTRY} diamantes</b></div></div>
             <div class="rule-chip"><img src="${UI('chest.png')}" alt=""><div><small>Prêmio</small><b>${DAILY_REWARD.toLocaleString('pt-BR')} diamantes</b></div></div>
             <div class="rule-chip"><span class="ic">⇄</span><div><small>Limite</small><b>${limit} gestos</b></div></div>
           </div>
         </div>
         <ul class="rules-list">
           <li>1 tentativa por dia.</li>
           <li>Todo gesto conta, até os bloqueados.</li>
           <li>Sem desfazer e sem cartas.</li>
         </ul>
       </section>
       ${status === 'none' ? `<button class="btn gold big" data-act="start">Começar · ${GEM} ${DAILY_ENTRY}</button>` : ''}
       <button class="big3d b-sky" data-act="board"><span class="b3-ic">${artIcon('nav-trophy.png')}</span><span><b>Placar de hoje</b><small>Quem resolveu com menos gestos? Desafie seus amigos.</small></span><i class="go">›</i></button>
     </div>`,
    {
      board: () => boardPage(),
      start: () => {
        if (save.diamonds < DAILY_ENTRY) return notEnoughGems();
        openModal(
          `<h2>Começar o puzzle?</h2><p>Aposta de <b>${DAILY_ENTRY} 💎</b> para ganhar <b>${DAILY_REWARD.toLocaleString('pt-BR')} 💎</b>. Você só tem <b>1 tentativa</b> hoje.</p>${walletHtml(DAILY_ENTRY)}
           <div class="row"><button class="btn stone" data-act="no">Agora não</button><button class="btn gold" data-act="yes">Começar</button></div>`,
          {
            no: () => closeModal(),
            yes: () => {
              closeModal();
              nav.playDaily();
            },
          },
        );
      },
    },
  );
}

// ---------- Desafios da semana ----------

function bars(n: number) {
  return `<span class="bars">${[4, 7, 10, 12].map((h, i) => `<i class="${i < n ? 'on' : ''}" style="height:${h}px"></i>`).join('')}</span>`;
}

function specialsPage() {
  const week = weekInfo();
  page(
    { tab: 'modes', key: 'specials', back: modesPage, title: 'Desafios da semana', sub: `Cada desafio tem 3 câmaras seguidas com regras especiais. Novos desafios em ${fmtTime(week.endsIn)}.` },
    `<div class="mx-col">
       ${SPECIALS.map((sp) => {
         const open = save.unlocked.includes(sp.region);
         const st = specialStatus(sp.id);
         const action = !open
           ? `<span class="sp-status muted">Libere ${REGIONS[sp.region].name}</span>`
           : st === 'won'
             ? '<span class="sp-status won">✔ Vencido hoje</span>'
             : st === 'lost'
               ? '<span class="sp-status lost">✖ Tentativa usada</span>'
               : `<button class="btn gold small" data-act="sp" data-id="${sp.id}">Entrar · ${GEM} ${sp.entry}</button>`;
         return `<article class="slab special ${open ? '' : 'sealed'}">
           <div class="sp-art"><img src="${UI(sp.art)}" alt=""></div>
           <div class="sp-body">
             <h3>${sp.name}</h3>
             <div class="sp-chips">
               <span class="sp-chip">${bars(sp.bars)} ${sp.difficulty}</span>
               <span class="sp-chip rule">⚠ ${sp.rule}</span>
             </div>
             <div class="sp-foot"><span class="reward-chip">Prêmio ${GEM}${sp.reward}</span>${action}</div>
           </div>
         </article>`;
       }).join('')}
       <p class="muted small center" style="margin:0">Cada desafio pode ser jogado 1 vez por dia.</p>
     </div>`,
    {
      sp: (el) => {
        const sp = SPECIALS.find((x) => x.id === el.dataset.id)!;
        if (save.diamonds < sp.entry) return notEnoughGems();
        const chambers = specialChambers(sp);
        openModal(
          `<small class="eyebrow">Desafio da semana</small><h2>${sp.name}</h2>
           <p>${sp.desc}</p>
           <ul class="rules-list" style="margin:12px 0">
             <li>3 câmaras seguidas.</li>
             <li>${sp.undo ? 'Desfazer liberado, inclusive depois de morrer.' : 'Sem desfazer: morrer encerra o desafio.'}</li>
             <li>${sp.limit ? `Limite de movimentos por câmara (${specialLimit(chambers[0].par ?? 20)} na primeira).` : 'Sem limite de movimentos.'}</li>
             <li>Vitória: <b>${sp.reward} 💎</b> e XP.</li>
           </ul>
           ${walletHtml(sp.entry)}<div class="row"><button class="btn stone" data-act="no">Agora não</button><button class="btn gold" data-act="yes">Entrar · ${GEM} ${sp.entry}</button></div>`,
          {
            no: () => closeModal(),
            yes: () => {
              closeModal();
              nav.playSpecial(sp.id);
            },
          },
        );
      },
    },
  );
}

// =====================================================================
// Loja e energia
// =====================================================================

const PACKS: [number, string, string, string][] = [
  [60, 'R$ 4,90', 'handful', ''],
  [150, 'R$ 9,90', 'pouch', ''],
  [350, 'R$ 19,90', 'crate', 'Mais vendido'],
  [800, 'R$ 39,90', 'chest-open', 'Melhor valor'],
];

export function shopPage(back: () => void = () => home()) {
  page(
    { tab: 'shop', key: 'shop', back, title: 'Loja', sub: 'Diamantes liberam regiões, roupas e recargas de energia.' },
    `<div class="mx-col polished-shop">
       <p class="dev-note shop-test-note">${actionIcon('badge')} <span><b>Loja de teste</b><br>Os pacotes são gratuitos. Nenhuma cobrança é feita.</span></p>
       <div class="packs">${PACKS.map(
         ([n, price, art, flag]) => `<div class="pack ${flag ? 'flagged' : ''}">${flag ? `<span class="flag">${flag}</span>` : ''}
           <img class="pack-art" src="${UI(`treasure/${art}.svg`)}" alt=""><b>${n} ${GEM_INLINE}</b><button class="btn gold small" data-act="buy" data-n="${n}">${price}</button></div>`,
       ).join('')}</div>
       <button class="slab energy-row" data-act="energy">
         <img src="${UI('ico-bolt.png')}" alt="">
         <span><b>Energia ${save.energy}/${MAX_ENERGY}</b><small>Recarregue quando acabar</small></span>
         <i class="go">›</i>
       </button>
     </div>`,
    {
      buy: (el) => {
        const n = Number(el.dataset.n);
        const from = centerOf(el.closest('.pack')?.querySelector('img'));
        save.diamonds += n;
        persist();
        void gemBurst(n, from);
      },
      energy: () => energyPage(),
    },
  );
}

export function energyPage(next?: () => void) {
  regenEnergy();
  const full = save.energy >= MAX_ENERGY;
  const empty = save.energy <= 0;
  const price = refillPrice();
  page(
    { tab: current?.tab ?? 'shop', key: 'energy', back: backToTab, title: 'Energia' },
    `<div class="mx-col">
       <section class="slab center">
         <div class="energy-orb ${empty ? 'empty' : ''}"><img src="${UI('ico-bolt.png')}" alt=""></div>
         <div class="big-num">${save.energy}<span> / ${MAX_ENERGY}</span></div>
         <div class="cells">${Array.from({ length: MAX_ENERGY }, (_, i) => `<i class="${i < save.energy ? 'on' : ''}"></i>`).join('')}</div>
         <p>${full ? 'Energia cheia. Pronto para descer!' : `+1 em <b data-refill>${fmtTime(energyRefillIn())}</b> · cheia em ${fmtTime(energyFullIn())}`}</p>
         ${full ? '' : walletHtml(price)}
         <button class="btn gold" data-act="refill" style="width:100%;margin-top:8px" ${full ? 'disabled' : ''}>Recarregar · ${GEM} ${price}</button>
         <p class="muted small">Entrar numa fase nova ou começar uma descida do Infinito gasta 1. Morrer, recomeçar e repetir fases concluídas não gastam. A energia volta sozinha: +1 a cada 15 minutos. O preço da recarga dobra a cada compra no mesmo dia.</p>
         ${next && !empty ? '<button class="btn green" data-act="go" style="width:100%;margin-top:6px">Continuar</button>' : ''}
       </section>
     </div>`,
    {
      refill: () => {
        if (save.diamonds < price) return notEnoughGems();
        if (buyRefill()) {
          sfx('rare');
          haptic('success');
          if (next) next();
          else energyPage();
        }
      },
      go: () => next?.(),
    },
  );
}

// =====================================================================
// Oficina
// =====================================================================

const ANIM_LABELS: [PuppetMode, string][] = [
  ['idle', 'Parado'],
  ['walk', 'Andando'],
  ['dig', 'Cavando'],
];

/** Item ganho por conquista: mostra a meta e o progresso, ou o botão de pegar. */
function earnBlock(key: string) {
  const g = COSMETIC_GOALS[key];
  if (!g) return '';
  const p = Math.min(g.goal, g.progress());
  if (p >= g.goal) return '<button class="btn green glow" data-act="earn">🎁 Pegar recompensa</button>';
  return `<div class="earn-goal"><b>🏅 ${g.text}</b><div class="bar"><i style="width:${(p / g.goal) * 100}%"></i><span>${p}/${g.goal}</span></div><small>Não se compra: é prêmio de conquista.</small></div>`;
}

/** Itens de conquista prontos para pegar (selo na Oficina). */
const readySkins = () => SKINS.filter((x) => x.earn && !save.skins.includes(x.id) && goalReached(x.earn));
const readyPicks = () => PICKS.filter((x) => x.earn && !save.picks.includes(x.id) && goalReached(x.earn));
const earnedReady = () => readySkins().length + readyPicks().length;

function forgePage(tab?: 'skins' | 'picks', selected?: string, anim: PuppetMode = 'idle', cheer = false) {
  // Abrindo pela aba: vai direto ao prêmio de conquista pronto (o selo da aba aponta para ele).
  if (!tab) {
    const rs = readySkins();
    const rp = readyPicks();
    tab = !rs.length && rp.length ? 'picks' : 'skins';
    selected ??= (tab === 'picks' ? rp[0] : rs[0])?.id;
  }
  const isSkin = tab === 'skins';
  const items = isSkin ? SKINS : PICKS;
  const owned = isSkin ? save.skins : save.picks;
  const equipped = isSkin ? save.skin : save.pick;
  const sel = items.find((i) => i.id === (selected ?? equipped)) ?? items[0];
  const has = owned.includes(sel.id);
  const skinId = isSkin ? sel.id : save.skin;
  const pickId = isSkin ? save.pick : sel.id;
  const rc = RARITY[sel.rarity].color;
  const el = page(
    { tab: 'forge', key: 'forge', title: 'Visual', sub: 'Roupas e picaretas aparecem no explorador dentro das cavernas.' },
    `<div class="mx-col">
       <section class="forge-stage polished-forge" style="--rc:${rc}">
         <button class="stage" data-act="poke" aria-label="Fazer o explorador cavar">
           <span class="stage-glow"></span><span class="pedestal"></span>
           <canvas data-puppet data-size="220" data-mode="${anim}" data-skin="${skinId}" data-pick="${pickId}"></canvas>
         </button>
         <div class="seg small" role="tablist">${ANIM_LABELS.map(([m, label]) => `<button class="${m === anim ? 'on' : ''}" data-act="anim" data-m="${m}">${label}</button>`).join('')}</div>
         <div class="forge-info">
           <span class="ribbon" style="--rc:${rc}">${RARITY[sel.rarity].name}</span>
           <h2>${sel.name}</h2>
           <p>${isSkin ? (sel as (typeof SKINS)[number]).desc : 'Muda a picareta do explorador nas cavernas.'}</p>
           ${
             equipped === sel.id
               ? '<button class="btn stone" disabled>✔ Equipado</button>'
               : has
                 ? '<button class="btn gold" data-act="equip">Equipar</button>'
                 : sel.earn
                   ? earnBlock(sel.earn)
                   : `<button class="btn gold" data-act="buy">Comprar · ${GEM} ${sel.price}</button>`
           }
         </div>
       </section>
       <div class="seg" role="tablist"><button class="${isSkin ? 'on' : ''}" data-act="ftab" data-t="skins">${actionIcon('armor')} Roupas${readySkins().length ? ` <span class="badge-dot inline">${readySkins().length}</span>` : ''}</button><button class="${isSkin ? '' : 'on'}" data-act="ftab" data-t="picks">${actionIcon('pickaxe')} Picaretas${readyPicks().length ? ` <span class="badge-dot inline">${readyPicks().length}</span>` : ''}</button></div>
       <div class="item-grid">${items
         .map(
           (it) => `<button class="item ${it.id === sel.id ? 'sel' : ''} ${owned.includes(it.id) ? '' : 'not-owned'}" data-act="sel" data-id="${it.id}" style="--rc:${RARITY[it.rarity].color}">
             <span class="art"><img src="${isSkin ? minerPreview(it.id, save.pick, 192) : pickIcon(it.id, 160)}" alt=""></span>
             ${equipped === it.id ? '<span class="check">✔</span>' : owned.includes(it.id) ? '' : it.earn ? `<span class="price earn ${goalReached(it.earn) ? 'ready' : ''}">${goalReached(it.earn) ? '🎁' : '🏅'}</span>` : `<span class="price">${GEM}${it.price}</span>`}
             <b>${it.name}</b><span class="ribbon">${equipped === it.id ? 'Equipado' : RARITY[it.rarity].name}</span></button>`,
         )
         .join('')}</div>
     </div>`,
    {
      ftab: (b) => forgePage(b.dataset.t as 'skins' | 'picks', undefined, anim),
      sel: (b) => forgePage(tab, b.dataset.id, anim),
      anim: (b) => {
        anim = b.dataset.m as PuppetMode;
        hero.mode = anim;
        for (const x of $$('[data-act="anim"]', el)) {
          x.classList.toggle('on', x === b);
          x.setAttribute('aria-pressed', String(x === b));
        }
      },
      poke: (b) => {
        hero.dig();
        b.classList.remove('hit');
        void b.offsetWidth;
        b.classList.add('hit');
        sfx('dig');
        haptic('light');
      },
      equip: () => {
        if (isSkin) save.skin = sel.id;
        else save.pick = sel.id;
        persist();
        sfx('key');
        haptic('medium');
        forgePage(tab, sel.id, anim, true);
      },
      earn: () => {
        if (!sel.earn || !goalReached(sel.earn) || owned.includes(sel.id)) return;
        owned.push(sel.id);
        if (isSkin) save.skin = sel.id;
        else save.pick = sel.id;
        persist();
        sfx('win');
        haptic('success');
        forgePage(tab, sel.id, anim, true);
        toast(`${sel.name}: prêmio pego!`);
      },
      buy: () => {
        if (save.diamonds < sel.price) return notEnoughGems();
        save.diamonds -= sel.price;
        owned.push(sel.id);
        if (isSkin) save.skin = sel.id;
        else save.pick = sel.id;
        persist();
        sfx('win');
        haptic('success');
        forgePage(tab, sel.id, anim, true);
        toast(`${sel.name} equipado!`);
      },
    },
  );
  const [hero] = puppets(el);
  // Comemora depois de equipar.
  if (cheer) hero.cheer();
}

// =====================================================================
// Perfil: explorador, conquistas e coleção
// =====================================================================

type ProfileTab = 'ach' | 'regions' | 'relics' | 'cards' | 'guide';

const RELIC_RARITY: Record<string, Rarity> = { common: 'common', rare: 'rare', epic: 'epic' };

/** Conquistas sem as medalhas das regiões (essas ficam só em "Medalhas das regiões", para não contar duas vezes). */
const ACH_LIST = ACHIEVEMENTS.filter((a) => !a.id.startsWith('region-'));
const achPending = () => ACH_LIST.filter((a) => achievementClaimable(a)).length;

function achRow(a: Achievement) {
  const p = Math.min(a.goal, a.progress());
  const claimed = save.achievements.includes(a.id);
  const can = achievementClaimable(a);
  return `<div class="ach ${achievementDone(a) ? '' : 'locked'} ${can ? 'ready' : ''}">
    <img src="${a.badge}" alt="">
    <div class="ach-text"><b>${a.title}</b><small>${a.desc}</small>${claimed ? '' : `<div class="bar ${p >= a.goal ? 'green' : ''}"><i style="width:${(p / a.goal) * 100}%"></i><span>${p}/${a.goal}</span></div>`}</div>
    <div class="ach-side">${claimed ? '<span class="done-mark"><i>✔</i></span>' : can ? `<button class="btn gold small glow" data-act="claim" data-id="${a.id}">${GEM}+${a.reward}</button>` : `<span class="reward-chip">${GEM}${a.reward}</span>`}</div>
  </div>`;
}

/** Conquistas em 3 grupos: para resgatar, em andamento e já resgatadas (recolhidas). */
function achievementsBody() {
  const ready = ACH_LIST.filter((a) => achievementClaimable(a));
  const going = ACH_LIST.filter((a) => !save.achievements.includes(a.id) && !achievementClaimable(a)).sort(
    (a, b) => b.progress() / b.goal - a.progress() / a.goal,
  );
  const done = ACH_LIST.filter((a) => save.achievements.includes(a.id));
  const total = ready.reduce((n, a) => n + a.reward, 0);
  return `<div class="points-row slab"><img src="${UI('ins-1.png')}" alt=""><div class="grow"><small>Pontos de conquista</small><b>${achievementPoints().toLocaleString('pt-BR')}</b>${ready.length ? `<small class="gold">+ ${ready.length} prêmio${ready.length > 1 ? 's' : ''} pronto${ready.length > 1 ? 's' : ''} para pegar</small>` : ''}</div><span class="ach-count">${done.length}/${ACH_LIST.length}</span></div>
    ${
      ready.length
        ? `<section class="ach-sec"><div class="ach-sec-head"><h2>Para pegar <small>${ready.length}</small></h2>${ready.length > 1 ? `<button class="btn gold small glow" data-act="claim-all">Pegar tudo · ${GEM}${total}</button>` : ''}</div>
           <div class="ach-list">${ready.map(achRow).join('')}</div></section>`
        : ''
    }
    <section class="ach-sec"><div class="ach-sec-head"><h2>Em andamento <small>${going.length}</small></h2></div>
      <div class="ach-list">${going.map(achRow).join('') || '<p class="muted center">Você completou todas!</p>'}</div></section>
    ${
      done.length
        ? `<details class="ach-sec ach-done"><summary><h2>Já pegas <small>${done.length}</small></h2><span class="chev">›</span></summary>
           <div class="ach-list">${done.map(achRow).join('')}</div></details>`
        : ''
    }`;
}

/** Situação de cada região para a coleção de medalhas. */
function regionStatus(r: RegionId) {
  const list = CAMPAIGN[r];
  const done = completedIn(r);
  const ach = ACHIEVEMENTS.find((a) => a.id === `region-${r}`);
  return {
    open: save.unlocked.includes(r),
    done,
    total: list.length,
    finished: done >= list.length,
    stars: starsIn(r),
    ach,
    claimed: !!ach && save.achievements.includes(ach.id),
    claimable: !!ach && achievementClaimable(ach),
    mastered: regionMastered(r),
    crown: save.mastery.includes(r),
    crownReady: masteryClaimable(r),
  };
}
const regionsFinished = () => REGION_ORDER.filter((r) => regionStatus(r).finished).length;
const regionsClaimable = () => REGION_ORDER.filter((r) => regionStatus(r).claimable || regionStatus(r).crownReady).length;

/**
 * Medalhas das regiões: as concluídas em cor (com o prêmio para pegar ou já pego) e as que
 * faltam em cinza, mostrando quantas fases faltam ou o que libera a região.
 */
function regionsBody() {
  const fin = regionsFinished();
  const card = (r: RegionId) => {
    const def = REGIONS[r];
    const st = regionStatus(r);
    const prev = previousRegion(r);
    const left = st.total - st.done;
    const status = st.finished
      ? '<span class="rg-tag ok">✔ Concluída</span>'
      : st.open
        ? `<span class="rg-tag going">Faltam ${left} fase${left === 1 ? '' : 's'}</span>`
        : '<span class="rg-tag sealed">🔒 Lacrada</span>';
    const action = st.claimable
      ? `<button class="btn gold small glow" data-act="claim" data-id="${st.ach!.id}">Pegar o prêmio · 💎 +${st.ach!.reward}</button>`
      : st.claimed
        ? `<span class="rg-got">Prêmio pego ✔</span>`
        : st.open
          ? `<button class="btn stone small" data-act="goto" data-r="${r}">Ir para a fase ${st.done + 1}</button>`
          : `<small class="muted">${prev ? `Libera com ${def.unlockAfter} fases em ${REGIONS[prev].name}` : ''}</small>`;
    return `<div class="rg ${st.finished ? 'fin' : st.open ? 'going' : 'sealed'}" style="--ac:${def.accent}">
      <div class="rg-medal"><img src="${UI(regionMedal(r))}" alt="">${st.crown ? `<i class="rg-crown">${artIcon('icon-crown.webp')}</i>` : st.finished ? '<i class="rg-check">✔</i>' : st.open ? '' : '<i class="lock"></i>'}</div>
      <div class="rg-text">
        <b>${def.name}</b>${status}
        <div class="bar ${st.finished ? 'green' : ''}"><i style="width:${(st.done / st.total) * 100}%"></i><span>${st.done}/${st.total} fases · ★ ${st.stars}/${st.total * 3}</span></div>
        ${st.claimed || st.claimable ? '' : `<small class="muted">Prêmio ao concluir: 💎 ${st.ach?.reward ?? 0}</small>`}
        ${
          st.open
            ? `<div class="rg-mastery ${st.crown ? 'got' : ''}"><span>${artIcon('icon-crown.webp')} Maestria</span><small>${st.crown ? 'Coroa conquistada' : `3 estrelas em todas · ★ ${st.stars}/${st.total * 3} · 💎 ${MASTERY_GEMS}`}</small>${
                st.crownReady ? `<button class="btn gold small glow" data-act="crown" data-r="${r}">Pegar a coroa · 💎 +${MASTERY_GEMS}</button>` : ''
              }</div>`
            : ''
        }
      </div>
      <div class="rg-side">${action}</div>
    </div>`;
  };
  const finished = REGION_ORDER.filter((r) => regionStatus(r).finished);
  const missing = REGION_ORDER.filter((r) => !regionStatus(r).finished);
  return `<div class="points-row slab"><img src="${UI(regionMedal(hereLevel().region))}" alt="" style="border-radius:50%"><div class="grow"><small>Regiões concluídas</small><b>${fin}/${REGION_ORDER.length}</b></div></div>
    ${missing.length ? `<section class="ach-sec"><div class="ach-sec-head"><h2>Falta concluir <small>${missing.length}</small></h2></div><div class="rg-list">${missing.map(card).join('')}</div></section>` : '<p class="center gold">Você concluiu todas as regiões do Abismo!</p>'}
    ${finished.length ? `<section class="ach-sec"><div class="ach-sec-head"><h2>Concluídas <small>${finished.length}</small></h2></div><div class="rg-list">${finished.map(card).join('')}</div></section>` : ''}`;
}

function relicsBody() {
  return `<p class="muted center" style="margin:0">Ganhe ${RELIC_SET_GEMS} diamantes ao completar uma região e ${RELIC_DUP_GEMS} por relíquia repetida.</p>
    <div class="points-row slab"><img src="${UI('badge-crystal.png')}" alt=""><div class="grow"><small>Relíquias encontradas</small><b>${relicsFound()}/${RELICS.length}</b></div></div>
    ${REGION_ORDER.map((r) => {
      const list = RELICS.filter((x) => x.region === r);
      const got = list.filter((x) => save.relics[x.id]).length;
      return `<section class="slab">
        <div class="region-head"><img src="${UI(regionMedal(r))}" alt=""><b>${REGIONS[r].name}</b><span>${got}/3</span></div>
        <div class="relic-row">${list
          .map((x) => {
            const n = save.relics[x.id] ?? 0;
            const rc = RARITY[RELIC_RARITY[x.rarity]].color;
            return `<div class="relic ${n ? '' : 'missing'}" style="--rc:${rc}"><img src="${relicArt(x)}" alt="" width="64" height="64" loading="lazy" decoding="async"><b>${n ? x.name : '???'}</b><small>${RARITY[RELIC_RARITY[x.rarity]].name}${n > 1 ? ` · ×${n}` : ''}</small></div>`;
          })
          .join('')}</div>
      </section>`;
    }).join('')}`;
}

function cardsBody() {
  const order: Rarity[] = ['common', 'rare', 'epic', 'legendary'];
  return (
    `<p class="center muted" style="margin:0">Cartas de poder do Modo Infinito: <b class="gold">${save.cardsFound.length}/${CARDS.length}</b></p>` +
    order
      .map(
        (r) => `<section class="slab"><h3 class="rarity-title" style="color:${RARITY[r].color}">${RARITY[r].name}</h3>
        <div class="codex-grid">${CARDS.filter((c) => c.rarity === r)
          .map((c) => {
            const known = save.cardsFound.includes(c.id);
            return `<div class="card static ${c.rarity} ${known ? '' : 'unknown'}" style="--rc:${RARITY[c.rarity].color}"><span class="card-inner"><span class="card-front">
              <span class="card-rarity">${RARITY[c.rarity].name}</span><span class="card-icon">${known ? cardIcon(c.id) : '?'}</span>
              <b class="card-name">${known ? esc(c.name) : '???'}</b><span class="card-desc">${known ? esc(c.desc) : 'Encontre no Modo Infinito.'}</span>
            </span></span></div>`;
          })
          .join('')}</div></section>`,
      )
      .join('')
  );
}

function guideBody() {
  const seen = Object.entries(MECHANICS).filter(([k]) => save.seenMechanics.includes(k));
  return `<section class="slab">${seen.map(([, m]) => `<div class="mech"><span class="mech-icon">${mechanicIcon(m)}</span><div><b>${m.name}</b><p>${m.desc}</p></div></div>`).join('') || '<p class="center muted">Cada mecânica nova que você encontrar nas Fases fica anotada aqui.</p>'}</section>`;
}

/** Aba Perfil: só o seu perfil (explorador, números, amigos) e atalhos para a coleção. */
function profilePage(back: () => void = () => home()) {
  const x = levelInfo();
  const total = REGION_ORDER.reduce((a, r) => a + starsIn(r), 0);
  const pending = achPending();
  const seen = Object.keys(MECHANICS).filter((k) => save.seenMechanics.includes(k)).length;
  const tile = (t: ProfileTab, art: string, name: string, info: string, badge = 0) =>
    `<button class="pf-tile ${badge ? 'lit' : ''}" data-act="open" data-t="${t}">${artIcon(art)}<b>${name}</b><small>${info}</small>${badge ? `<span class="badge-dot">${badge}</span>` : ''}</button>`;
  const el = page(
    { tab: 'profile', key: 'profile', cls: 'pf', title: 'Perfil', back },
    `<section class="pf-hero">
       <canvas data-puppet data-size="132" data-frame="-2,-2,68"></canvas>
       <div class="pf-id">
         <button class="pf-name" data-act="rename">${esc(save.name || 'Explorador')} <span aria-label="Mudar nome">✎</span></button>
         <button class="pf-title" data-act="titles"><span>${artIcon('icon-title.webp')} ${titleOf(total).name}</span>${titleOf(total).next ? `<small>próximo: ${titleOf(total).next!.name} · faltam ${titleOf(total).next!.need} ★</small>` : ''}</button>
         <p>Nível ${x.lv} · ${x.rest}/${x.need} XP</p>
         <div class="bar"><i style="width:${(x.rest / x.need) * 100}%"></i></div>
         <small class="muted">${esc(skinById(save.skin).name)} · ${esc(pickById(save.pick).name)}</small>
       </div>
     </section>
     ${statsGrid({ ...myStats(), stars: total })}
     <div class="mx-col">
       ${accountSlot()}
       ${onlineEnabled() ? '<button class="big3d b-sky" data-act="friends"><span class="b3-ic"><img src="assets/ui/ico-friends-abismo.svg" alt=""></span><span><b>Amigos</b><small>Ranking do Infinito e perfil dos amigos</small></span><i class="go">›</i></button>' : ''}
       <h2 class="mx-sec">Coleção</h2>
       <div class="pf-tiles">
          ${tile('ach', 'nav-trophy.png', 'Conquistas', pending ? `${pending} para resgatar` : `${save.achievements.filter((id) => ACH_LIST.some((a) => a.id === id)).length}/${ACH_LIST.length}`, pending)}
          ${tile('regions', 'badge-mountain.png', 'Medalhas', regionsClaimable() ? `${regionsClaimable()} para pegar` : `${regionsFinished()}/${REGION_ORDER.length} concluídas`, regionsClaimable())}
          ${tile('relics', 'nav-relics.png', 'Relíquias', `${relicsFound()}/${RELICS.length}`)}
          ${tile('cards', 'cards/collection.webp', 'Cartas', `${save.cardsFound.length}/${CARDS.length}`)}
          ${tile('guide', 'nav-book.png', 'Guia', `${seen} mecânica${seen === 1 ? '' : 's'}`)}
       </div>
     </div>`,
    {
      open: (b) => collectionPage(b.dataset.t as ProfileTab, () => profilePage(back)),
      rename: () => renameModal(),
      titles: () => titlesModal(),
      friends: () => friendsPage(() => profilePage(back)),
    },
  );
  void fillAccount(el);
  const [me] = puppets(el);
  el.querySelector('.pf-hero canvas')?.addEventListener('click', () => {
    me?.cheer();
    sfx('key');
    haptic('light');
  });
}

/** Lista dos títulos: quais já tem e quanto falta para o próximo. */
function titlesModal() {
  const total = totalStars();
  const mine = titleOf(total).name;
  openModal(
    `<small class="eyebrow">Títulos</small><h2>${artIcon('icon-title.webp')} ${mine}</h2>
     <p class="muted small">Ganhe estrelas nas Fases para subir de título. Ele aparece no seu perfil e no ranking.</p>
     <ul class="title-list">${TITLES.map(([need, name]) => `<li class="${total >= need ? 'got' : ''} ${name === mine ? 'cur' : ''}"><span>${total >= need ? '✔' : '🔒'} ${name}</span><small>★ ${need}</small></li>`).join('')}</ul>
     <button class="btn gold" data-act="ok" style="width:100%">Fechar</button>`,
    { ok: () => closeModal() },
  );
}

const COLLECTION_TITLE: Record<ProfileTab, [string, string]> = {
  ach: ['Conquistas', 'Pegue os prêmios das metas que você já cumpriu.'],
  regions: ['Medalhas das regiões', 'Conclua todas as fases de uma região para ganhar a medalha e o prêmio.'],
  relics: ['Relíquias', 'Encontradas nas cavernas do Modo Infinito.'],
  cards: ['Cartas de poder', 'Escolhidas a cada 3 cavernas do Modo Infinito.'],
  guide: ['Guia', 'As mecânicas que você já encontrou.'],
};

/** Uma parte da coleção em tela própria (com voltar para o Perfil). */
function collectionPage(tab: ProfileTab, back: () => void = () => profilePage()) {
  const [title, sub] = COLLECTION_TITLE[tab];
  const body = tab === 'ach' ? achievementsBody() : tab === 'regions' ? regionsBody() : tab === 'relics' ? relicsBody() : tab === 'cards' ? cardsBody() : guideBody();
  page(
    { tab: current?.tab === 'rewards' ? 'rewards' : 'profile', key: `col-${tab}`, back, title, sub },
    `<div class="mx-col">${body}</div>`,
    {
      claim: (b) => {
        const a = ACHIEVEMENTS.find((q) => q.id === b.dataset.id)!;
        const from = centerOf(b);
        const got = claimAchievement(a);
        if (got) {
          collectionPage(tab, back);
          void gemBurst(got, from);
        }
      },
      crown: (b) => {
        const from = centerOf(b);
        const got = claimMastery(b.dataset.r as RegionId);
        if (got) {
          sfx('rare');
          collectionPage(tab, back);
          void gemBurst(got, from);
        }
      },
      goto: (b) => {
        const r = b.dataset.r as RegionId;
        const h = hereLevel();
        if (h.region === r) return levels(r);
        const i = CAMPAIGN[r].findIndex((l) => !save.stars[l.id]);
        if (i >= 0) levelSheet(r, i);
        else levels(r);
      },
      'claim-all': (b) => {
        const from = centerOf(b);
        const got = ACH_LIST.filter((a) => achievementClaimable(a)).reduce((n, a) => n + claimAchievement(a), 0);
        if (got) {
          collectionPage('ach', back);
          void gemBurst(got, from);
        }
      },
    },
  );
}

export function codex() {
  collectionPage('cards');
}

function renameModal() {
  const m = openModal(
    `<h2>Seu nome</h2><p class="muted">Aparece no perfil do explorador.</p>
     <input class="name-input" id="name-edit" maxlength="16" value="${esc(save.name)}" enterkeyhint="done" autocomplete="off">
     <div class="row"><button class="btn stone" data-act="close">Cancelar</button><button class="btn gold" data-act="save">Salvar nome</button></div>`,
    {
      close: () => closeModal(),
      save: () => {
        const v = ($('#name-edit', m) as HTMLInputElement).value.trim().slice(0, 16);
        if (v) save.name = v;
        persist();
        closeModal();
        profilePage();
      },
    },
  );
  setTimeout(() => ($('#name-edit', m) as HTMLInputElement)?.focus(), 250);
}

function askName(then: () => void) {
  showScreen(`<div class="welcome"><div class="dz-sky"><i></i><i></i><i></i><i></i><i></i><i></i></div><h1 class="dz-logo"><img class="dz-wordmark-art" src="${UI('scenes/abismo-wordmark.webp')}" alt="Abismo" width="240" height="70"><small>Guardiões das Profundezas</small></h1>${SURFACE_SVG}</div>`, {}, 'mx');
  current = null;
  const m = openModal(
    `<small class="eyebrow">Bem-vindo ao Abismo</small><h2>Como devemos chamar você?</h2>
     <p>Seu nome aparece no perfil do explorador.</p>
     <input class="name-input" id="name-input" maxlength="16" placeholder="Explorador" autocomplete="off" enterkeyhint="done">
     <button class="btn gold" data-act="ok" style="width:100%;margin-top:14px">Começar a descida</button>`,
    {
      ok: () => {
        const v = ($('#name-input', m) as HTMLInputElement).value.trim().slice(0, 16);
        save.name = v || 'Explorador';
        persist();
        closeModal();
        then();
        void checkInbox();
      },
    },
    { cls: 'blocking' },
  );
  setTimeout(() => ($('#name-input', m) as HTMLInputElement)?.focus(), 250);
}

// =====================================================================
// Placar do Puzzle do dia, amigos e desafios (online, Supabase)
// =====================================================================

/** Desafios recebidos hoje e ainda não abertos. */
let pendingChallenges: Challenge[] = [];
/** Pedidos de amizade recebidos (bolinha no 👥). */
let pendingRequests: PublicProfile[] = [];

/** Atualiza só as bolinhas da barra de cima/baixo da tela atual. */
function refreshTopBadges() {
  const frame = document.querySelector<HTMLElement>('#screen:not([hidden]) .mx-frame');
  if (frame && current) refreshChrome(frame, current.tab);
}
const announced = new Set<number>();
/** Pedidos de amizade já avisados nesta sessão. */
const announcedReq = new Set<string>();

/** Endereço público do jogo (versão web), usado nos links de convite. */

/** Código de quem convidou, vindo do link (…/?amigo=ABC123). */
const invited = (new URLSearchParams(location.search).get('amigo') ?? '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6);
let inviteHandled = false;

/** Quem abriu um link de convite vira amigo de quem convidou (uma vez). */
async function processInvite() {
  if (invited.length !== 6 || inviteHandled) return;
  inviteHandled = true;
  history.replaceState(null, '', location.pathname);
  const me = await ensureProfile();
  if (!me || me.friend_code === invited) return;
  const res = await addFriend(invited);
  if (res.name) {
    sfx('key');
    haptic('success');
    toast(`${res.name} te convidou: agora vocês são amigos!`, 3200);
  } else if (res.error) toast(`Convite: ${res.error}`, 2600);
}

/** Procura desafios novos e reenvia o resultado do dia se ficou pendente. */
export async function checkInbox() {
  if (!onlineEnabled() || !save.name) return;
  await processInvite();
  const log = save.dailyLog;
  if (log && !log.sent && (await submitDaily(log.day, log.won, log.gestures, log.timeMs))) {
    log.sent = true;
    persist();
  }
  pendingChallenges = await inbox(dayKey());
  // Pedidos de amizade novos: avisa uma vez e acende a bolinha do 👥.
  const reqs = await incomingRequests();
  const newReq = reqs.find((r) => !announcedReq.has(r.id));
  for (const r of reqs) announcedReq.add(r.id);
  const changed = reqs.length !== pendingRequests.length;
  pendingRequests = reqs;
  if (newReq && !document.hidden) toast(`👥 ${newReq.name} quer ser seu amigo!`, 2800);
  if (changed) refreshTopBadges();
  const fresh = pendingChallenges.filter((c) => !announced.has(c.id));
  for (const c of fresh) announced.add(c.id);
  if (!fresh.length) return;
  if (document.hidden) void notifyChallenge(fresh[0].from.name);
  else toast(`⚔️ ${fresh[0].from.name} te desafiou no Puzzle do dia!`, 2800);
  const frame = document.querySelector<HTMLElement>('#screen:not([hidden]) .mx-frame');
  if (frame && current) {
    refreshChrome(frame, current.tab);
    if (current.key === 'modes') modesPage();
    else if (current.key === 'rewards') rewardsPage();
  }
}

const fmtClock = (ms: number) => `${Math.floor(ms / 60000)}:${String(Math.floor((ms / 1000) % 60)).padStart(2, '0')}`;
const faceOf = (skin: string, pick = 'basic') => minerPreview(skinById(skin).id, pickById(pick).id, 72, 'face');

/** Texto pronto para mandar no WhatsApp. */
function inviteText(code: string) {
  const log = save.dailyLog?.day === dayKey() ? save.dailyLog : null;
  const res = log ? (log.won ? `Venci o Puzzle do dia em ${log.gestures} gestos (${fmtClock(log.timeMs)}).` : 'O Puzzle do dia de hoje me pegou.') : 'Bora ver quem resolve o Puzzle do dia com menos gestos?';
  const link = inviteLink(code);
  return `⛏ ABISMO — Puzzle do dia ${dayKey().split('-').reverse().join('/')}\n${res} Consegue fazer melhor?\n${link ? `Jogue e já vire meu amigo: ${link}` : `Me adicione no jogo com o código: ${code}`}`;
}


export function menuNotice(icon: ActionIcon, title: string, detail: string, action = '') {
  return `<section class="menu-notice"><span class="menu-notice-icon">${actionIcon(icon)}</span><div><h2>${title}</h2><p>${detail}</p></div>${action}</section>`;
}

const retryMenu = '<button class="btn stone" data-act="retry">Tentar novamente</button>';
const loadingMenu = '<p class="menu-loading" role="status">Carregando…</p>';

export const offlineNote = (title = 'Conexão indisponível', retry = false) =>
  menuNotice('alert', title, onlineEnabled()
    ? 'Não foi possível conectar agora. Seu progresso neste aparelho não muda.'
    : 'Os recursos online não estão disponíveis nesta versão.', retry ? retryMenu : '');

export function boardPage(tab: 'all' | 'friends' = 'all') {
  const day = dayKey();
  const log = save.dailyLog?.day === day ? save.dailyLog : null;
  const status = dailyStatus();
  const mine = log
    ? `<div class="my-res ${log.won ? 'won' : 'lost'}"><span>${log.won ? '✔' : '✖'}</span><div><b>${log.won ? `${log.gestures} gestos · ${fmtClock(log.timeMs)}` : 'Não conseguiu hoje'}</b><small data-rank>${log.won ? 'Calculando sua posição…' : 'Só vitórias entram no placar geral.'}</small></div></div>`
    : status === 'none'
      ? `<div class="my-res"><span>🧩</span><div><b>Você ainda não jogou hoje</b><small>Menos gestos vence; empate, o menor tempo.</small></div></div><button class="btn gold" data-act="play" style="width:100%;margin-top:10px">Jogar o Puzzle do dia</button>`
      : `<div class="my-res"><span>🧩</span><div><b>Resultado de hoje registrado</b><small>Novo puzzle em <span data-midnight>${fmtTime(msToMidnight())}</span></small></div></div>`;
  const el = page(
    { tab: 'modes', key: 'board', back: dailyPage, cls: 'menu-board', title: 'Placar do Puzzle do dia', sub: 'A mesma caverna para todos. Menos gestos vence; no empate, o menor tempo.' },
    `<div class="mx-col">
       <section class="slab">${mine}</section>
       <div class="seg" aria-label="Placar do dia"><button class="${tab === 'all' ? 'on' : ''}" data-act="btab" data-t="all">Geral</button><button class="${tab === 'friends' ? 'on' : ''}" data-act="btab" data-t="friends">Amigos</button></div>
       <div data-board>${loadingMenu}</div>
     </div>`,
    {
      btab: (b) => boardPage(b.dataset.t as 'all' | 'friends'),
      friend: (b) => friendProfilePage(b.dataset.id!, () => boardPage(tab)),
      retry: () => boardPage(tab),
      play: () => dailyPage(),
      copy: () => {
        const code = myProfile()?.friend_code;
        if (code) void navigator.clipboard?.writeText(code).then(() => toast('Código copiado!'), () => toast(`Seu código: ${code}`));
      },
      invite: () => {
        const code = myProfile()?.friend_code;
        if (code) void shareText(inviteText(code), 'Convite copiado. Cole no WhatsApp para o seu amigo.');
      },
      add: async (b) => {
        const input = el.querySelector<HTMLInputElement>('#board-friend-code');
        const code = input?.value.trim().toUpperCase() ?? '';
        if (code.length !== 6) return toast('O código tem 6 letras e números.');
        b.setAttribute('disabled', '');
        const res = await addFriend(code);
        if (res.error) {
          b.removeAttribute('disabled');
          haptic('error');
          return toast(res.error);
        }
        sfx('key');
        toast(`${res.name} agora é seu amigo!`);
        boardPage('friends');
      },
      dare: async (b) => {
        b.setAttribute('disabled', '');
        const ok = await challenge(b.dataset.id!, day);
        if (!ok) {
          b.removeAttribute('disabled');
          return toast('Não deu para enviar o desafio agora.');
        }
        sfx('key');
        haptic('light');
        toast(`Desafio enviado para ${b.dataset.name}!`);
        b.textContent = 'Desafiado ✔';
      },
    },
  );
  const box = el.querySelector<HTMLElement>('[data-board]')!;
  if (!onlineEnabled()) {
    box.innerHTML = offlineNote();
    return;
  }
  const rankEl = el.querySelector<HTMLElement>('[data-rank]');
  if (tab === 'all') {
    void leaderboard(day).then((b) => {
      if (!box.isConnected) return;
      if (!b) return void (box.innerHTML = offlineNote('Placar indisponível', true));
      if (rankEl && log?.won) rankEl.textContent = b.rank ? `Você está em ${b.rank}º lugar hoje` : 'Enviando seu resultado…';
      box.innerHTML = b.rows.length
        ? `<ol class="board">${b.rows
            .map(
              (r, i) => `<li class="${r.me ? 'me' : ''} ${i < 3 ? `top${i + 1}` : ''}"><span class="pos">${i + 1}</span><img src="${faceOf(r.skin)}" alt=""><b>${esc(r.name)}${r.me ? ' (você)' : ''}</b><span class="score"><b>${r.gestures}</b><small>${fmtClock(r.time_ms)}</small></span></li>`,
            )
            .join('')}</ol>
           ${b.rank && b.rank > b.rows.length && log ? `<ol class="board"><li class="me"><span class="pos">${b.rank}</span><img src="${faceOf(save.skin)}" alt=""><b>Você</b><span class="score"><b>${log.gestures}</b><small>${fmtClock(log.timeMs)}</small></span></li></ol>` : ''}`
        : '<section class="slab center"><p class="muted" style="margin:0">Ninguém venceu o puzzle de hoje ainda. Seja o primeiro!</p></section>';
    });
  } else {
    void Promise.all([ensureProfile(), friends(day)]).then(([me, list]) => {
      if (!box.isConnected) return;
      if (!me || !list) return void (box.innerHTML = offlineNote('Placar indisponível', true));
      const order = (f: Friend) => (f.today ? (f.today.won ? f.today.gestures * 1e7 + f.today.time_ms : 9e9) : 9.5e9);
      const rows = [...list].sort((a, b) => order(a) - order(b));
      box.innerHTML = `
        <section class="slab code-card">
          <div><small>Seu código de amigo</small><b class="code">${me.friend_code}</b></div>
          <div class="code-actions"><button class="btn stone small" data-act="copy">Copiar</button><button class="btn gold small" data-act="invite">Convidar</button></div>
        </section>
        <div class="add-friend"><input class="name-input" id="board-friend-code" aria-label="Código do amigo" maxlength="6" placeholder="Código do amigo" autocomplete="off" autocapitalize="characters" enterkeyhint="done"><button class="btn green" data-act="add">Adicionar</button></div>
        ${
          rows.length
            ? `<ol class="board friends">${rows
                .map((f) => {
                  const t = f.today;
                  const res = t ? (t.won ? `<span class="score"><b>${t.gestures}</b><small>${fmtClock(t.time_ms)}</small></span>` : '<span class="score lost">✖</span>') : '';
                  return `<li><button class="who-btn" data-act="friend" data-id="${f.id}" aria-label="Perfil de ${esc(f.name)}"><img src="${faceOf(f.skin, f.profile.pick)}" alt=""></button><span class="who"><b>${esc(f.name)}</b><small>${t ? (t.won ? 'Venceu hoje' : 'Não conseguiu hoje') : 'Ainda não jogou hoje'}</small></span>${res}
                    <button class="btn ${f.challenged ? 'stone' : 'gold'} small" data-act="dare" data-id="${f.id}" data-name="${esc(f.name)}" ${f.challenged ? 'disabled' : ''}>${f.challenged ? 'Desafiado ✔' : '⚔️ Desafiar'}</button></li>`;
                })
                .join('')}</ol>`
            : '<section class="slab center"><p class="muted" style="margin:0">Você ainda não tem amigos aqui. Mande seu código pelo WhatsApp ou adicione o código de um amigo.</p></section>'
        }`;
    });
  }
}

// =====================================================================
// Ajustes
// =====================================================================

// ---------- Modo Juntos (co-op): entrada e sala ----------

const roomLink = (code: string) => (SITE ? `${SITE}${SITE.includes('?') ? '&' : '?'}sala=${code}` : '');
const roomText = (code: string) => {
  const url = roomLink(code);
  return `Bora jogar Dupla no Abismo? Um não passa sem o outro. Entra na minha sala: ${code}${url ? `\n${url}` : ''}`;
};
const canPlayTogether = () => onlineEnabled() || localMode();

/** Jogar junto: primeiro escolhe o modo (Dupla agora; Corrida e Puzzle em conjunto em breve). */
export function togetherPage(): void {
  if (inRoom()) return roomPage();
  const done = coopDone();
  const online = onlinePlayers().length;
  updateLobby({ name: save.name || 'Explorador', skin: save.skin, pick: save.pick, level: levelInfo().lv });
  page(
    { tab: 'modes', key: 'together', back: modesPage, title: 'Jogar junto', sub: 'Escolha o modo. Cada um joga no seu celular.' },
    `<div class="mx-col">
       ${canPlayTogether() ? `<div class="online-pill"><i></i>${online ? `${online} ${online === 1 ? 'jogador online' : 'jogadores online'} agora` : 'Ninguém online agora'}</div>` : ''}
       <button class="mp-mode live tap duo-feature" data-act="duo">
         <div class="mp-head"><span class="duo-illustration"><img src="${UI('mode-coop.webp')}" alt=""></span><div><small class="chal-tag">Cooperativo</small><b>Dupla</b><p>Um segura a placa, o outro atravessa. Explorem juntos.</p></div><i class="go">›</i></div>
         <p class="mp-progress">${done}/${COOP_LEVELS.length} fases · ★ ${coopStarsTotal()}/${COOP_LEVELS.length * 3}</p>
       </button>
       <section class="mp-mode soon">
         <span class="soon-tag">Em breve</span>
         <div class="mp-head"><span class="mp-ic">${actionIcon('clock')}</span><div><small class="chal-tag">Competitivo</small><b>Corrida</b><p>Os dois começam em cavernas idênticas. Quem resolver primeiro vence.</p></div></div>
       </section>
       <section class="mp-mode soon">
         <span class="soon-tag">Em breve</span>
         <div class="mp-head"><span class="mp-ic">${actionIcon('map')}</span><div><small class="chal-tag">Cooperativo</small><b>Puzzle em conjunto</b><p>Uma caverna grande do Abismo, com rochas, chaves e placas de sempre, resolvida a dois.</p></div></div>
       </section>
     </div>`,
    { duo: () => duoPage() },
  );
}

/** Modo Dupla: criar a sala (e chamar alguém dentro dela) ou entrar com um código. */
export function duoPage(): void {
  if (inRoom()) return roomPage();
  const done = coopDone();
  page(
    { tab: 'modes', key: 'duo', back: togetherPage, title: 'Dupla', sub: 'Mesmas regras do jogo. Um precisa do outro.' },
    `<div class="mx-col">
       <section class="mp-mode live duo-feature">
         <div class="duo-banner"><img src="${UI('mode-coop.webp')}" alt=""><span>Dois exploradores, uma saída</span></div>
         <ul class="duo-rules">
           <li><b>${actionIcon('friends')}</b><span>Cada um controla o seu explorador, ao mesmo tempo.</span></li>
           <li><b>${actionIcon('key')}</b><span>Quem fica em cima de uma placa segura a porta aberta para o outro.</span></li>
           <li><b>${actionIcon('exit')}</b><span>A fase só termina com os dois na saída.</span></li>
           <li><b>${actionIcon('restart')}</b><span>Se um morrer, os dois recomeçam.</span></li>
         </ul>
         <p class="mp-progress">${done}/${COOP_LEVELS.length} fases · ★ ${coopStarsTotal()}/${COOP_LEVELS.length * 3}</p>
       </section>
       ${
         canPlayTogether()
           ? `<button class="big3d b-teal" data-act="create"><span class="b3-ic">${actionIcon('friends')}</span><span><b>Criar sala</b><small>Depois convide quem está online ou mande o código</small></span><i class="go">›</i></button>
              <button class="big3d b-sky" data-act="join"><span class="b3-ic">${actionIcon('code')}</span><span><b>Entrar com código</b><small>Recebeu um código? Digite aqui</small></span><i class="go">›</i></button>`
           : offlineNote()
       }
     </div>`,
    {
      create: async (b) => {
        b.setAttribute('disabled', '');
        const r = await createRoom();
        if (!r) {
          b.removeAttribute('disabled');
          return toast('Sem conexão com o servidor agora.');
        }
        roomPage();
      },
      join: () => joinModal(),
    },
  );
}

function joinModal() {
  const m = openModal(
    `<h2>Entrar na sala</h2><p class="muted">Digite o código de 4 letras que o seu amigo mandou.</p>
     <input class="name-input" id="room-code" maxlength="4" placeholder="Ex.: KQRT" autocomplete="off" autocapitalize="characters" enterkeyhint="go">
     <div class="row"><button class="btn stone" data-act="close">Cancelar</button><button class="btn gold" data-act="go">Entrar</button></div>`,
    {
      close: () => closeModal(),
      go: async (b) => {
        const code = m.querySelector<HTMLInputElement>('#room-code')?.value.trim().toUpperCase() ?? '';
        if (code.length !== 4) return toast('O código tem 4 letras.');
        b.setAttribute('disabled', '');
        b.textContent = 'Procurando…';
        const r = await joinRoom(code);
        if (r === 'ok') {
          closeModal();
          return roomPage();
        }
        b.removeAttribute('disabled');
        b.textContent = 'Entrar';
        toast(r === 'notfound' ? 'Sala não encontrada. Confira o código.' : r === 'full' ? 'Essa sala já está cheia.' : 'Sem conexão com o servidor agora.');
      },
    },
  );
  setTimeout(() => m.querySelector<HTMLInputElement>('#room-code')?.focus(), 250);
}

/** Sala: quem é quem, chamar alguém (online ou código), fase e começar. */
export function roomPage(): void {
  const r = currentRoom();
  if (!r) return togetherPage();
  const me = myWho();
  const full = !!r.mate;
  const seat = (w: Who) => {
    const p = playerOf(w);
    return `<div class="seat ${w === 0 ? 'd-fire' : 'd-frost'} ${w === me ? 'me' : ''} ${p ? '' : 'empty'}">
      <span class="seat-role">${ROLE_ICON[w]} ${ROLE_NAME[w]}</span>
      ${p ? `<img src="${faceOf(p.skin, p.pick)}" alt=""><b>${esc(p.name)}</b><small class="duo-seat-status">${w === me ? 'Você · conectado' : 'Parceiro · conectado'}</small>` : `<span class="seat-wait">${actionIcon('friends')}</span><b>Vaga livre</b><small>Aguardando jogador</small>`}
    </div>`;
  };
  const L = COOP_LEVELS[r.level];
  const levelsHtml = COOP_LEVELS.map((l, i) => {
    const open = r.host ? coopUnlocked(i) : true;
    const st = save.coop.stars[l.id] ?? 0;
    return `<button class="lvl-tile ${i === r.level ? 'on' : ''} ${open ? '' : 'locked'}" data-act="lvl" data-i="${i}" ${r.host && open ? '' : 'disabled'}>
      <span class="lvl-n">${open ? i + 1 : '<i class="lock"></i>'}</span><b>${esc(l.name)}</b><small>${st ? stars(st) : open ? 'nova' : 'bloqueada'}</small>
    </button>`;
  }).join('');
  const others = onlinePlayers().filter((p) => p.id !== r.me.id && p.id !== r.mate?.id);
  const onlineHtml = others.length
    ? `<ol class="board friends online-list">${others
        .slice(0, 12)
        .map(
          (p) => `<li><img src="${faceOf(p.skin, p.pick)}" alt=""><span class="who"><b>${esc(p.name)}</b><small>${p.level ? `Nível ${p.level} · ` : ''}${p.room ? 'em outra sala' : 'online agora'}</small></span>
            <button class="btn ${p.room ? 'stone' : 'gold'} small" data-act="call" data-id="${p.id}" data-name="${esc(p.name)}" ${p.room ? 'disabled' : ''}>${p.room ? 'Ocupado' : 'Convidar'}</button></li>`,
        )
        .join('')}</ol>`
    : '<p class="muted center small" style="margin:4px 0">Ninguém mais online agora. Mande o código pelo WhatsApp.</p>';
  page(
    { tab: 'modes', key: 'room', back: () => leaveRoomConfirm(), title: 'Sala da Dupla', sub: r.host ? 'Você criou a sala: escolha o lado e a fase.' : 'Quem criou a sala escolhe os lados e a fase.' },
    `<div class="mx-col duo-room">
       <div class="duo-room-state ${full ? 'full' : ''}">
         <span class="duo-state-count">${full ? '2/2' : '1/2'}</span>
         <span><b>${full ? 'Dupla completa' : 'Aguardando parceiro'}</b>
         <small>${full ? (r.host ? 'Escolha a fase e comece quando quiser.' : 'O anfitrião vai iniciar a partida.') : 'Envie o código para preencher a vaga.'}</small></span>
       </div>
       <div class="seats">${seat(0)}${r.host ? '<button class="swap" data-act="swap" aria-label="Trocar de lado">⇄</button>' : '<span class="swap ghost">⇄</span>'}${seat(1)}</div>
       <section class="slab room-invite">
         <div class="room-code duo-code">
           <div><small>Código da sala</small><b class="code">${esc(r.code)}</b></div>
           ${!full ? `<div class="code-actions"><button class="btn stone small" data-act="copy">${actionIcon('clipboard')} Copiar</button><button class="btn gold small" data-act="share">${actionIcon('share')} Compartilhar</button></div>` : ''}
         </div>
         ${!full ? `<div class="slab-title duo-invite-title"><h2>Chame alguém</h2><span class="online-pill small"><i></i>${others.length} online</span></div>${onlineHtml}` : ''}
       </section>
       <section class="slab room-level">
         <div class="slab-title"><h2>Fase ${r.level + 1}: ${esc(L.name)}</h2></div>
         <p class="muted small" style="margin:-4px 0 10px">${esc(L.tip)}</p>
         <div class="lvl-grid">${levelsHtml}</div>
       </section>
       ${
         r.host
           ? full
             ? `<button class="big3d b-teal start" data-act="start"><span class="b3-ic">${actionIcon('play')}</span><span><b>Começar</b><small>Os dois entram juntos</small></span></button>`
             : `<button class="big3d b-teal start duo-start-wait" disabled><span class="b3-ic">${actionIcon('clock')}</span><span><b>Começar</b><small>Disponível quando o parceiro entrar</small></span></button>`
           : ''
       }
     </div>`,
    {
      copy: () => {
        if (!navigator.clipboard) return toast(`Código: ${r.code}`);
        void navigator.clipboard.writeText(r.code).then(() => toast('Código copiado!'), () => toast(`Código: ${r.code}`));
      },
      share: () => void shareText(roomText(r.code)),
      swap: () => swapRoles(),
      lvl: (b) => pickLevel(Number(b.dataset.i)),
      start: () => startRoom(),
      call: async (b) => {
        b.setAttribute('disabled', '');
        const ok = await inviteFriend(b.dataset.id!);
        b.textContent = ok ? 'Convidado ✔' : 'Tentar de novo';
        if (!ok) b.removeAttribute('disabled');
        else toast(`Convite enviado para ${b.dataset.name}!`);
      },
    },
  );
}

function leaveRoomConfirm() {
  const r = currentRoom();
  if (!r) return duoPage();
  if (!r.mate) {
    leaveRoom();
    return duoPage();
  }
  openModal(
    `<h2>Sair da sala?</h2><p class="muted">${r.host ? 'A sala fecha para o seu parceiro também.' : 'Você pode entrar de novo com o mesmo código.'}</p>
     <div class="row"><button class="btn stone" data-act="no">Ficar</button><button class="btn danger" data-act="yes">Sair</button></div>`,
    {
      no: () => closeModal(),
      yes: () => {
        closeModal();
        leaveRoom();
        duoPage();
      },
    },
  );
}

onRoomChange(() => {
  if (current?.key === 'room' && !$('#screen').hidden) roomPage();
});
// A lista de quem está online muda: atualiza a sala e a entrada.
onLobby(() => {
  if ($('#screen').hidden || modalOpen()) return;
  if (current?.key === 'room') roomPage();
  else if (current?.key === 'together') togetherPage();
});

/** Abriu o jogo por um link de sala (`?sala=ABCD`): entra direto. */
export async function joinFromLink(): Promise<boolean> {
  const code = (new URLSearchParams(location.search).get('sala') ?? '').toUpperCase().replace(/[^A-Z]/g, '').slice(0, 4);
  if (code.length !== 4) return false;
  if (!save.name) return false;
  const r = await joinRoom(code);
  if (r === 'ok') {
    roomPage();
    return true;
  }
  toast(r === 'notfound' ? 'A sala do convite não existe mais.' : r === 'full' ? 'A sala do convite já está cheia.' : 'Sem conexão para entrar na sala.', 2600);
  return false;
}

// ---------- Amigos e perfil público ----------

type Stats = { level?: number; diamonds?: number; stars?: number; infinite_best?: number; daily_wins?: number; weekly_wins?: number };
const num = (n: number | undefined) => (n === undefined || n === null ? '–' : n.toLocaleString('pt-BR'));

/** Os 6 números do perfil (o seu e o dos amigos usam o mesmo quadro). */
function statsGrid(p: Stats) {
  return `<div class="pf-stats six">
    <div class="hl"><b>${p.infinite_best ? `${num(p.infinite_best)}` : '–'}</b><small>recorde no Infinito (caverna)</small></div>
    <div><b>${num(p.level)}</b><small>nível</small></div>
    <div><b>${num(p.diamonds)}</b><small>💎 diamantes</small></div>
    <div><b>${num(p.stars)}</b><small>⭐ estrelas nas fases</small></div>
    <div><b>${num(p.daily_wins)}</b><small>puzzles do dia resolvidos</small></div>
    <div><b>${num(p.weekly_wins)}</b><small>desafios da semana concluídos</small></div>
  </div>`;
}

/** Faixa de amigos na tela inicial: rostos e quem tem o maior recorde. */
async function fillFriendsStrip(root: HTMLElement) {
  const line = root.querySelector<HTMLElement>('[data-friends-line]');
  const faces = root.querySelector<HTMLElement>('[data-faces]');
  if (!line || !faces) return;
  const list = await friends(dayKey());
  if (!line.isConnected || !list) return;
  if (!list.length) {
    line.textContent = 'Adicione amigos e compare recordes';
    return;
  }
  const top = [...list].sort((a, b) => (b.profile.infinite_best ?? 0) - (a.profile.infinite_best ?? 0))[0];
  faces.innerHTML = list
    .slice(0, 3)
    .map((f) => `<img src="${faceOf(f.skin, f.profile.pick)}" alt="">`)
    .join('');
  const best = top.profile.infinite_best ?? 0;
  line.textContent = `${list.length} amigo${list.length > 1 ? 's' : ''}${best ? ` · Melhor no Infinito: ${top.name} (${best})` : ''}`;
}

/** Lista de amigos com ranking do Infinito, seu código e adicionar amigo. */
/** Janela de adicionar amigo: seu código (copiar/convidar) e o campo para o código do amigo. */
function addFriendModal(after: () => void) {
  const code = myProfile()?.friend_code ?? '';
  const m = openModal(
    `<h2>${actionIcon('friends')} Adicionar amigo</h2>
     <form class="fr-form">
       <label for="friend-code">Código de 6 letras ou números</label>
       <input class="name-input" id="friend-code" maxlength="6" placeholder="Ex.: K7MZQ2" autocomplete="off" autocapitalize="characters" spellcheck="false" enterkeyhint="done">
       <button type="submit" class="btn gold" data-act="add">Adicionar</button>
     </form>
     <div class="af-mine">
       <small>Seu código de amigo</small>
       <b class="code">${code || 'Indisponível'}</b>
       <div class="row"><button class="btn stone" data-act="copy" ${code ? '' : 'disabled'}>${actionIcon('clipboard')} Copiar</button><button class="btn stone" data-act="invite" ${code ? '' : 'disabled'}>${actionIcon('share')} Compartilhar</button></div>
     </div>
     <button class="btn stone" data-act="close" style="width:100%;margin-top:12px">Fechar</button>`,
    {
      close: () => closeModal(),
      copy: () => {
        if (code) void navigator.clipboard?.writeText(code).then(() => toast('Código copiado!'), () => toast(`Seu código: ${code}`));
      },
      invite: () => {
        if (code) void shareText(inviteText(code), 'Convite copiado. Cole no WhatsApp para o seu amigo.');
      },
      add: async (b) => {
        const input = m.querySelector<HTMLInputElement>('#friend-code');
        const typed = input?.value.trim().toUpperCase() ?? '';
        if (!/^[A-Z0-9]{6}$/.test(typed)) {
          input?.focus();
          return toast('Digite um código com 6 letras ou números.');
        }
        b.setAttribute('disabled', '');
        const res = await addFriend(typed);
        if (res.error) {
          b.removeAttribute('disabled');
          haptic('error');
          return toast(res.error);
        }
        sfx('key');
        toast(`${res.name} agora é seu amigo!`);
        closeModal();
        after();
      },
    },
    { cls: 'friend-add-dialog' },
  );
  m.querySelector('form')?.addEventListener('submit', (e) => e.preventDefault());
}

/** Amigos: só a lista (ranking do Infinito). Adicionar fica num botão que abre uma janela. */
type FriendsTab = 'friends' | 'global';
/** Sub-abas do Ranking geral: jogadores por nível, Infinito ou estrelas, ou as fases mais temidas. */
type FriendsMetric = RankMetric | 'hard';
const RANK_LABEL: Record<RankMetric, [string, string]> = {
  level: ['Nível', 'nível'],
  infinite_best: ['Infinito', 'caverna'],
  stars: ['Estrelas', 'estrelas'],
};

/**
 * Amigos: aba "Amigos" (pedidos recebidos + ranking dos amigos no Infinito) e aba "Geral"
 * (os melhores do jogo todo por nível, Infinito ou estrelas, e a sua posição). Tocar em
 * qualquer jogador abre o perfil, onde dá para pedir amizade.
 */
export function friendsPage(back: () => void = () => home(), tab: FriendsTab = 'friends', metric: FriendsMetric = 'level') {
  const reopen = () => friendsPage(back, tab, metric);
  const el = page(
    {
      tab: current?.tab ?? 'profile',
      key: 'friends',
      cls: 'menu-friends',
      back,
      title: 'Amigos',
      sub:
        tab === 'friends'
          ? 'Seus amigos no Infinito. Toque num jogador para ver o perfil.'
          : metric === 'hard'
            ? 'As fases que mais derrubam a comunidade e quem venceu cada uma com menos movimentos.'
            : 'Os melhores do Abismo. Toque num jogador para espiar o perfil e pedir amizade.',
    },
    `<div class="mx-col">
       <div class="seg" aria-label="Amigos e ranking"><button class="${tab === 'friends' ? 'on' : ''}" data-act="ftab" data-t="friends">Amigos${pendingRequests.length ? ` <span class="badge-dot inline">${pendingRequests.length}</span>` : ''}</button><button class="${tab === 'global' ? 'on' : ''}" data-act="ftab" data-t="global">Ranking geral</button></div>
       ${tab === 'global' ? `<div class="seg small rank-filters" aria-label="Critério do ranking">${(Object.keys(RANK_LABEL) as RankMetric[]).map((m) => `<button class="${m === metric ? 'on' : ''}" data-act="metric" data-m="${m}">${RANK_LABEL[m][0]}</button>`).join('')}<button class="${metric === 'hard' ? 'on' : ''}" data-act="metric" data-m="hard">Fases</button></div>` : ''}
       ${guestDaysLeft() !== null ? `<div class="guest-note"><p>${guestLoss(guestDaysLeft()!)}</p>${googleButton('Salvar com Google')}</div>` : ''}
       <div data-friends>${loadingMenu}</div>
     </div>`,
    {
      ftab: (b) => friendsPage(back, b.dataset.t as FriendsTab, metric),
      metric: (b) => friendsPage(back, 'global', b.dataset.m as FriendsMetric),
      lv: (b) => openRankedLevel(b),
      friend: (b) => {
        if (b.dataset.me) return profilePage(reopen);
        friendProfilePage(b.dataset.id!, reopen);
      },
      addf: () => addFriendModal(reopen),
      retry: reopen,
      accept: async (b) => {
        (b as HTMLButtonElement).disabled = true;
        if (await acceptFriend(b.dataset.id!)) {
          toast('Agora vocês são amigos! 👥');
          haptic('success');
        } else {
          (b as HTMLButtonElement).disabled = false;
          return toast('Não deu para aceitar agora.');
        }
        pendingRequests = pendingRequests.filter((p) => p.id !== b.dataset.id);
        reopen();
      },
      decline: async (b) => {
        (b as HTMLButtonElement).disabled = true;
        if (!(await dropRequest(b.dataset.id!))) {
          (b as HTMLButtonElement).disabled = false;
          return toast('Não deu para recusar agora.');
        }
        pendingRequests = pendingRequests.filter((p) => p.id !== b.dataset.id);
        reopen();
      },
    },
  );
  const box = el.querySelector<HTMLElement>('[data-friends]')!;
  if (!onlineEnabled()) {
    box.innerHTML = offlineNote();
    return;
  }
  void pushStats(true);
  const row = (p: PublicProfile, pos: number | string, isMe: boolean, score: string, unit: string) => `<li class="${isMe ? 'me' : ''} ${typeof pos === 'number' && pos <= 3 ? `top${pos}` : ''}">
      <button class="row-btn" data-act="friend" data-id="${p.id}" ${isMe ? 'data-me="1"' : ''}>
        <span class="pos">${pos}</span><img src="${faceOf(p.skin, p.pick)}" alt="">
        <span class="who"><b>${esc(p.name)}${isMe ? ' (você)' : ''}</b><small>${titleOf(p.stars ?? 0).name} · ${p.level ? `Nível ${p.level}` : 'Nível –'}</small></span>
        <span class="score"><b>${score}</b><small>${unit}</small></span>
      </button>
    </li>`;

  if (tab === 'global' && metric === 'hard') {
    void ensureProfile().then(() => fillHardest(box));
    return;
  }
  if (tab === 'global' && metric !== 'hard') {
    void Promise.all([ensureProfile(), globalRank(metric)]).then(([me, r]) => {
      if (!box.isConnected) return;
      if (!me || !r) return void (box.innerHTML = offlineNote('Ranking indisponível', true));
      if (!r.top.length && !r.myPos) return void (box.innerHTML = menuNotice('badge', 'Sem classificação ainda', 'Assim que houver resultados neste critério, eles aparecem aqui.'));
      const [, unit] = RANK_LABEL[metric];
      const inTop = r.top.some((p) => p.id === me.id);
      const mine: PublicProfile = { id: me.id, name: me.name, friend_code: me.friend_code, ...myStats() };
      box.innerHTML = `
        <ol class="board friends rank">${r.top.map((p, i) => row(p, i + 1, p.id === me.id, num((p as unknown as Record<string, number>)[metric] ?? 0), unit)).join('')}</ol>
        ${!inTop && r.myPos ? `<p class="muted small center" style="margin:10px 0 4px">Sua posição</p><ol class="board friends rank">${row(mine, r.myPos, true, num((mine as unknown as Record<string, number>)[metric] ?? 0), unit)}</ol>` : ''}`;
    });
    return;
  }

  void Promise.all([ensureProfile(), friends(dayKey()), incomingRequests()]).then(([me, list, reqs]) => {
    if (!box.isConnected) return;
    if (!me || !list) return void (box.innerHTML = offlineNote('Amigos indisponíveis', true));
    pendingRequests = reqs;
    refreshTopBadges();
    const reqHtml = reqs.length
      ? `<section class="slab fr-reqs"><h2 class="slab-h">Pedidos de amizade <small>${reqs.length}</small></h2>${reqs
          .map(
            (p) => `<div class="fr-req">
              <button class="row-btn" data-act="friend" data-id="${p.id}"><img src="${faceOf(p.skin, p.pick)}" alt=""><span class="who"><b>${esc(p.name)}</b><small>${titleOf(p.stars ?? 0).name} · Nível ${p.level ?? '–'} · ⭐ ${num(p.stars)}</small></span></button>
              <button class="btn gold small" data-act="accept" data-id="${p.id}">Aceitar</button>
              <button class="btn stone small" data-act="decline" data-id="${p.id}" aria-label="Recusar">✕</button>
            </div>`,
          )
          .join('')}</section>`
      : '';
    const add = `<button class="btn gold fr-primary" data-act="addf">${actionIcon('friends')} Adicionar amigo</button>`;
    if (!list.length) {
      box.innerHTML = `${reqHtml}${menuNotice('friends', 'Sua lista começa aqui', 'Adicione pelo código ou abra um perfil no Ranking geral para pedir amizade.', add)}`;
      return;
    }
    const mine: PublicProfile = { id: me.id, name: me.name, friend_code: me.friend_code, ...myStats() };
    const all = [{ p: mine, me: true }, ...list.map((f) => ({ p: f.profile, me: false }))].sort(
      (a, b) => (b.p.infinite_best ?? 0) - (a.p.infinite_best ?? 0) || (b.p.level ?? 0) - (a.p.level ?? 0),
    );
    box.innerHTML = `${add}${reqHtml}
      <h2 class="mx-sec fr-rank-title">Recordes dos amigos <small>Modo Infinito</small></h2>
      <ol class="board friends rank">${all.map(({ p, me: isMe }, i) => row(p, i + 1, isMe, String(p.infinite_best ?? 0), 'caverna')).join('')}</ol>`;
  });
}

/**
 * Diagnóstico das notificações: liga/reinscreve este aparelho e pede ao servidor um aviso de
 * teste agora. A mensagem diz em que parte está o problema.
 */
async function pushTest(btn: HTMLButtonElement) {
  btn.disabled = true;
  btn.textContent = 'Testando…';
  const on = await enableWebPush();
  let title = '';
  let body = '';
  if (on === 'denied') {
    title = 'Notificações bloqueadas no celular';
    body = 'Segure o ícone do Abismo na tela inicial → <b>Informações do app</b> → <b>Notificações</b> → ative. Depois teste de novo.';
  } else if (on === 'error') {
    title = 'Não deu para inscrever este aparelho';
    body = 'O jogo não conseguiu salvar a inscrição no servidor. Confira se o <b>SQL das notificações</b> (tabela push_subs) foi rodado no Supabase e se há internet.';
  } else {
    const r = await testPush();
    if (!r.ok) {
      title = r.why === 'missing' ? 'Função de notificações não encontrada' : 'O servidor não respondeu';
      body =
        r.why === 'missing'
          ? `No Supabase, a função precisa existir com o nome exato <b>${PUSH_FN}</b> (Edge Functions).`
          : /Failed to send/i.test(r.detail ?? '')
            ? `O navegador não conseguiu chamar a função ${PUSH_FN}. Abra Supabase → Edge Functions → ${PUSH_FN} → <b>Logs</b>: se aparecer erro ao iniciar (boot), o código publicado não está rodando.`
            : `A função ${PUSH_FN} deu erro. Veja em Supabase → Edge Functions → ${PUSH_FN} → <b>Logs</b>. <small class="muted">(${esc(r.detail ?? '')})</small>`;
    } else if (!r.sent) {
      title = 'Aparelho inscrito, mas o envio falhou';
      body = `Há ${r.subs} aparelho(s) inscrito(s). O envio costuma falhar quando as <b>chaves VAPID</b> nos Secrets do Supabase estão erradas ou faltando.${r.why ? ` <small class="muted">(${esc(r.why)})</small>` : ''}`;
    } else {
      title = 'Teste enviado! 🔔';
      body = 'Deve aparecer agora na barra de notificações. Se apareceu, o celular e a função estão certos. Se os lembretes automáticos não chegarem, o que falta é o <b>agendamento (Cron)</b> a cada 5 minutos.';
    }
  }
  btn.disabled = false;
  btn.textContent = '🔔 Testar notificação';
  openModal(`<h2>${title}</h2><p>${body}</p><button class="btn gold big" data-act="ok" style="width:100%">Entendi</button>`, { ok: () => closeModal() });
}

/** Liga o push e explica o que fazer se o navegador bloqueou. */
async function turnOnWebPush(toggleBtn?: HTMLElement) {
  const r = await enableWebPush();
  save.pushAsked = true;
  if (r === 'on') {
    save.settings.notify = true;
    toast('🔔 Notificações ligadas!');
  } else {
    if (r === 'denied') {
      openModal(
        `<h2>Notificações bloqueadas</h2>
         <p>O navegador está bloqueando as notificações do Abismo. Para liberar: segure o ícone do Abismo na tela inicial → <b>Informações do app</b> → <b>Notificações</b> → ative.</p>
         <button class="btn gold big" data-act="ok" style="width:100%">Entendi</button>`,
        { ok: () => closeModal() },
      );
    } else toast('Não deu para ligar as notificações agora. Tente de novo com internet.');
    save.settings.notify = false;
    toggleBtn?.classList.remove('on');
    toggleBtn?.setAttribute('aria-checked', 'false');
  }
  persist();
}

/**
 * Convite (uma vez) para ligar as notificações na versão instalada na tela inicial,
 * depois que o jogador já jogou um pouco. O pedido do navegador só aparece no toque do botão.
 */
// ---------- Modos liberados aos poucos ----------

const lockLine = (f: Feature) => {
  const n = featureMissing(f);
  return `🔒 Libera ao vencer ${FEATURES[f].gate} fases · falta${n === 1 ? '' : 'm'} ${n}`;
};

function lockedToast(f: Feature) {
  const n = featureMissing(f);
  toast(`${FEATURES[f].icon} ${FEATURES[f].name} abre quando você vencer mais ${n} fase${n === 1 ? '' : 's'}.`, 2600);
  haptic('light');
}

/** Marca na tela os botões de modos ainda fechados (cadeado, texto do que falta, sem bolinha). */
function lockButtons(root: HTMLElement, map: [Feature, string][]) {
  for (const [f, act] of map) {
    if (featureOpen(f)) continue;
    const b = root.querySelector<HTMLElement>(`[data-act="${act}"]`);
    if (!b) continue;
    b.classList.add('locked');
    b.dataset.act = 'locked';
    b.dataset.f = f;
    b.querySelector('.badge-dot')?.remove();
    const line = b.querySelector<HTMLElement>('.chal-text > small:not(.chal-tag), .dz-door-stat');
    const n = featureMissing(f);
    if (line) line.textContent = line.classList.contains('dz-door-stat') ? `🔒 Vença mais ${n} fase${n === 1 ? '' : 's'}` : lockLine(f);
    b.querySelectorAll('.dz-door-stat').forEach((x, k) => k > 0 && x.remove());
    b.querySelector('.chal-text em')?.remove();
    const cta = b.querySelector<HTMLElement>('.chal-cta');
    if (cta) cta.textContent = '🔒';
  }
}

/** Anuncia o modo que acabou de abrir (depois de vencer a fase que faltava). */
function announceFeature(): boolean {
  const list = takeNewFeatures();
  if (!list.length) return false;
  const f = list[list.length - 1];
  const go: Record<Feature, () => void> = {
    infinite: () => infinitePage(),
    daily: () => dailyPage(),
    together: () => togetherPage(),
    specials: () => specialsPage(),
    creative: () => creativePage(),
  };
  setTimeout(() => {
    sfx('rare');
    openModal(
      `<div class="reward-show"><span class="rays"></span><img class="rs-img portrait" src="${UI(MODE_ART[f])}" alt=""></div>
       <small class="eyebrow">🔓 Novo modo liberado</small><h2>${FEATURES[f].name}</h2>
       <p>${FEATURES[f].desc}</p>
       ${list.length > 1 ? `<p class="muted small">Também abriu: ${list.slice(0, -1).map((x) => FEATURES[x].name).join(', ')}.</p>` : ''}
       <button class="btn gold big" data-act="go" style="width:100%">Experimentar agora</button>
       <button class="btn stone" data-act="later" style="width:100%;margin-top:10px">Depois</button>`,
      {
        go: () => {
          closeModal();
          go[f]();
        },
        later: () => closeModal(),
      },
    );
  }, 700);
  return true;
}

/** 🔥 Dias seguidos na tela inicial (avisa quando a sequência ainda não contou hoje). */
function streakChip() {
  const st = playStreak();
  if (!st.days) return '';
  const risk = !st.today;
  return `<button class="dz-streak ${risk ? 'risk' : 'lit'}" data-act="streak"><img class="fl" src="${UI('icon-streak.webp')}" alt=""><b>${st.days}</b><span>${st.days === 1 ? 'dia' : 'dias seguidos'}${risk ? ' · jogue hoje!' : ''}</span></button>`;
}

function streakModal() {
  const st = playStreak();
  openModal(
    `<div class="reward-show"><span class="rays"></span><img class="rs-img" src="${UI('icon-streak.webp')}" alt=""></div>
     <small class="eyebrow">Sequência</small><h2>${st.days} ${st.days === 1 ? 'dia' : 'dias seguidos'}</h2>
     <p>${st.today ? 'Hoje já contou! Volte amanhã e vença uma caverna para a chama crescer.' : 'Vença <b>qualquer caverna</b> hoje (Fases, Infinito, Puzzle do dia, desafios ou Jogar junto) para manter a sequência. Se pular um dia, ela volta para zero.'}</p>
     <p class="muted small">Seu recorde: ${st.best} ${st.best === 1 ? 'dia' : 'dias'}</p>
     <button class="btn gold big" data-act="ok" style="width:100%">${st.today ? 'Fechado' : 'Bora jogar'}</button>`,
    { ok: () => closeModal() },
  );
}

/**
 * Conta temporária (sem Google): faixa na tela inicial e avisos em momentos certos.
 * - Primeira vez que já tem 3 fases vencidas: "Guarde seu progresso".
 * - Faltando 2 dias ou menos para a conta ser apagada: um aviso por dia.
 */
async function guestCheck(el: HTMLElement, prompted: boolean) {
  // Num aparelho novo a conta temporária só nasce aqui; depois lemos a data de criação dela.
  if (!(await ensureProfile())) return;
  const acc = await account();
  if (!el.isConnected) return;
  refreshTopBadges();
  const days = guestDaysLeft(acc);
  const slot = el.querySelector<HTMLElement>('[data-guest]');
  if (days === null || isBlankSave()) {
    if (slot) slot.hidden = true;
    return;
  }
  if (slot) {
    slot.hidden = false;
    slot.innerHTML = `<button class="dzg-btn" data-g="link"><img class="dzg-ic" src="${UI('icon-cloud.webp')}" alt=""><span class="dzg-text"><b>Salve seu progresso</b><small>Conta temporária · ${days === 1 ? 'último dia' : `apagada em ${days} dias`}</small></span><i class="go">›</i></button>`;
    slot.querySelector<HTMLButtonElement>('[data-g=link]')?.addEventListener('click', () => guestModal(days, false));
  }
  if (prompted) return;
  const done = Object.keys(save.stars).length;
  const today = dayKey();
  const first = !save.guestNudged && done >= 3;
  const urgent = days <= 2 && save.guestNudgeDay !== today;
  if (!first && !urgent) return;
  setTimeout(() => {
    if (!el.isConnected || modalOpen() || document.querySelector('.dz.leaving')) return;
    save.guestNudged = true;
    save.guestNudgeDay = today;
    persist();
    guestModal(days, first && !urgent);
  }, 1100);
}

// Botão do Google dentro do aviso da página de Amigos.
document.addEventListener('click', (e) => {
  const b = (e.target as HTMLElement).closest<HTMLButtonElement>('.guest-note [data-g=link]');
  if (b) void startGoogle(b);
});

/**
 * A Internet Samsung aplica o próprio "modo escuro" por cima do jogo (inverte cores, deixa a
 * trilha preta e as montanhas brancas) e ignora o aviso de que o jogo já é escuro. Não há como
 * desligar isso pelo site, então explicamos uma vez como resolver.
 */
function maybeSamsungTip(): boolean {
  if (save.samsungTip || !/SamsungBrowser/i.test(navigator.userAgent)) return false;
  save.samsungTip = true;
  persist();
  setTimeout(() => {
    if (modalOpen()) return;
    openModal(
      `<div class="reward-show"><span class="rays"></span><span class="rs-img" style="font-size:64px;display:grid;place-items:center">🎨</span></div>
       <small class="eyebrow">Internet Samsung</small><h2>Cores estranhas?</h2>
       <p>O navegador da Samsung pinta o jogo com o modo escuro dele e troca as cores. Para ver o Abismo do jeito certo:</p>
       <p style="text-align:left"><b>1.</b> Abra a <b>Internet Samsung</b> → <b>☰</b> → <b>Configurações</b> → <b>Labs</b> → ligue <b>Usar tema escuro do site</b>.</p>
       <p style="text-align:left"><b>2.</b> Ou instale o jogo pelo <b>Chrome</b> (seu progresso volta ao entrar com o mesmo Google).</p>
       <button class="btn gold big" data-act="ok" style="width:100%">Entendi</button>`,
      { ok: () => closeModal() },
    );
  }, 700);
  return true;
}

function maybeOfferPush() {
  if (save.pushAsked || !isStandalone() || webPushPermission() !== 'default' || completedIn('forest') < 3) return;
  setTimeout(() => {
    if (modalOpen() || document.querySelector('.dz.leaving')) return;
    save.pushAsked = true;
    persist();
    openModal(
      `<div class="reward-show"><span class="rays"></span><span class="rs-img" style="font-size:64px;display:grid;place-items:center">🔔</span></div>
       <small class="eyebrow">Avisos do Abismo</small><h2>Quer receber lembretes?</h2>
       <p>Avisamos quando a <b>energia encher</b>, quando a <b>recompensa do dia</b> estiver esperando, quando sair o <b>Puzzle do dia</b> e quando um <b>amigo te desafiar</b>.</p>
       <button class="btn gold big" data-act="yes" style="width:100%">Ligar notificações</button>
       <button class="btn stone" data-act="no" style="width:100%;margin-top:10px">Agora não</button>
       <p class="muted small" style="margin:8px 0 0">Dá para mudar depois em Ajustes.</p>`,
      {
        yes: () => {
          closeModal();
          void turnOnWebPush();
        },
        no: () => closeModal(),
      },
    );
  }, 900);
}

/** Confirma antes de desfazer a amizade (some da lista dos dois). */
function unfriendModal(id: string, name: string, back: () => void) {
  openModal(
    `<h2>Desfazer amizade?</h2>
     <p class="muted">${esc(name)} sai da sua lista de amigos e você sai da lista dele. Para voltar, é só adicionar de novo pelo código.</p>
     <div class="row"><button class="btn stone" data-act="no">Cancelar</button><button class="btn danger" data-act="yes">Desfazer</button></div>`,
    {
      no: () => closeModal(),
      yes: async (b) => {
        (b as HTMLButtonElement).disabled = true;
        const ok = await removeFriend(id);
        closeModal();
        if (!ok) return toast('Não deu para desfazer agora. Tente de novo com internet.');
        toast(`${name} não é mais seu amigo.`);
        haptic('light');
        back();
      },
    },
  );
}

/** Perfil de um amigo: personagem com a roupa e picareta dele e os números. */
export function friendProfilePage(id: string, back: () => void) {
  const el = page(
    { tab: current?.tab ?? 'profile', key: `friend-${id}`, back, cls: 'pf', title: 'Perfil do explorador' },
    `<div class="friend-profile-content" data-fp>${loadingMenu}</div>`,
    { retry: () => friendProfilePage(id, back) },
  );
  const box = el.querySelector<HTMLElement>('[data-fp]')!;
  void publicProfile(id).then((p) => {
    if (!box.isConnected) return;
    if (!p) return void (box.innerHTML = `<div class="mx-col">${offlineNote('Perfil indisponível', true)}</div>`);
    const skin = skinById(p.skin);
    const pick = pickById(p.pick ?? 'basic');
    const old = p.level === undefined || p.level === null;
    const mineBest = save.infiniteBest;
    const theirs = p.infinite_best ?? 0;
    const vs =
      theirs > mineBest
        ? `Faltam <b>${theirs - mineBest + 1}</b> caverna${theirs - mineBest + 1 > 1 ? 's' : ''} no seu recorde para você passar ${esc(p.name)} no Infinito.`
        : theirs < mineBest
          ? `Você está <b>${mineBest - theirs}</b> caverna${mineBest - theirs > 1 ? 's' : ''} à frente de ${esc(p.name)} no Infinito.`
          : `Vocês estão empatados no Infinito.`;
    box.innerHTML = `
      <section class="pf-hero">
        <canvas data-puppet data-size="132" data-frame="-2,-2,68" data-skin="${skin.id}" data-pick="${pick.id}"></canvas>
        <div class="pf-id">
          <h2 class="pf-name">${esc(p.name)}</h2>
          <span class="pf-title"><span>${artIcon('icon-title.webp')} ${titleOf(p.stars ?? 0).name}</span></span>
          <p>${old ? 'Nível –' : `Nível ${p.level}`}</p>
          <small class="muted">${esc(skin.name)} · ${esc(pick.name)}</small>
        </div>
      </section>
      ${statsGrid(p)}
      <div class="mx-col">
        ${old ? '<section class="slab center"><p class="muted small" style="margin:0">Os números deste amigo aparecem quando ele abrir o jogo atualizado.</p></section>' : `<section class="slab vs-card"><p>${vs}</p></section>`}
        <div data-unfriend></div>
        <h2 class="mx-sec">Cavernas de ${esc(p.name)}</h2>
        <div data-fcaves>${loadingMenu}</div>
      </div>`;
    // Botão de amizade conforme a situação (o perfil abre pelo ranking geral, placar e Criativo).
    const slot = box.querySelector<HTMLElement>('[data-unfriend]');
    const fill = () =>
      void friendState(id).then((st) => {
        if (!slot?.isConnected) return;
        if (st === 'friend') {
          slot.innerHTML = `<button class="fr-remove" data-act="unfriend">Desfazer amizade</button>`;
          slot.querySelector('button')!.addEventListener('click', () => unfriendModal(id, p.name, back));
        } else if (st === 'none') {
          slot.innerHTML = `<button class="btn gold big" style="width:100%;margin-top:16px">${actionIcon('friends')} Pedir amizade</button>`;
          slot.querySelector('button')!.addEventListener('click', async (e) => {
            (e.currentTarget as HTMLButtonElement).disabled = true;
            const r = await requestFriend(id);
            toast(r === 'friend' ? 'Agora vocês são amigos! 👥' : r === 'sent' ? `Pedido enviado para ${p.name}.` : 'Não deu para pedir agora.');
            fill();
          });
        } else if (st === 'sent') {
          slot.innerHTML = `<p class="muted center" style="margin:16px 0 6px">⏳ Pedido de amizade enviado</p><button class="fr-remove">Cancelar pedido</button>`;
          slot.querySelector('button')!.addEventListener('click', async () => {
            await dropRequest(id);
            fill();
          });
        } else if (st === 'received') {
          slot.innerHTML = `<p class="center" style="margin:16px 0 6px">${esc(p.name)} quer ser seu amigo!</p><button class="btn gold big" style="width:100%">Aceitar pedido</button>`;
          slot.querySelector('button')!.addEventListener('click', async () => {
            if (await acceptFriend(id)) toast('Agora vocês são amigos! 👥');
            pendingRequests = pendingRequests.filter((x) => x.id !== id);
            refreshTopBadges();
            fill();
          });
        } else slot.innerHTML = '';
      });
    fill();
    const caves = box.querySelector<HTMLElement>('[data-fcaves]');
    if (caves) void fillFriendCaves(caves, id, p.name, () => friendProfilePage(id, back));
    const [puppet] = puppets(box);
    box.querySelector('.pf-hero canvas')?.addEventListener('click', () => puppet?.cheer());
  });
}

export function settings(back: () => void, inGame = false) {
  const st = save.settings;
  const systemReduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
  const toggle = (k: keyof typeof st, label: string, icon: ActionIcon) =>
    `<button class="toggle ${st[k] ? 'on' : ''}" data-act="toggle" data-k="${k}" role="switch" aria-checked="${st[k]}"><span>${actionIcon(icon)} ${label}</span><i aria-hidden="true"></i></button>`;
  const reduced = prefersReducedMotion();
  const el = page(
    {
      tab: current?.tab ?? 'home',
      key: inGame ? 'settings-game' : 'settings',
      back: () => {
        if (inGame) hideScreen();
        back();
      },
      title: 'Ajustes',
      solo: inGame,
    },
    `<div class="mx-col">
       ${inGame ? '' : accountSlot()}
       <section class="slab toggles polished-settings">
         ${toggle('sound', 'Efeitos sonoros', 'sound')}
         ${toggle('music', 'Música', 'music')}
         ${toggle('haptics', 'Vibração', 'haptics')}
         <button class="toggle ${reduced ? 'on' : ''}" data-act="reduce-effects" role="switch" aria-checked="${reduced}" aria-describedby="effects-caption" ${systemReduced ? 'disabled' : ''}><span>${actionIcon('motion')} Reduzir efeitos visuais</span><i aria-hidden="true"></i></button>
         <p id="effects-caption" class="muted small">${systemReduced ? 'Ativo pela configuração de acessibilidade do aparelho.' : 'Diminui animações, brilhos e movimentos decorativos, sem alterar as regras.'}</p>
         ${
           // Na versão web, só aparece ligado se o navegador deu permissão de verdade.
           webPushSupported() && st.notify && webPushPermission() !== 'granted'
             ? toggle('notify', 'Notificações', 'bell').replace(' on"', '"').replace('aria-checked="true"', 'aria-checked="false"')
             : toggle('notify', 'Notificações', 'bell')
         }
         ${!isNative && !webPushSupported() ? '<p class="muted small" style="margin:4px 4px 0">Notificações com o jogo fechado: instale o Abismo na tela inicial.</p>' : ''}
         ${webPushSupported() ? `<button class="btn stone small" data-act="push-test" style="margin-top:6px">${actionIcon('bell')} Testar notificação</button>` : ''}
       </section>
       <section class="slab menu-help">
         <h2 class="slab-h">${actionIcon('map')} Como jogar</h2>
         <ul class="howto">
           <li><b>Deslize</b> no tabuleiro para mover o explorador. Continue arrastando para andar mais.</li>
           <li><b>Toque</b> numa célula vizinha para andar até ela.</li>
           <li>Onde há criaturas, bombas ou gêiseres, <b>o tempo corre sozinho</b>: o anel ⏳ no topo mostra o próximo passo do mundo.</li>
           <li>Nas Fases você tem <b>3 desfazer</b> por tentativa. Recomeçar devolve as cargas.</li>
           <li>Uma rocha sozinha não machuca. <b>Duas empilhadas esmagam!</b></li>
           <li><b>3 estrelas</b>: termine dentro da meta de movimentos.</li>
         </ul>
       </section>
       <section class="slab menu-help">
         <h2 class="slab-h">${actionIcon('gear')} Onde fica cada coisa</h2>
         <ul class="howto">
           <li><b>Início</b>: as Fases (uma mecânica nova por vez) e o Modo Infinito.</li>
           <li>${actionIcon('map')} <b>Modos</b>: Puzzle do dia (com o placar), Desafios da semana, Jogar junto e Modo Criativo.</li>
           <li><b>Recompensas</b>: prêmio do dia, missões, medalhas das regiões e conquistas.</li>
           <li><b>Visual</b>: roupas e picaretas.</li>
           <li><b>No alto</b>: seu personagem abre o Perfil; ⚡ a energia; 💎 a Loja; 👥 os amigos; ⚙ estes ajustes.</li>
         </ul>
       </section>
       ${!inGame && canInstall() ? '<button class="btn gold" data-act="install">📲 Instalar na tela inicial</button>' : ''}
       ${inGame ? '' : '<button class="btn danger" data-act="reset">Apagar progresso</button>'}
       <p class="muted center small">ABISMO — Guardiões das Profundezas · v${VERSION}</p>
     </div>`,
    {
      'push-test': (b) => void pushTest(b as HTMLButtonElement),
      'reduce-effects': (b) => {
        if (systemReduced) return;
        setReducedEffects(!getReducedEffects());
        const on = prefersReducedMotion();
        b.classList.toggle('on', on);
        b.setAttribute('aria-checked', String(on));
      },
      toggle: (b) => {
        const k = b.dataset.k as keyof typeof st;
        if (k === 'notify' && webPushSupported() && !b.classList.contains('on')) {
          // Estava desligado na tela (sem permissão): o toque liga de verdade.
          b.classList.add('on');
          b.setAttribute('aria-checked', 'true');
          void turnOnWebPush(b);
          return;
        }
        st[k] = !st[k];
        configureAudio(st.sound, st.music);
        setHaptics(st.haptics);
        persist();
        if (k === 'notify') {
          void (st.notify ? initNotifications().then(scheduleReminders) : scheduleReminders());
          // Versão instalada na tela inicial: notificações pelo servidor (Web Push).
          if (webPushSupported()) {
            if (st.notify) void turnOnWebPush(b);
            else void disableWebPush();
          }
        }
        b.classList.toggle('on', st[k]);
        b.setAttribute('aria-checked', String(st[k]));
      },
      install: () => installSheet(),
      reset: () =>
        openModal(
          `<h2>Apagar progresso?</h2><p>Estrelas, diamantes, roupas e regiões liberadas serão perdidos.</p>
           <div class="row"><button class="btn stone" data-act="no">Cancelar</button><button class="btn danger" data-act="yes">Apagar</button></div>`,
          {
            no: () => closeModal(),
            yes: () => {
              resetSave();
              closeModal();
              home();
            },
          },
        ),
    },
  );
  void fillAccount(el);
}

/** Botão voltar do Android dentro dos menus. */
export function backFromMenus(): boolean {
  if (currentBack) {
    currentBack();
    return true;
  }
  if (current && current.tab !== 'home') {
    home();
    return true;
  }
  return false;
}

export function quitPrompt() {
  openModal(
    `<h2>Sair do jogo?</h2><div class="row"><button class="btn stone" data-act="no">Ficar</button><button class="btn gold" data-act="yes">Sair</button></div>`,
    {
      no: () => closeModal(),
      yes: () => {
        closeModal();
        // Na versão web/instalada o jogo não consegue se fechar sozinho: o próximo voltar fecha.
        if (!exitApp()) toast('Toque em voltar mais uma vez para sair.');
      },
    },
  );
}
