import { CARDS, RARITY, type Rarity } from '../core/cards.ts';
import { MECHANICS } from '../core/mechanics.ts';
import type { RegionId } from '../core/types.ts';
import { boardPreview, minerPreview, pickIcon, relicIcon, type PreviewPose } from '../game/art.ts';
import { configureAudio, setMusicScene, sfx } from '../game/audio.ts';
import { CAMPAIGN, completedIn, levelOpen, previousRegion, refreshUnlocks, starsIn } from '../game/campaign.ts';
import { PICKS, SKINS } from '../game/cosmetics.ts';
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
  claimAchievement,
  claimMission,
  dailyLimit,
  dailyStatus,
  dayKey,
  energyRefillIn,
  fmtTime,
  levelInfo,
  missionClaimable,
  missionProgress,
  missionsPending,
  msToMidnight,
  refillPrice,
  regenEnergy,
  relicsFound,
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
import { exitApp, haptic, setHaptics } from '../game/platform.ts';
import { dailyLevel } from '../game/pool.ts';
import { REGION_ORDER, REGIONS } from '../game/regions.ts';
import { persist, resetSave, save } from '../game/save.ts';
import { $, $$, closeModal, esc, hideScreen, modalOpen, openModal, showScreen, stars, toast } from './dom.ts';
import { animateRewards, gemBurst, gemCounterLocked, holdGemCounter } from './fx.ts';
import { nav } from './nav.ts';

const VERSION = '6.2';
const UI = (n: string) => `assets/ui/${n}`;
const GEM = `<img src="${UI('ico-gem.png')}" alt="💎">`;
const CRYSTAL = `<img src="${UI('event-hex.png')}" alt="🔮">`;
let currentBack: (() => void) | null = null;

type Pt = { x: number; y: number };
/** Centro de um elemento na tela (guardado antes de redesenhar a tela). */
function centerOf(el: Element | null | undefined): Pt | undefined {
  if (!el) return undefined;
  const r = el.getBoundingClientRect();
  return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
}

/** Rosto do explorador atual (mesmo desenho da caverna). */
const myMiner = (size = 160) => minerPreview(save.skin, save.pick, size);

// ---------- Moldura comum: barra superior e navegação ----------

type NavKey = 'shop' | 'relics' | 'home' | 'ach' | 'forge' | '';

function topBar() {
  regenEnergy();
  const x = levelInfo();
  const refill = energyRefillIn();
  return `<header class="topbar">
    <button class="profile" data-act="profile" aria-label="Perfil">
      <span class="avatar"><img class="miner-face" src="${myMiner()}" alt=""></span>
      <span class="profile-info"><b>${esc(save.name || 'Explorador')}</b><small>Nv. ${x.lv}</small><span class="xpbar"><i style="width:${(x.rest / x.need) * 100}%"></i></span></span>
    </button>
    <button class="res" data-act="energy" aria-label="Energia"><img src="${UI('ico-bolt.png')}" alt=""><span data-energy>${save.energy}/${MAX_ENERGY}</span><span class="plus">+</span>${refill ? `<span class="sub" data-refill>${fmtTime(refill)}</span>` : ''}</button>
    <button class="res" data-act="gems" aria-label="Diamantes"><img src="${UI('ico-gem.png')}" alt=""><span data-gems>${save.diamonds}</span><span class="plus">+</span></button>
    <button class="gear" data-act="gear" aria-label="Ajustes"><img src="${UI('ico-gear.png')}" alt=""></button>
  </header>`;
}

function bottomNav(active: NavKey) {
  const ach = achievementsPending();
  const tile = (key: NavKey, img: string, label: string, badge = 0) =>
    `<button class="navtile ${active === key ? 'on' : ''}" data-act="nav-${key}"><img src="${UI(img)}" alt="">${badge ? `<span class="badge-dot">${badge}</span>` : ''}<span>${label}</span></button>`;
  return `<nav class="bottomnav">
    ${tile('shop', 'nav-shop.png', 'Loja')}
    ${tile('relics', 'nav-relics.png', 'Coleção')}
    ${tile('home', 'nav-home.png', 'Início', missionsPending() + (checkinReady() ? 1 : 0))}
    ${tile('ach', 'nav-trophy.png', 'Conquistas', ach)}
    ${tile('forge', 'nav-forge.png', 'Oficina')}
  </nav>`;
}

const shellActions = (): Record<string, (el: HTMLElement) => void> => ({
  profile: () => profileModal(),
  energy: () => energyPage(),
  gems: () => shopPage(),
  gear: () => settings(() => home()),
  'nav-shop': () => shopPage(),
  'nav-relics': () => relicsPage(),
  'nav-home': () => home(),
  'nav-ach': () => achievementsPage(),
  'nav-forge': () => forgePage(),
});

/** Tela com barra superior, conteúdo rolável e navegação inferior. */
function shell(active: NavKey, body: string, actions: Record<string, (el: HTMLElement) => void>, back: (() => void) | null, cls = '') {
  currentBack = back;
  setMusicScene('menu');
  const backBtn = back ? '<button class="page-back" data-act="page-back" aria-label="Voltar">‹</button>' : '';
  const el = showScreen(`${topBar()}${backBtn}<div class="page">${body}</div>${bottomNav(active)}`, { ...shellActions(), 'page-back': () => back?.(), ...actions }, `menu ${cls}`);
  for (const img of el.querySelectorAll('img')) img.decoding = 'async';
  return el;
}

/** Cabeçalho compacto das páginas internas: título e subtítulo (sem arte grande ocupando a tela). */
function pageHeader(title: string, icon: string, sub = '') {
  return `<div class="page-head"><div class="plaque ${title.length > 13 ? 'long' : ''}"><img src="${UI(icon)}" alt=""><span>${title}</span></div>${sub ? `<p class="page-sub">${sub}</p>` : ''}</div>`;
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

// ---------- Energia ----------

/** Executa a ação só se houver energia; senão abre a tela de recarga. */
function withEnergy(fn: () => void) {
  regenEnergy();
  if (save.energy > 0) fn();
  else energyPage(fn);
}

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
     <button class="btn gold big" data-act="ok">COLETAR</button>`,
    {
      ok: () => {
        const from = centerOf(m.querySelector('.gem-reward'));
        closeModal();
        after();
        release();
        if (r.gems) void gemBurst(r.gems, from, { label: false });
      },
    },
    { cls: 'celebrate blocking' },
  );
  animateRewards(m, 300);
}

// ---------- Início ----------

function nextLevel(): { region: RegionId; index: number } {
  for (const r of REGION_ORDER) {
    if (!save.unlocked.includes(r)) continue;
    const i = CAMPAIGN[r].findIndex((l) => !save.stars[l.id]);
    if (i >= 0) return { region: r, index: i };
  }
  const last = [...save.unlocked].pop() ?? 'forest';
  return { region: last, index: CAMPAIGN[last].length - 1 };
}

const bestInfinite = () => Math.max(0, ...REGION_ORDER.map((r) => save.expeditionBest[r] ?? 0));

export function home() {
  if (modalOpen() && !$('#modal').classList.contains('blocking')) closeModal();
  refreshUnlocks();
  if (!save.name) return askName(home);
  const daily = dailyStatus();
  const next = nextLevel();
  const ready = checkinReady();
  const today = CHECKIN[checkinIndex()];
  const specials = specialsAvailable();
  const missions = MISSIONS.map((m) => {
    const p = Math.min(m.goal, missionProgress(m.id));
    const claimed = save.missions.claimed.includes(m.id);
    const can = missionClaimable(m.id);
    return `<div class="mission ${claimed ? 'is-claimed' : ''}">
      <img src="${m.icon}" alt="">
      <div class="mission-text"><b>${m.text}</b><div class="bar ${p >= m.goal ? 'green' : ''}"><i style="width:${(p / m.goal) * 100}%"></i><span>${p}/${m.goal}</span></div></div>
      ${claimed ? '<span class="claimed">✔</span>' : can ? `<button class="btn green small glow" data-act="claim" data-id="${m.id}">${GEM}+${m.reward}</button>` : `<span class="reward-chip">${GEM}+${m.reward}</span>`}
    </div>`;
  }).join('');
  shell(
    'home',
    `<div class="home-hero"><img src="${UI('home-hero.webp')}" alt="ABISMO — Guardiões das Profundezas" fetchpriority="high"></div>
     <div class="page-inner">
       <button class="explore" data-act="explore"><img src="${UI('btn-picks.png')}" alt=""><span class="ex-text"><b>JOGAR</b><small>${REGIONS[next.region].name} · Fase ${next.index + 1}</small></span></button>

       <button class="checkin-row ${ready ? 'ready' : ''}" data-act="checkin">
         <img src="${UI('chest.png')}" alt="">
         <span class="ci-text"><b>Recompensa diária</b><small>${ready ? `Dia ${checkinIndex() + 1} de 7 · ${GEM}${today.gems} ${CRYSTAL}${today.crystals}` : `Próxima em <span data-midnight>${fmtTime(msToMidnight())}</span>`}</small></span>
         ${ready ? '<span class="btn green small glow">Resgatar</span>' : `<span class="ci-streak">🔥 ${checkinDone()}/7</span>`}${eventPending() ? `<span class="badge-dot">${eventPending()}</span>` : ''}
       </button>

       <div class="section-label"><span>Outros modos</span></div>
       <div class="modes">
         <button class="mode m-inf" data-act="infinite"><img src="${UI('mode-map.png')}" alt=""><b>Infinito</b><small>${bestInfinite() ? `Recorde ${bestInfinite()}` : 'Cavernas sem fim'}</small></button>
         <button class="mode m-daily" data-act="daily"><img src="${UI('mode-puzzle.png')}" alt=""><b>Puzzle do dia</b><small>${daily === 'none' ? '1 tentativa' : daily === 'won' ? 'Concluído ✔' : 'Volte amanhã'}</small>${daily === 'none' ? '<span class="badge-dot">!</span>' : ''}</button>
         <button class="mode m-week" data-act="specials"><img src="${UI('event-guardian.png')}" alt=""><b>Desafios</b><small>Da semana</small>${specials ? `<span class="badge-dot">${specials}</span>` : ''}</button>
       </div>

       <section class="panel">
         <div class="panel-title"><img src="${UI('badge-mountain.png')}" alt=""><span class="grow">MISSÕES DIÁRIAS</span><span class="timer">⏱ <span data-midnight>${fmtTime(msToMidnight())}</span></span></div>
         ${missions}
       </section>
     </div>`,
    {
      explore: () => mapPage(),
      infinite: () => infinitePage(),
      specials: () => specialsPage(),
      checkin: () => dailyRewardsPage(),
      daily: () => dailyPage(),
      claim: (el) => {
        const from = centerOf(el);
        const got = claimMission(el.dataset.id as (typeof MISSIONS)[number]['id']);
        if (got) {
          home();
          void gemBurst(got, from);
        }
      },
    },
    null,
    'home-screen',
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
      <span class="ci-label">${state === 'today' ? 'HOJE' : `Dia ${i + 1}`}</span>
      <img src="${UI(big ? 'chest.png' : 'ico-gem.png')}" alt="">
      <b>${GEM}${d.gems}</b>
      <small>${CRYSTAL}${d.crystals}</small>
      ${state === 'done' ? '<span class="ci-check">✔</span>' : ''}
    </div>`;
  }).join('');
  shell(
    '',
    `${pageHeader('RECOMPENSA DIÁRIA', 'chest.png', 'Entre todo dia para ganhar diamantes e <b>Cristais do Abismo</b>.')}
     <div class="page-inner">
       <section class="panel">
         <div class="panel-title"><span class="grow">CHECK-IN · 7 DIAS</span><span class="timer">🔥 ${done}/7</span></div>
         <div class="ci-grid">${days}</div>
         ${
           ready
             ? `<button class="btn gold big glow" data-act="claim" style="margin-top:14px">RESGATAR DIA ${idx + 1}</button>`
             : `<div class="ci-wait">✔ Resgatado hoje · próximo em <b data-midnight>${fmtTime(msToMidnight())}</b></div>`
         }
         <p class="muted small center" style="margin:10px 0 0">Perdeu um dia? A sequência volta para o Dia 1.</p>
       </section>

       <section class="panel">
         <div class="points-row"><img src="${UI('event-hex.png')}" alt=""><div class="grow"><small>Cristais do Abismo${trackCycle() > 1 ? ` · trilha ${trackCycle()}` : ''}</small><b>${pts}</b></div>
           <span class="reward-chip">${next ? `Próximo: ${next.at}` : 'Resgate os prêmios!'}</span></div>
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
         <p class="muted small center" style="margin:10px 0 0">Cristais só vêm do check-in. Ao completar a trilha, ela recomeça.</p>
       </section>
     </div>`,
    {
      claim: () => {
        const got = claimCheckin();
        if (!got) return;
        rewardModal(
          {
            eyebrow: `Check-in · Dia ${got.day}`,
            title: got.day === 7 ? 'Baú da semana!' : 'Recompensa do dia!',
            img: UI(got.day === 7 ? 'chest.png' : 'gem-pile.png'),
            gems: got.gems,
            crystals: got.crystals,
            note: got.day === 7 ? 'Sequência completa! Amanhã começa um novo ciclo.' : `Volte amanhã para o Dia ${got.day + 1}.`,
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
    home,
  );
}

// ---------- Mapa do mundo ----------

/**
 * Áreas do mapa (em % da imagem 941×700). `plate` cobre a placa desenhada na arte
 * com as informações reais; `hit` é a área de toque da região.
 */
const MAP_AREAS: Record<RegionId, { plate: [number, number, number, number]; hit: [number, number, number, number] }> = {
  forest: { plate: [2.9, 23.4, 26.2, 22.4], hit: [0, 0, 52, 50] },
  ice: { plate: [72.3, 25.2, 26.2, 22.4], hit: [48, 0, 52, 50] },
  fire: { plate: [2.9, 74, 26.2, 22.4], hit: [0, 50, 52, 50] },
  crystal: { plate: [72.6, 73.8, 25.8, 22.8], hit: [48, 50, 52, 50] },
};
const REGION_THUMB: Record<RegionId, string> = {
  forest: 'region-forest.webp',
  ice: 'region-ice.webp',
  fire: 'region-fire.webp',
  crystal: 'region-crystal.webp',
};
const EXP_ART: Record<RegionId, string> = {
  forest: 'exp-ruins.webp',
  ice: 'exp-ice.webp',
  fire: 'region-fire.webp',
  crystal: 'exp-crystal.webp',
};
const pct = ([l, t, w, h]: [number, number, number, number]) => `left:${l}%;top:${t}%;width:${w}%;height:${h}%`;

export function mapPage(_focus?: RegionId) {
  refreshUnlocks();
  const here = nextLevel();
  const plates = REGION_ORDER.map((r) => {
    const open = save.unlocked.includes(r);
    const total = CAMPAIGN[r].length;
    const done = completedIn(r);
    const a = MAP_AREAS[r];
    return `<button class="rhit" data-act="region" data-r="${r}" style="${pct(a.hit)}" aria-label="${REGIONS[r].name}"></button>
      <button class="rplate ${open ? '' : 'locked'} ${r === here.region ? 'here' : ''}" data-act="region" data-r="${r}" style="${pct(a.plate)};--accent:${REGIONS[r].accent}">
        ${r === here.region ? `<span class="you-pin"><img src="${myMiner(96)}" alt="Você"></span>` : ''}
        <b>${REGIONS[r].name}</b>
        ${
          open
            ? `<span class="rp-row"><span class="rp-star">★</span>${starsIn(r)}/${total * 3}</span>
               <span class="rp-bar"><i style="width:${(done / total) * 100}%"></i></span>`
            : `<span class="rp-row">🔒 ${GEM}${REGIONS[r].price}</span>`
        }
      </button>`;
  }).join('');
  shell(
    '',
    `<div class="map-head"><b>Mapa do mundo</b><small>Toque numa região para ver as fases</small></div>
     <div class="world">
       <img class="world-bg" src="${UI('map.webp')}" alt="">
       ${plates}
     </div>
     <div class="page-inner map-foot">
       <button class="btn gold big" data-act="continue">▶ ${REGIONS[here.region].name.toUpperCase()} · FASE ${here.index + 1}</button>
       <p class="muted small center" style="margin:0">Conclua fases para liberar a próxima região. Cada região liberada também abre o seu <b style="color:#8ff3ff">Modo Infinito</b>.</p>
     </div>`,
    {
      region: (el) => {
        const r = el.dataset.r as RegionId;
        if (save.unlocked.includes(r)) levels(r);
        else unlockModal(r);
      },
      continue: () => withEnergy(() => nav.playCampaign(here.region, here.index)),
    },
    home,
    'map-screen',
  );
}

function unlockModal(r: RegionId) {
  const def = REGIONS[r];
  const prev = previousRegion(r);
  const prevOpen = !prev || save.unlocked.includes(prev);
  const have = prev ? completedIn(prev) : 0;
  openModal(
    `<div class="unlock-art"><img src="${UI(`medal-${r}.webp`)}" alt=""><i>🔒</i></div>
     <small class="eyebrow">Região bloqueada</small><h2>${def.name}</h2>
     <p>${def.pitch}</p>
     ${
       prevOpen
         ? `<div class="unlock-req"><span>Conclua <b>${def.unlockAfter} fases</b> em ${prev ? REGIONS[prev].name : ''}</span><div class="bar"><i style="width:${Math.min(100, (have / def.unlockAfter) * 100)}%"></i><span>${have}/${def.unlockAfter}</span></div></div>
            <p class="muted small" style="margin:10px 0 4px">ou libere agora:</p>`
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
        sfx('win');
        haptic('success');
        toast(`🔓 ${def.name} liberada!`);
        levels(r);
      },
    },
  );
}

// ---------- Fases da campanha ----------

export function levels(region: RegionId = 'forest') {
  if (!save.unlocked.includes(region)) return mapPage(region);
  const def = REGIONS[region];
  const list = CAMPAIGN[region];
  const current = list.findIndex((l) => !save.stars[l.id]);
  shell(
    '',
    `<div class="region-banner" style="--accent:${def.accent}"><img src="${UI(REGION_THUMB[region])}" alt=""><div><small>CAMPANHA · ${def.biome.toUpperCase()}</small><b>${def.name}</b><span>★ ${starsIn(region)}/${list.length * 3} · ${completedIn(region)}/${list.length} fases</span></div></div>
     <div class="page-inner">
       <div class="level-grid">${list
         .map((l, i) => {
           const ok = levelOpen(region, i);
           const st = save.stars[l.id] ?? 0;
           return `<button class="level ${ok ? '' : 'locked'} ${st ? 'done' : ''} ${i === current ? 'current' : ''}" data-act="play" data-i="${i}" ${ok ? '' : 'disabled'} aria-label="Fase ${i + 1}: ${esc(l.name)}">
             ${l.intro?.length && ok ? '<span class="tag">NOVO</span>' : ''}<b>${ok ? i + 1 : '🔒'}</b><span class="lv-stars">${stars(st)}</span></button>`;
         })
         .join('')}</div>
       <p class="muted small center" style="margin:0">Termine dentro da meta de movimentos para ganhar 3 estrelas.</p>
     </div>`,
    {
      play: (b) => withEnergy(() => nav.playCampaign(region, Number(b.dataset.i))),
    },
    () => mapPage(region),
  );
}

// ---------- Modo Infinito ----------

function infinitePage() {
  shell(
    '',
    `${pageHeader('MODO INFINITO', 'mode-map.png', 'Cavernas geradas sem fim. Até onde você consegue descer?')}
     <div class="page-inner">
       <section class="panel how">
         <div class="how-row"><span>❤</span><p><b>3 vidas</b> por descida. Cada derrota custa 1 ⚡.</p></div>
         <div class="how-row"><span>🃏</span><p>Escolha uma <b>carta de poder</b> a cada 3 cavernas.</p></div>
         <div class="how-row"><span>💎</span><p>Diamantes e <b>relíquias</b> a cada caverna. Bata seu recorde!</p></div>
         <div class="how-row"><span>🗺</span><p>Cada região liberada na campanha abre seu Infinito.</p></div>
       </section>
       ${REGION_ORDER.map((r) => {
         const ok = save.unlocked.includes(r);
         return `<button class="exp-card ${ok ? '' : 'locked'}" data-act="go" data-r="${r}"><img src="${UI(EXP_ART[r])}" alt=""><span class="info"><b>${REGIONS[r].name}</b><small>${ok ? `🏆 Recorde: caverna ${save.expeditionBest[r] ?? 0}` : '🔒 Libere na campanha'}</small></span>${ok ? '<span class="go">▶</span>' : ''}</button>`;
       }).join('')}
     </div>`,
    {
      go: (el) => {
        const r = el.dataset.r as RegionId;
        if (!save.unlocked.includes(r)) return unlockModal(r);
        withEnergy(() => nav.playExpedition(r));
      },
    },
    home,
  );
}

// ---------- Puzzle diário ----------

function dailyPage() {
  const status = dailyStatus();
  const level = dailyLevel(dayKey());
  const limit = dailyLimit(level.par ?? 30);
  const preview = boardPreview(level.rows, level.region, 22);
  shell(
    '',
    `${pageHeader('PUZZLE DO DIA', 'mode-puzzle.png', `Uma caverna difícil, igual para todos · ${REGIONS[level.region].name}`)}
     <div class="page-inner">
       <section class="panel">
         <div class="daily-board">
           <div class="pv"><img class="preview-img ${status === 'none' ? 'hidden-board' : ''}" src="${preview}" alt="Prévia da caverna">${status === 'none' ? '<span>🔒<br>Revelado ao<br>iniciar</span>' : ''}</div>
           <div>
             <div class="rule-chip"><img src="${UI('ico-gem.png')}" alt=""><div><small>Entrada</small><b>${DAILY_ENTRY} diamantes</b></div></div>
             <div class="rule-chip"><img src="${UI('chest.png')}" alt=""><div><small>Prêmio</small><b>${DAILY_REWARD} diamantes</b></div></div>
             <div class="rule-chip"><span class="ic">⇄</span><div><small>Limite</small><b>${limit} gestos</b></div></div>
           </div>
         </div>
         <ul class="rules-list">
           <li>1 tentativa por dia.</li>
           <li>Todo gesto conta, até os bloqueados.</li>
           <li>Sem desfazer, sem dicas e sem cartas.</li>
         </ul>
       </section>
       ${
         status === 'none'
           ? `<button class="btn gold big" data-act="start">▶ INICIAR · ${GEM} ${DAILY_ENTRY}</button>`
           : `<div class="panel center"><b style="font-family:var(--display);font-size:20px;color:${status === 'won' ? '#5fd35a' : '#ff8a80'}">${status === 'won' ? '✔ Desafio vencido hoje!' : '✖ Tentativa usada hoje'}</b><p class="muted" style="margin:6px 0 0">Novo puzzle em <span data-midnight>${fmtTime(msToMidnight())}</span></p></div>`
       }
     </div>`,
    {
      start: () => {
        if (save.diamonds < DAILY_ENTRY) return notEnoughGems();
        openModal(
          `<h2>Iniciar desafio?</h2><p>Custa <b>${DAILY_ENTRY} 💎</b> e você só tem <b>1 tentativa</b> hoje.</p>
           <div class="row"><button class="btn stone" data-act="no">Voltar</button><button class="btn gold" data-act="yes">Começar</button></div>`,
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
    home,
  );
}

// ---------- Desafios da semana ----------

function bars(n: number) {
  return `<span class="bars">${[4, 7, 10, 12].map((h, i) => `<i class="${i < n ? 'on' : ''}" style="height:${h}px"></i>`).join('')}</span>`;
}

function specialsPage() {
  const week = weekInfo();
  shell(
    '',
    `${pageHeader('DESAFIOS DA SEMANA', 'event-guardian.png', `3 câmaras seguidas com regras especiais · novas em ${fmtTime(week.endsIn)}`)}
     <div class="page-inner">
       ${SPECIALS.map((sp) => {
         const open = save.unlocked.includes(sp.region);
         const st = specialStatus(sp.id);
         const action = !open
           ? `<span class="sp-status muted">🔒 Libere ${REGIONS[sp.region].name}</span>`
           : st === 'won'
             ? '<span class="sp-status" style="color:#5fd35a">✔ Vencido hoje</span>'
             : st === 'lost'
               ? '<span class="sp-status" style="color:#ff8a80">✖ Tentativa usada</span>'
               : `<button class="btn gold small" data-act="sp" data-id="${sp.id}">▶ ${GEM} ${sp.entry}</button>`;
         return `<article class="special ${open ? '' : 'locked'}">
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
             <li>${sp.undo ? 'Desfazer liberado (inclusive depois de morrer).' : 'Sem desfazer: morrer encerra o desafio.'}</li>
             <li>${sp.limit ? `Limite de movimentos por câmara (ex.: ${specialLimit(chambers[0].par ?? 20)} na primeira).` : 'Sem limite de movimentos.'}</li>
             <li>Vitória: <b>${sp.reward} 💎</b> e XP.</li>
           </ul>
           <div class="row"><button class="btn stone" data-act="no">Voltar</button><button class="btn gold" data-act="yes">Entrar · ${GEM} ${sp.entry}</button></div>`,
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
    home,
  );
}

// ---------- Loja e energia ----------

const PACKS: [number, string, number][] = [
  [60, 'R$ 4,90', 0.62],
  [150, 'R$ 9,90', 0.78],
  [350, 'R$ 19,90', 0.9],
  [800, 'R$ 39,90', 1],
];

export function shopPage() {
  shell(
    'shop',
    `${pageHeader('LOJA', 'nav-shop.png')}
     <div class="page-inner">
       <section class="panel">
         <div class="panel-title"><img src="${UI('ico-gem.png')}" alt=""><span class="grow">DIAMANTES</span></div>
         <div class="packs">${PACKS.map(
           ([n, price, s], i) => `<div class="pack ${i === 3 ? 'best' : ''}">${i === 2 ? '<span class="flag">POPULAR</span>' : i === 3 ? '<span class="flag">MELHOR VALOR</span>' : ''}
             <img src="${UI('gem-pile.png')}" alt="" style="transform:scale(${s})"><b>${n} 💎</b><button class="btn gold small" data-act="buy" data-n="${n}">${price}</button></div>`,
         ).join('')}</div>
       </section>
       <section class="panel">
         <div class="panel-title"><img src="${UI('ico-bolt.png')}" alt=""><span class="grow">ENERGIA</span><span class="reward-chip">⚡ ${save.energy}/${MAX_ENERGY}</span></div>
         <button class="btn gold" data-act="energy" style="width:100%">Recarregar energia</button>
       </section>
       <div class="dev-note">MODO DE DESENVOLVIMENTO · Os pacotes são creditados de graça para testar a economia. Nenhuma cobrança é feita.</div>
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
    home,
  );
}

export function energyPage(next?: () => void) {
  regenEnergy();
  const full = save.energy >= MAX_ENERGY;
  const empty = save.energy <= 0;
  const price = refillPrice();
  shell(
    '',
    `${pageHeader('ENERGIA', 'ico-bolt.png')}
     <div class="page-inner">
       <section class="panel center">
         <div class="energy-orb ${empty ? 'empty' : ''}"><img src="${UI('ico-bolt.png')}" alt=""></div>
         <div class="big-num">${save.energy}<span style="font-size:24px;color:#a9b8cf"> / ${MAX_ENERGY}</span></div>
         <div class="cells">${Array.from({ length: MAX_ENERGY }, (_, i) => `<i class="${i < save.energy ? 'on' : ''}"></i>`).join('')}</div>
         <p>${full ? 'Energia cheia. Pronto para explorar!' : empty ? `Recarga gratuita completa em <b data-refill>${fmtTime(energyRefillIn())}</b>` : 'Cada derrota consome 1 de energia.'}</p>
         <button class="btn gold" data-act="refill" style="width:100%;margin-top:8px" ${full ? 'disabled' : ''}>RECARREGAR · ${GEM} ${price}</button>
         <p class="muted small">O preço dobra a cada recarga paga no mesmo dia. Com energia zerada, a recarga gratuita leva 30 minutos.</p>
         ${next && !empty ? '<button class="btn green" data-act="go" style="width:100%;margin-top:6px">CONTINUAR</button>' : ''}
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
    home,
  );
}

// ---------- Oficina ----------

const POSE_LABELS: [PreviewPose, string][] = [
  ['front', 'Frente'],
  ['side', 'Andando'],
  ['dig', 'Cavando'],
  ['back', 'Costas'],
];

function forgePage(tab: 'skins' | 'picks' = 'skins', selected?: string, pose: PreviewPose = 'front') {
  const isSkin = tab === 'skins';
  const items = isSkin ? SKINS : PICKS;
  const owned = isSkin ? save.skins : save.picks;
  const equipped = isSkin ? save.skin : save.pick;
  const sel = items.find((i) => i.id === (selected ?? equipped)) ?? items[0];
  const has = owned.includes(sel.id);
  const skinId = isSkin ? sel.id : save.skin;
  const pickId = isSkin ? save.pick : sel.id;
  const rc = RARITY[sel.rarity].color;
  const el = shell(
    'forge',
    `${pageHeader('OFICINA', 'nav-forge.png')}
     <div class="page-inner">
       <section class="panel forge">
         <button class="stage" data-act="poke" style="--rc:${rc}" aria-label="Ver o explorador cavando">
           <span class="stage-glow"></span><span class="pedestal"></span>
           <img class="hero-miner" src="${minerPreview(skinId, pickId, 384, pose)}" alt="${esc(sel.name)}">
         </button>
         <div class="poses">${POSE_LABELS.map(([p, label]) => `<button class="pose ${p === pose ? 'on' : ''}" data-act="pose" data-p="${p}"><img src="${minerPreview(skinId, pickId, 96, p)}" alt=""><span>${label}</span></button>`).join('')}</div>
         <div class="forge-info">
           <span class="ribbon" style="--rc:${rc}">${RARITY[sel.rarity].name}</span>
           <h2>${sel.name}</h2>
           <p>${isSkin ? (sel as (typeof SKINS)[number]).desc : 'Muda a picareta do explorador nas cavernas.'}</p>
           ${
             equipped === sel.id
               ? '<button class="btn stone" disabled>✔ EQUIPADO</button>'
               : has
                 ? '<button class="btn gold" data-act="equip">EQUIPAR</button>'
                 : `<button class="btn gold" data-act="buy">COMPRAR · ${GEM} ${sel.price}</button>`
           }
         </div>
       </section>
       <div class="tabs"><button class="tab ${isSkin ? 'on' : ''}" data-act="tab" data-t="skins">👕 Roupas</button><button class="tab ${isSkin ? '' : 'on'}" data-act="tab" data-t="picks">⛏ Picaretas</button></div>
       <div class="item-grid">${items
         .map(
           (it) => `<button class="item ${it.id === sel.id ? 'sel' : ''} ${owned.includes(it.id) ? '' : 'not-owned'}" data-act="sel" data-id="${it.id}" style="--rc:${RARITY[it.rarity].color}">
             <span class="art"><img src="${isSkin ? minerPreview(it.id, save.pick, 192) : pickIcon(it.id, 160)}" alt=""></span>
             ${equipped === it.id ? '<span class="check">✔</span>' : owned.includes(it.id) ? '' : `<span class="price">${GEM}${it.price}</span>`}
             <b>${it.name}</b><span class="ribbon">${equipped === it.id ? 'Equipado' : RARITY[it.rarity].name}</span></button>`,
         )
         .join('')}</div>
       <p class="center muted small" style="margin:0">É exatamente assim que o explorador aparece nas cavernas.</p>
     </div>`,
    {
      tab: (b) => forgePage(b.dataset.t as 'skins' | 'picks'),
      sel: (b) => forgePage(tab, b.dataset.id, pose),
      pose: (b) => {
        const p = b.dataset.p as PreviewPose;
        $<HTMLImageElement>('.hero-miner', el).src = minerPreview(skinId, pickId, 384, p);
        for (const x of $$('.pose', el)) x.classList.toggle('on', x === b);
        pose = p;
      },
      poke: (b) => {
        const img = $<HTMLImageElement>('.hero-miner', b);
        img.src = minerPreview(skinId, pickId, 384, 'dig');
        b.classList.remove('hit');
        void b.offsetWidth;
        b.classList.add('hit');
        sfx('dig');
        haptic('light');
        setTimeout(() => (img.src = minerPreview(skinId, pickId, 384, pose)), 260);
      },
      equip: () => {
        if (isSkin) save.skin = sel.id;
        else save.pick = sel.id;
        persist();
        sfx('key');
        haptic('medium');
        forgePage(tab, sel.id, pose);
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
        forgePage(tab, sel.id, pose);
        toast(`${sel.name} equipado!`);
      },
    },
    home,
  );
}

// ---------- Conquistas ----------

type AchTab = 'all' | Achievement['group'];

function achievementsPage(tab: AchTab = 'all') {
  const list = ACHIEVEMENTS.filter((a) => tab === 'all' || a.group === tab || (tab === 'mestre' && a.group === 'colecao')).sort((a, b) => {
    const rank = (x: Achievement) => (achievementClaimable(x) ? 0 : save.achievements.includes(x.id) ? 2 : 1);
    return rank(a) - rank(b);
  });
  const count = (g: AchTab) => {
    const l = ACHIEVEMENTS.filter((a) => g === 'all' || a.group === g || (g === 'mestre' && a.group === 'colecao'));
    return `${l.filter((a) => save.achievements.includes(a.id)).length}/${l.length}`;
  };
  shell(
    'ach',
    `${pageHeader('CONQUISTAS', 'nav-trophy.png')}
     <div class="page-inner">
       <section class="panel points"><img src="${UI('ins-1.png')}" alt=""><small>Pontos de<br>conquistas</small><b>${achievementPoints().toLocaleString('pt-BR')}</b></section>
       <div class="tabs">
         <button class="tab ${tab === 'all' ? 'on' : ''}" data-act="tab" data-t="all">Todas<br>${count('all')}</button>
         <button class="tab ${tab === 'campanha' ? 'on' : ''}" data-act="tab" data-t="campanha">Campanha<br>${count('campanha')}</button>
         <button class="tab ${tab === 'expedicao' ? 'on' : ''}" data-act="tab" data-t="expedicao">Infinito<br>${count('expedicao')}</button>
         <button class="tab ${tab === 'colecao' || tab === 'mestre' ? 'on' : ''}" data-act="tab" data-t="mestre">Mestre<br>${count('mestre')}</button>
       </div>
       ${list
         .map((a) => {
           const p = Math.min(a.goal, a.progress());
           const claimed = save.achievements.includes(a.id);
           const can = achievementClaimable(a);
           return `<div class="ach ${achievementDone(a) ? '' : 'locked'}">
             <img src="${a.badge}" alt="">
             <div class="ach-text"><b>${a.title}</b><small>${a.desc}</small><div class="bar ${p >= a.goal ? 'green' : ''}"><i style="width:${(p / a.goal) * 100}%"></i><span>${p}/${a.goal}</span></div></div>
             <div class="ach-side">
               ${claimed ? '<span class="done-mark"><i>✔</i></span>' : can ? `<button class="btn gold small glow" data-act="claim" data-id="${a.id}">${GEM}+${a.reward}</button>` : `<span class="reward-chip">${GEM}${a.reward}</span>`}
             </div>
           </div>`;
         })
         .join('')}
     </div>`,
    {
      tab: (el) => achievementsPage(el.dataset.t as AchTab),
      claim: (el) => {
        const a = ACHIEVEMENTS.find((x) => x.id === el.dataset.id)!;
        const from = centerOf(el);
        const got = claimAchievement(a);
        if (got) {
          achievementsPage(tab);
          void gemBurst(got, from);
        }
      },
    },
    home,
  );
}

// ---------- Coleção: relíquias, cartas e guia ----------

const relicArt = new Map<string, string>();
function relicImg(id: string) {
  if (!relicArt.has(id)) relicArt.set(id, relicIcon(RELICS.find((r) => r.id === id)!.colors));
  return relicArt.get(id)!;
}

const RELIC_RARITY: Record<string, Rarity> = { common: 'common', rare: 'rare', epic: 'epic' };

function relicsPage(tab: 'relics' | 'cards' | 'mech' = 'relics') {
  let body = '';
  if (tab === 'relics') {
    body = REGION_ORDER.map((r) => {
      const list = RELICS.filter((x) => x.region === r);
      const got = list.filter((x) => save.relics[x.id]).length;
      return `<section class="panel">
        <div class="region-head"><img src="${UI(REGION_THUMB[r])}" alt=""><b>${REGIONS[r].name}</b><span>${got}/3</span></div>
        <div class="relic-row">${list
          .map((x) => {
            const n = save.relics[x.id] ?? 0;
            const rc = RARITY[RELIC_RARITY[x.rarity]].color;
            return `<div class="relic ${n ? '' : 'missing'}" style="--rc:${rc}"><img src="${relicImg(x.id)}" alt=""><b>${n ? x.name : '???'}</b><small>${RARITY[RELIC_RARITY[x.rarity]].name}${n > 1 ? ` · ×${n}` : ''}</small></div>`;
          })
          .join('')}</div>
      </section>`;
    }).join('');
    body = `<p class="center muted" style="margin:0">Relíquias aparecem no <b style="color:#ffd56a">Modo Infinito</b>. Coleção de uma região completa: +25 💎. Repetidas: +2 💎.</p>
      <section class="panel points"><img src="${UI('badge-crystal.png')}" alt=""><small>Relíquias<br>encontradas</small><b>${relicsFound()}/${RELICS.length}</b></section>${body}`;
  } else if (tab === 'cards') {
    const order: Rarity[] = ['common', 'rare', 'epic', 'legendary'];
    body = `<p class="center muted" style="margin:0">Cartas de poder do Modo Infinito: <b style="color:#ffd56a">${save.cardsFound.length}/${CARDS.length}</b></p>` +
      order
        .map(
          (r) => `<section class="panel"><div class="panel-title" style="color:${RARITY[r].color}">${RARITY[r].name.toUpperCase()}</div>
          <div class="codex-grid">${CARDS.filter((c) => c.rarity === r)
            .map((c) => {
              const known = save.cardsFound.includes(c.id);
              return `<div class="card static ${c.rarity} ${known ? '' : 'unknown'}" style="--rc:${RARITY[c.rarity].color}"><span class="card-inner"><span class="card-front">
                <span class="card-rarity">${RARITY[c.rarity].name}</span><span class="card-icon">${known ? c.icon : '?'}</span>
                <b class="card-name">${known ? esc(c.name) : '???'}</b><span class="card-desc">${known ? esc(c.desc) : 'Encontre no Modo Infinito.'}</span>
              </span></span></div>`;
            })
            .join('')}</div></section>`,
        )
        .join('');
  } else {
    const seen = Object.entries(MECHANICS).filter(([k]) => save.seenMechanics.includes(k));
    body = `<section class="panel">${seen.map(([, m]) => `<div class="mech"><span class="mech-icon">${m.icon}</span><div><b>${m.name}</b><p>${m.desc}</p></div></div>`).join('') || '<p class="center muted">Jogue a campanha para descobrir mecânicas.</p>'}</section>`;
  }
  shell(
    'relics',
    `${pageHeader('COLEÇÃO', 'nav-relics.png')}
     <div class="page-inner">
       <div class="tabs">
         <button class="tab ${tab === 'relics' ? 'on' : ''}" data-act="tab" data-t="relics">Relíquias</button>
         <button class="tab ${tab === 'cards' ? 'on' : ''}" data-act="tab" data-t="cards">Cartas</button>
         <button class="tab ${tab === 'mech' ? 'on' : ''}" data-act="tab" data-t="mech">Guia</button>
       </div>
       ${body}
     </div>`,
    { tab: (el) => relicsPage(el.dataset.t as 'relics' | 'cards' | 'mech') },
    home,
  );
}

export function codex() {
  relicsPage('cards');
}

// ---------- Perfil ----------

function askName(then: () => void) {
  showScreen(`<div class="home-hero"><img src="${UI('home-hero.webp')}" alt=""></div>`, {}, 'menu');
  const m = openModal(
    `<small class="eyebrow">Bem-vindo ao Abismo</small><h2>Como devemos chamar você?</h2>
     <p>Seu nome aparece no perfil do explorador.</p>
     <input class="name-input" id="name-input" maxlength="16" placeholder="Explorador" autocomplete="off" enterkeyhint="done">
     <button class="btn gold" data-act="ok" style="width:100%;margin-top:14px">COMEÇAR AVENTURA</button>`,
    {
      ok: () => {
        const v = ($('#name-input', m) as HTMLInputElement).value.trim().slice(0, 16);
        save.name = v || 'Explorador';
        persist();
        closeModal();
        then();
      },
    },
    { cls: 'blocking' },
  );
  setTimeout(() => ($('#name-input', m) as HTMLInputElement)?.focus(), 250);
}

function profileModal() {
  const x = levelInfo();
  const total = REGION_ORDER.reduce((a, r) => a + starsIn(r), 0);
  const m = openModal(
    `<div class="profile-miner"><img src="${myMiner(256)}" alt=""></div>
     <h2>${esc(save.name || 'Explorador')}</h2>
     <p><b style="color:#ffd56a">Nível ${x.lv}</b> · ${x.rest}/${x.need} XP</p>
     <div class="bar" style="margin:8px 0 14px"><i style="width:${(x.rest / x.need) * 100}%"></i></div>
     <div class="stat-grid">
       <div class="rule-chip"><span class="ic">★</span><div><small>Estrelas</small><b>${total}</b></div></div>
       <div class="rule-chip"><span class="ic">⛏</span><div><small>Cavernas</small><b>${save.stats.caves}</b></div></div>
       <div class="rule-chip"><img src="${UI('ico-gem.png')}" alt=""><div><small>Diamantes</small><b>${save.stats.gems}</b></div></div>
       <div class="rule-chip"><span class="ic">🧩</span><div><small>Puzzles</small><b>${save.dailyWins}</b></div></div>
     </div>
     <input class="name-input" id="name-edit" maxlength="16" value="${esc(save.name)}" enterkeyhint="done">
     <div class="row"><button class="btn stone" data-act="close">Fechar</button><button class="btn gold" data-act="save">Salvar nome</button></div>`,
    {
      close: () => closeModal(),
      save: () => {
        const v = ($('#name-edit', m) as HTMLInputElement).value.trim().slice(0, 16);
        if (v) save.name = v;
        persist();
        closeModal();
        home();
      },
    },
  );
}

// ---------- Ajustes ----------

export function settings(back: () => void, inGame = false) {
  const st = save.settings;
  const toggle = (k: keyof typeof st, label: string, icon: string) =>
    `<button class="toggle ${st[k] ? 'on' : ''}" data-act="toggle" data-k="${k}" role="switch" aria-checked="${st[k]}"><span>${icon} ${label}</span><i></i></button>`;
  shell(
    '',
    `${pageHeader('AJUSTES', 'ico-gear.png')}
     <div class="page-inner">
       ${toggle('sound', 'Efeitos sonoros', '🔊')}
       ${toggle('music', 'Música', '🎵')}
       ${toggle('haptics', 'Vibração', '📳')}
       <section class="panel">
         <div class="panel-title">COMO JOGAR</div>
         <ul class="howto">
           <li><b>Deslize</b> no tabuleiro para mover um bloco. Continue arrastando para andar mais.</li>
           <li><b>Toque</b> numa célula vizinha para andar até ela; toque no explorador para esperar.</li>
           <li>Uma rocha sozinha não machuca. <b>Duas empilhadas esmagam!</b></li>
           <li><b>3 estrelas</b>: termine com o número de movimentos da meta.</li>
         </ul>
       </section>
       <section class="panel">
         <div class="panel-title">MODOS DE JOGO</div>
         <ul class="howto">
           <li><b>Campanha</b> (botão Jogar): fases fixas em 4 regiões, com estrelas. Concluir fases libera a próxima região.</li>
           <li><b>Infinito</b>: cavernas geradas sem fim nas regiões liberadas, com vidas, cartas e relíquias.</li>
           <li><b>Puzzle do dia</b> e <b>Desafios da semana</b>: provas especiais com prêmio em diamantes.</li>
           <li><b>Recompensa diária</b>: entre todo dia para ganhar diamantes e Cristais do Abismo.</li>
         </ul>
       </section>
       <button class="btn danger" data-act="reset">Apagar progresso</button>
       <p class="muted center small">ABISMO — Guardiões das Profundezas · v${VERSION}</p>
     </div>`,
    {
      toggle: (b) => {
        const k = b.dataset.k as keyof typeof st;
        st[k] = !st[k];
        configureAudio(st.sound, st.music);
        setHaptics(st.haptics);
        persist();
        b.classList.toggle('on', st[k]);
        b.setAttribute('aria-checked', String(st[k]));
      },
      reset: () =>
        openModal(
          `<h2>Apagar progresso?</h2><p>Estrelas, diamantes, skins e regiões liberadas serão perdidos.</p>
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
    () => {
      hideScreen();
      back();
    },
    inGame ? 'no-nav' : '',
  );
}

/** Botão voltar do Android dentro dos menus. */
export function backFromMenus(): boolean {
  if (currentBack) {
    const b = currentBack;
    b();
    return true;
  }
  return false;
}

export function quitPrompt() {
  openModal(
    `<h2>Sair do jogo?</h2><div class="row"><button class="btn stone" data-act="no">Ficar</button><button class="btn gold" data-act="yes">Sair</button></div>`,
    { no: () => closeModal(), yes: () => exitApp() },
  );
}

