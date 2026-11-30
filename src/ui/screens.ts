import { CARDS, RARITY, type Rarity } from '../core/cards.ts';
import { MECHANICS } from '../core/mechanics.ts';
import type { RegionId } from '../core/types.ts';
import { boardPreview, minerPreview, relicIcon } from '../game/art.ts';
import { configureAudio, setMusicScene, sfx } from '../game/audio.ts';
import { CAMPAIGN, completedIn, levelOpen, previousRegion, refreshUnlocks, starsIn } from '../game/campaign.ts';
import { PICKS, SKINS, skinById } from '../game/cosmetics.ts';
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
  chestReady,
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
  openChest,
  refillPrice,
  regenEnergy,
  relicsFound,
  type Achievement,
} from '../game/meta.ts';
import {
  addEventPoints,
  claimEventReward,
  EVENT_TRACK,
  eventClaimable,
  eventInfo,
  eventPending,
  eventPoints,
  SPECIALS,
  specialChambers,
  specialLimit,
  specialStatus,
  specialsAvailable,
  weekInfo,
} from '../game/events.ts';
import { exitApp, setHaptics } from '../game/platform.ts';
import { dailyLevel } from '../game/pool.ts';
import { REGION_ORDER, REGIONS } from '../game/regions.ts';
import { persist, resetSave, save } from '../game/save.ts';
import { $, $$, closeModal, esc, hideScreen, modalOpen, openModal, showScreen, stars, toast } from './dom.ts';
import { nav } from './nav.ts';

const VERSION = '6.1';
const UI = (n: string) => `assets/ui/${n}`;
const GEM = `<img src="${UI('ico-gem.png')}" alt="💎">`;
let currentBack: (() => void) | null = null;

// ---------- Moldura comum: barra superior e navegação ----------

type NavKey = 'shop' | 'relics' | 'home' | 'ach' | 'forge' | '';

function topBar() {
  regenEnergy();
  const x = levelInfo();
  const skin = skinById(save.skin);
  const refill = energyRefillIn();
  return `<header class="topbar">
    <button class="profile" data-act="profile" aria-label="Perfil">
      <span class="avatar"><img src="${skin.art}" alt=""></span>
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
    ${tile('relics', 'nav-relics.png', 'Relíquias')}
    ${tile('home', 'nav-home.png', 'Início', missionsPending())}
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
  return el;
}

function pageHeader(title: string, icon: string, art = 'home-hero.webp') {
  return `<div class="header-art"><img src="${UI(art)}" alt=""></div><div class="plaque"><img src="${UI(icon)}" alt=""><span>${title}</span></div>`;
}

export function refreshTop() {
  regenEnergy();
  for (const el of $$('[data-gems]')) el.textContent = String(save.diamonds);
  for (const el of $$('[data-energy]')) el.textContent = `${save.energy}/${MAX_ENERGY}`;
  const refill = energyRefillIn();
  for (const el of $$('[data-refill]')) el.textContent = refill ? fmtTime(refill) : '';
}

// Relógios ao vivo (energia, missões, puzzle diário).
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

export function home() {
  if (modalOpen() && !$('#modal').classList.contains('blocking')) closeModal();
  refreshUnlocks();
  if (!save.name) return askName(home);
  const daily = dailyStatus();
  const missions = MISSIONS.map((m) => {
    const p = Math.min(m.goal, missionProgress(m.id));
    const claimed = save.missions.claimed.includes(m.id);
    const can = missionClaimable(m.id);
    return `<div class="mission">
      <img src="${m.icon}" alt="">
      <div class="mission-text"><b>${m.text}</b><div class="bar ${p >= m.goal ? 'green' : ''}"><i style="width:${(p / m.goal) * 100}%"></i><span>${p}/${m.goal}</span></div></div>
      <div class="mission-side">
        <span class="reward-chip">${GEM}+${m.reward}</span>
        ${claimed ? '<span class="claimed">✔ Resgatado</span>' : can ? `<button class="btn green small" data-act="claim" data-id="${m.id}">Resgatar</button>` : ''}
      </div>
    </div>`;
  }).join('');
  shell(
    'home',
    `<div class="home-hero"><img src="${UI('home-hero.webp')}" alt="ABISMO — Guardiões das Profundezas"></div>
     <div class="page-inner">
       <button class="explore" data-act="explore"><img src="${UI('btn-picks.png')}" alt=""><span class="ex-text"><b>EXPLORAR</b><small>MAPA DO MUNDO</small></span></button>
       <div class="modes">
         <button class="mode m-exp" data-act="specials"><img src="${UI('mode-map.png')}" alt=""><b>Expedições especiais</b><small>3 câmaras</small>${specialsAvailable() ? `<span class="badge-dot">${specialsAvailable()}</span>` : ''}</button>
         <button class="mode m-daily" data-act="daily"><img src="${UI('mode-puzzle.png')}" alt=""><b>Puzzle diário</b><small>${daily === 'none' ? '1 tentativa' : daily === 'won' ? 'Concluído ✔' : 'Volte amanhã'}</small>${daily === 'none' ? '<span class="badge-dot">!</span>' : ''}</button>
         <button class="mode m-event" data-act="events"><img src="${UI('mode-chest.png')}" alt=""><b>Eventos</b><small>Tempo limitado</small>${eventPending() ? `<span class="badge-dot">${eventPending()}</span>` : ''}</button>
       </div>
       <section class="panel">
         <div class="panel-title"><img src="${UI('badge-mountain.png')}" alt=""><span class="grow">MISSÕES DIÁRIAS</span><span class="timer">⏱ <span data-midnight>${fmtTime(msToMidnight())}</span></span></div>
         <button class="chest-row" data-act="chest"><img src="${UI('chest.png')}" alt=""><span>Baú diário<small>${chestReady() ? 'Pronto para abrir!' : `Novo baú em <span data-midnight>${fmtTime(msToMidnight())}</span>`}</small></span>${chestReady() ? '<span class="btn green small">Abrir</span>' : ''}</button>
         ${missions}
       </section>
     </div>`,
    {
      explore: () => mapPage(nextLevel().region),
      specials: () => specialsPage(),
      events: () => eventsPage(),
      daily: () => dailyPage(),
      chest: () => chestModal(),
      claim: (el) => {
        const got = claimMission(el.dataset.id as (typeof MISSIONS)[number]['id']);
        if (got) {
          addEventPoints(1);
          sfx('rare');
          toast(`+${got} 💎`);
          home();
        }
      },
    },
    null,
  );
}

function chestModal() {
  if (!chestReady()) {
    toast(`Novo baú em ${fmtTime(msToMidnight())}`);
    return;
  }
  const got = openChest();
  sfx('rare');
  openModal(
    `<small class="eyebrow">Baú diário</small><img class="chest-img" src="${UI('chest.png')}" alt=""><h2>Você ganhou!</h2>
     <div class="reward">${GEM} +${got}</div><p class="muted small">Volte amanhã para outro baú.</p>
     <button class="btn gold" data-act="ok" style="width:100%;margin-top:12px">Coletar</button>`,
    {
      ok: () => {
        closeModal();
        home();
      },
    },
  );
}

// ---------- Mapa do mundo ----------

/** Centro de cada parada no mapa de jornada (viewBox 400×760). A trilha desce para o Abismo. */
const MAP_STOPS: Record<RegionId, [number, number]> = {
  forest: [112, 112],
  ice: [288, 292],
  fire: [112, 472],
  crystal: [288, 652],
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
const DIFFICULTY: Record<RegionId, number> = { forest: 1, ice: 2, fire: 3, crystal: 4 };
/** Trilha entre duas paradas (curva suave). */
function trail(a: [number, number], b: [number, number]) {
  const my = (a[1] + b[1]) / 2;
  return `M${a[0]} ${a[1]} C${a[0]} ${my} ${b[0]} ${my} ${b[0]} ${b[1]}`;
}

function journeyMap(selected: RegionId) {
  const here = nextLevel().region;
  const skin = skinById(save.skin);
  const segs = REGION_ORDER.slice(1).map((r, i) => {
    const d = trail(MAP_STOPS[REGION_ORDER[i]], MAP_STOPS[r]);
    const lit = save.unlocked.includes(r);
    return `<path d="${d}" class="jm-trail-shadow"/><path d="${d}" class="jm-trail ${lit ? 'lit' : ''}"/>`;
  });
  const entry = `<path d="M200 0 C200 60 112 40 112 ${MAP_STOPS.forest[1]}" class="jm-trail-shadow"/><path d="M200 0 C200 60 112 40 112 ${MAP_STOPS.forest[1]}" class="jm-trail lit"/>`;
  const abyss = `<path d="M288 652 C288 720 200 700 200 760" class="jm-trail-shadow"/><path d="M288 652 C288 720 200 700 200 760" class="jm-trail"/>`;
  const stops = REGION_ORDER.map((r) => {
    const [x, y] = MAP_STOPS[r];
    const open = save.unlocked.includes(r);
    const total = CAMPAIGN[r].length * 3;
    const st = Math.round((starsIn(r) / total) * 3);
    return `<button class="stop ${r === selected ? 'on' : ''} ${open ? '' : 'locked'}" data-act="pick" data-r="${r}" style="left:${(x / 400) * 100}%;top:${(y / 760) * 100}%;--accent:${REGIONS[r].accent}">
      <span class="medal"><img src="${UI(`medal-${r}.webp`)}" alt="">${open ? '' : '<i class="medal-lock">🔒</i>'}</span>
      ${r === here ? `<span class="you-pin"><img src="${skin.art}" alt="Você"></span>` : ''}
      <span class="stop-plate"><b>${REGIONS[r].name}</b>
        <span class="st">${open ? stars(st) : `<img src="${UI('ico-gem.png')}" alt="">${REGIONS[r].price}`}</span>
        <small>${open ? `${completedIn(r)}/${CAMPAIGN[r].length} fases · 🏆 ${save.expeditionBest[r] ?? 0}` : `ou conclua ${REGIONS[r].unlockAfter} fases antes`}</small></span>
    </button>`;
  }).join('');
  return `<div class="journey-map">
    <img class="jm-bg" src="${UI('map.webp')}" alt="">
    <svg class="jm-path" viewBox="0 0 400 760" preserveAspectRatio="none" aria-hidden="true">${entry}${segs.join('')}${abyss}</svg>
    ${stops}
  </div>`;
}

export function mapPage(selected: RegionId = 'forest') {
  refreshUnlocks();
  const def = REGIONS[selected];
  const open = save.unlocked.includes(selected);
  const prev = previousRegion(selected);
  shell(
    '',
    `${pageHeader('EXPLORAR / MAPA', 'mode-map.png')}
     <div class="page-inner">
       ${journeyMap(selected)}
       <section class="panel">
         <div class="region-card">
           <div class="thumb"><img src="${UI(REGION_THUMB[selected])}" alt=""></div>
           <div>
             <h2>${def.name}</h2>
             <p>${def.pitch}</p>
             <span class="diff">Dificuldade <i>${'💀'.repeat(DIFFICULTY[selected])}${'<span style="opacity:.25">💀</span>'.repeat(4 - DIFFICULTY[selected])}</i></span>
             <div class="muted small" style="margin-top:6px">★ ${starsIn(selected)}/${CAMPAIGN[selected].length * 3} · ${completedIn(selected)}/${CAMPAIGN[selected].length} fases</div>
           </div>
         </div>
         ${
           open
             ? `<div class="region-actions">
                  <button class="btn stone" data-act="levels">📖 FASES</button>
                  <button class="btn gold" data-act="exp">▶ EXPEDIÇÃO</button>
                </div>`
             : `<p class="center" style="margin:14px 0 6px">Conclua <b>${def.unlockAfter} fases</b> em ${prev ? REGIONS[prev].name : ''} (${prev ? completedIn(prev) : 0}/${def.unlockAfter})</p>
                <button class="btn gold" data-act="buy" style="width:100%;margin-top:10px" ${prev && !save.unlocked.includes(prev) ? 'disabled' : ''}>DESBLOQUEAR · ${GEM} ${def.price}</button>`
         }
       </section>
     </div>`,
    {
      pick: (el) => {
        sfx('tap');
        mapPage(el.dataset.r as RegionId);
        requestAnimationFrame(() => document.querySelector('.region-card')?.scrollIntoView({ behavior: 'smooth', block: 'center' }));
      },
      levels: () => levels(selected),
      exp: () => withEnergy(() => nav.playExpedition(selected)),
      buy: () => {
        if (save.diamonds < def.price) {
          toast('Diamantes insuficientes.');
          return shopPage();
        }
        save.diamonds -= def.price;
        save.unlocked.push(selected);
        persist();
        sfx('win');
        mapPage(selected);
      },
    },
    home,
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
    `${pageHeader(def.name.toUpperCase(), 'nav-book.png', REGION_THUMB[region])}
     <div class="page-inner">
       <section class="panel">
         <div class="panel-title"><span class="grow">${def.biome.toUpperCase()}</span><span class="reward-chip">★ ${starsIn(region)}/${list.length * 3}</span></div>
         <div class="level-grid">${list
           .map((l, i) => {
             const ok = levelOpen(region, i);
             const st = save.stars[l.id] ?? 0;
             return `<button class="level ${ok ? '' : 'locked'} ${st ? 'done' : ''} ${i === current ? 'current' : ''}" data-act="play" data-i="${i}" ${ok ? '' : 'disabled'} aria-label="Fase ${i + 1}: ${esc(l.name)}">
               ${l.intro?.length && ok ? '<span class="tag">NOVO</span>' : ''}<b>${ok ? i + 1 : '🔒'}</b><span class="lv-stars">${stars(st)}</span></button>`;
           })
           .join('')}</div>
       </section>
       <button class="btn gold big" data-act="exp">▶ EXPEDIÇÃO</button>
     </div>`,
    {
      play: (b) => withEnergy(() => nav.playCampaign(region, Number(b.dataset.i))),
      exp: () => withEnergy(() => nav.playExpedition(region)),
    },
    () => mapPage(region),
  );
}

// ---------- Expedição ----------

function expeditionPage() {
  shell(
    '',
    `${pageHeader('EXPEDIÇÃO', 'mode-map.png', 'exp-crystal.webp')}
     <div class="page-inner">
       <p class="center muted" style="margin:0">Cavernas geradas sem fim. 3 vidas, desfazer limitado e uma <b style="color:#ffd56a">carta de poder</b> a cada 3 cavernas. Cada derrota custa 1 ⚡.</p>
       ${REGION_ORDER.map((r) => {
         const ok = save.unlocked.includes(r);
         return `<button class="exp-card ${ok ? '' : 'locked'}" data-act="go" data-r="${r}"><img src="${UI(EXP_ART[r])}" alt=""><span class="info"><b>${REGIONS[r].name}</b><small>${ok ? `🏆 Recorde: caverna ${save.expeditionBest[r] ?? 0}` : '🔒 Bloqueada'}</small></span></button>`;
       }).join('')}
     </div>`,
    {
      go: (el) => {
        const r = el.dataset.r as RegionId;
        if (!save.unlocked.includes(r)) return mapPage(r);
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
    `${pageHeader('PUZZLE DIÁRIO', 'mode-puzzle.png')}
     <div class="page-inner">
       <section class="panel">
         <div class="panel-title" style="justify-content:center">DESAFIO DIÁRIO · ${REGIONS[level.region].name.toUpperCase()}</div>
         <div class="daily-board">
           <div class="pv"><img class="preview-img ${status === 'none' ? 'hidden-board' : ''}" src="${preview}" alt="Prévia da caverna">${status === 'none' ? '<span>🔒<br>Revelado ao<br>iniciar</span>' : ''}</div>
           <div>
             <div class="rule-chip"><span class="ic">🎯</span><div><small>Tentativas</small><b>1 por dia</b></div></div>
             <div class="rule-chip"><img src="${UI('ico-gem.png')}" alt=""><div><small>Entrada</small><b>${DAILY_ENTRY} diamantes</b></div></div>
             <div class="rule-chip"><img src="${UI('chest.png')}" alt=""><div><small>Recompensa</small><b>${DAILY_REWARD} diamantes</b></div></div>
             <div class="rule-chip"><span class="ic">⇄</span><div><small>Limite</small><b>${limit} movimentos</b></div></div>
           </div>
         </div>
       </section>
       <img class="chest-img" src="${UI('chest.png')}" alt="">
       <section class="panel">
         <div class="panel-title">📜 REGRAS DO DESAFIO</div>
         <ul class="rules-list">
           <li>Apenas 1 tentativa por dia.</li>
           <li>Pague ${DAILY_ENTRY} diamantes para entrar.</li>
           <li>Termine em até ${limit} movimentos. Todo gesto conta, até os bloqueados.</li>
           <li>Sem desfazer, sem dicas e sem cartas.</li>
         </ul>
       </section>
       ${
         status === 'none'
           ? `<button class="btn gold big" data-act="start">▶ INICIAR DESAFIO</button>`
           : `<div class="panel center"><b class="display" style="font-family:var(--display);font-size:20px;color:${status === 'won' ? '#5fd35a' : '#ff8a80'}">${status === 'won' ? '✔ Desafio vencido hoje!' : '✖ Tentativa usada hoje'}</b><p class="muted" style="margin:6px 0 0">Novo puzzle em <span data-midnight>${fmtTime(msToMidnight())}</span></p></div>`
       }
     </div>`,
    {
      start: () => {
        if (save.diamonds < DAILY_ENTRY) {
          toast('Diamantes insuficientes.');
          return shopPage();
        }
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

// ---------- Expedições especiais ----------

function bars(n: number) {
  return `<span class="bars">${[4, 7, 10, 12].map((h, i) => `<i class="${i < n ? 'on' : ''}" style="height:${h}px"></i>`).join('')}</span>`;
}

function specialsPage() {
  const week = weekInfo();
  shell(
    '',
    `${pageHeader('EXPEDIÇÕES ESPECIAIS', 'mode-map.png', 'exp-crystal.webp')}
     <div class="page-inner">
       <p class="center muted" style="margin:0">Aventuras únicas, recompensas raras e desafios lendários! Cada uma pode ser vencida <b style="color:#ffd56a">1 vez por dia</b>.</p>
       <section class="panel">
         <div class="panel-title"><img src="${UI('event-scroll.png')}" alt=""><span class="grow">EXPEDIÇÃO PRINCIPAL</span></div>
         <button class="exp-card" data-act="main"><img src="${UI('exp-crystal.webp')}" alt=""><span class="info"><b>Sem fim</b><small>Cavernas infinitas, cartas e relíquias</small></span></button>
       </section>
       <div class="panel-title" style="margin:0 2px -4px"><span class="grow">CÂMARAS DA SEMANA</span><span class="timer">⏱ Novas em ${fmtTime(week.endsIn)}</span></div>
       ${SPECIALS.map((sp) => {
         const open = save.unlocked.includes(sp.region);
         const st = specialStatus(sp.id);
         const action = !open
           ? `<span class="sp-status muted">🔒 Libere ${REGIONS[sp.region].name}</span>`
           : st === 'won'
             ? '<span class="sp-status" style="color:#5fd35a">✔ Vencida hoje</span>'
             : st === 'lost'
               ? '<span class="sp-status" style="color:#ff8a80">✖ Tentativa usada</span>'
               : `<button class="btn gold" data-act="sp" data-id="${sp.id}">▶ JOGAR</button>`;
         return `<article class="special ${open ? '' : 'locked'}">
           <div class="sp-art"><img src="${UI(sp.art)}" alt=""></div>
           <div>
             <h3>${sp.name}</h3>
             <p>${sp.desc}</p>
             <div class="sp-chips">
               <span class="sp-chip"><img src="${UI('ico-gem.png')}" alt="">Entrada ${sp.entry}</span>
               <span class="sp-chip">${bars(sp.bars)} ${sp.difficulty}</span>
               <span class="sp-chip"><img src="${UI('chest.png')}" alt="">${sp.reward}</span>
               <span class="sp-chip rule">⚠ ${sp.rule}</span>
             </div>
             ${action}
           </div>
         </article>`;
       }).join('')}
     </div>`,
    {
      main: () => expeditionPage(),
      sp: (el) => {
        const sp = SPECIALS.find((x) => x.id === el.dataset.id)!;
        if (save.diamonds < sp.entry) {
          toast('Diamantes insuficientes.');
          return shopPage();
        }
        const chambers = specialChambers(sp);
        openModal(
          `<small class="eyebrow">Expedição especial</small><h2>${sp.name}</h2>
           <p>3 câmaras seguidas. ${sp.undo ? 'Dá para desfazer até depois de morrer.' : 'Morrer encerra a expedição.'}</p>
           <ul class="rules-list" style="margin:12px 0">
             <li>${sp.undo ? 'Desfazer liberado (inclusive depois de morrer).' : 'Sem desfazer: cada passo é definitivo.'}</li>
             <li>${sp.limit ? `Limite de movimentos por câmara (ex.: ${specialLimit(chambers[0].par ?? 20)} na primeira).` : 'Sem limite de movimentos.'}</li>
             <li>Vitória: <b>${sp.reward} 💎</b>, XP e Cristais do evento.</li>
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

// ---------- Eventos ----------

function eventsPage() {
  const info = eventInfo();
  const pts = eventPoints();
  const next = EVENT_TRACK.find((r) => r.at > pts);
  shell(
    '',
    `${pageHeader('EVENTOS', 'mode-chest.png')}
     <div class="page-inner">
       <div class="event-banner"><img src="${UI('event-banner.webp')}" alt="Festival dos Cristais"><span class="event-timer">⏱ ${fmtTime(info.endsIn)}</span></div>
       <section class="panel">
         <div class="points-row"><img src="${UI('event-hex.png')}" alt=""><div class="grow"><small>Cristais do Abismo</small><b>${pts}</b></div>
           <span class="reward-chip" style="font-size:13px">${next ? `Próximo: ${next.at}` : 'Trilha completa!'}</span></div>
         <div class="bar" style="margin-top:8px"><i style="width:${Math.min(100, (pts / EVENT_TRACK[EVENT_TRACK.length - 1].at) * 100)}%;background:linear-gradient(180deg,#e0c8ff,#8a5ad8 60%,#5b3aa0)"></i></div>
         <div class="track">${EVENT_TRACK.map((r, i) => {
           const claimed = save.event.claimed.includes(i);
           const ready = eventClaimable(i);
           const portrait = r.icon.endsWith('.webp');
           return `<div class="milestone ${claimed ? 'done' : ready ? 'ready' : pts < r.at ? 'locked' : ''}">
             <span class="ms-at">🔮 ${r.at}</span>
             <img class="${portrait ? 'portrait' : ''}" src="${r.icon}" alt="">
             <b>${r.label}</b>
             ${claimed ? '<span class="done-mark"><i>✔</i></span>' : ready ? `<button class="btn green" data-act="claim" data-i="${i}">Resgatar</button>` : '<span class="muted small">🔒</span>'}
           </div>`;
         }).join('')}</div>
       </section>
       <section class="panel">
         <div class="panel-title"><img src="${UI('event-hex.png')}" alt=""><span class="grow">COMO GANHAR CRISTAIS</span></div>
         <div class="earn">
           <div><b>+2</b>Cada caverna da campanha ou expedição</div>
           <div><b>+6</b>Vencer o puzzle diário</div>
           <div><b>+3</b>Cada câmara de expedição especial</div>
           <div><b>+1</b>Cada missão diária resgatada</div>
         </div>
       </section>
       <div class="row" style="margin:0">
         <button class="btn stone" data-act="daily">🧩 Puzzle diário</button>
         <button class="btn gold" data-act="specials">Especiais ▶</button>
       </div>
     </div>`,
    {
      claim: (el) => {
        const text = claimEventReward(Number(el.dataset.i));
        if (text) {
          sfx('rare');
          toast(text, 2400);
          eventsPage();
        }
      },
      daily: () => dailyPage(),
      specials: () => specialsPage(),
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
        save.diamonds += n;
        persist();
        sfx('rare');
        toast(`+${n} 💎 (teste gratuito)`);
        refreshTop();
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
        if (save.diamonds < price) {
          toast('Diamantes insuficientes.');
          return shopPage();
        }
        if (buyRefill()) {
          sfx('rare');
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

function forgePage(tab: 'skins' | 'picks' = 'skins', selected?: string) {
  const isSkin = tab === 'skins';
  const items = isSkin ? SKINS : PICKS;
  const owned = isSkin ? save.skins : save.picks;
  const equipped = isSkin ? save.skin : save.pick;
  const sel = items.find((i) => i.id === (selected ?? equipped)) ?? items[0];
  const has = owned.includes(sel.id);
  const preview = minerPreview(isSkin ? sel.id : save.skin, isSkin ? save.pick : sel.id, 192);
  shell(
    'forge',
    `${pageHeader('OFICINA', 'nav-forge.png', 'home-hero.webp')}
     <div class="page-inner">
       <section class="panel">
         <div class="preview">
           <div class="stage"><img class="big" src="${sel.art}" alt=""><img class="mini" src="${preview}" alt="Como fica na caverna"></div>
           <div>
             <span class="ribbon" style="--rc:${RARITY[sel.rarity].color}">${RARITY[sel.rarity].name}</span>
             <h2>${sel.name}</h2>
             <p>${isSkin ? (sel as (typeof SKINS)[number]).desc : 'Muda a cor da picareta do explorador nas cavernas.'}</p>
             ${
               equipped === sel.id
                 ? '<button class="btn stone" disabled>✔ EQUIPADO</button>'
                 : has
                   ? '<button class="btn gold" data-act="equip">EQUIPAR</button>'
                   : `<button class="btn gold" data-act="buy">COMPRAR · ${GEM} ${sel.price}</button>`
             }
           </div>
         </div>
       </section>
       <div class="tabs"><button class="tab ${isSkin ? 'on' : ''}" data-act="tab" data-t="skins">👕 Skins</button><button class="tab ${isSkin ? '' : 'on'}" data-act="tab" data-t="picks">⛏ Picaretas</button></div>
       <section class="panel">
         <div class="panel-title"><span class="grow">${isSkin ? 'SUAS SKINS' : 'PICARETAS'} (${owned.length}/${items.length})</span></div>
         <div class="item-grid">${items
           .map(
             (it) => `<button class="item ${it.id === sel.id ? 'sel' : ''}" data-act="sel" data-id="${it.id}" style="--rc:${RARITY[it.rarity].color}">
               <span class="art"><img src="${it.art}" alt=""></span>
               ${equipped === it.id ? '<span class="check">✔</span>' : owned.includes(it.id) ? '' : `<span class="price">${GEM}${it.price}</span>`}
               <b>${it.name}</b><span class="ribbon">${equipped === it.id ? 'Equipada' : RARITY[it.rarity].name}</span></button>`,
           )
           .join('')}</div>
       </section>
       <p class="center muted small" style="margin:0">Personalização visual: aparece no menu e dentro das cavernas.</p>
     </div>`,
    {
      tab: (el) => forgePage(el.dataset.t as 'skins' | 'picks'),
      sel: (el) => forgePage(tab, el.dataset.id),
      equip: () => {
        if (isSkin) save.skin = sel.id;
        else save.pick = sel.id;
        persist();
        sfx('key');
        forgePage(tab, sel.id);
      },
      buy: () => {
        if (save.diamonds < sel.price) {
          toast('Diamantes insuficientes.');
          return shopPage();
        }
        save.diamonds -= sel.price;
        owned.push(sel.id);
        if (isSkin) save.skin = sel.id;
        else save.pick = sel.id;
        persist();
        sfx('rare');
        forgePage(tab, sel.id);
      },
    },
    home,
  );
}

// ---------- Conquistas ----------

type AchTab = 'all' | Achievement['group'];

function achievementsPage(tab: AchTab = 'all') {
  const list = ACHIEVEMENTS.filter((a) => tab === 'all' || a.group === tab).sort((a, b) => {
    const rank = (x: Achievement) => (achievementClaimable(x) ? 0 : save.achievements.includes(x.id) ? 2 : 1);
    return rank(a) - rank(b);
  });
  const count = (g: AchTab) => {
    const l = ACHIEVEMENTS.filter((a) => g === 'all' || a.group === g);
    return `${l.filter((a) => save.achievements.includes(a.id)).length}/${l.length}`;
  };
  shell(
    'ach',
    `${pageHeader('CONQUISTAS', 'nav-trophy.png')}
     <div class="page-inner">
       <section class="panel points"><img src="${UI('ins-1.png')}" alt=""><small>Pontos de<br>conquistas</small><b>${achievementPoints().toLocaleString('pt-BR')}</b></section>
       <div class="tabs">
         <button class="tab ${tab === 'all' ? 'on' : ''}" data-act="tab" data-t="all">Todas<br>${count('all')}</button>
         <button class="tab ${tab === 'expedicao' ? 'on' : ''}" data-act="tab" data-t="expedicao">Expedição<br>${count('expedicao')}</button>
         <button class="tab ${tab === 'campanha' ? 'on' : ''}" data-act="tab" data-t="campanha">Campanha<br>${count('campanha')}</button>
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
             <div class="ach-side"><span class="reward-chip">${GEM}×${a.reward}</span>
               ${claimed ? '<span class="done-mark"><i>✔</i>CONCLUÍDA</span>' : can ? `<button class="btn gold small" data-act="claim" data-id="${a.id}">RESGATAR</button>` : '<span class="claimed" style="color:#8a97ad">🔒 Em progresso</span>'}
             </div>
           </div>`;
         })
         .join('')}
     </div>`,
    {
      tab: (el) => achievementsPage(el.dataset.t as AchTab),
      claim: (el) => {
        const a = ACHIEVEMENTS.find((x) => x.id === el.dataset.id)!;
        const got = claimAchievement(a);
        if (got) {
          sfx('rare');
          toast(`+${got} 💎`);
          achievementsPage(tab);
        }
      },
    },
    home,
  );
}

// ---------- Relíquias e coleção ----------

const relicArt = new Map<string, string>();
function relicImg(id: string) {
  if (!relicArt.has(id)) relicArt.set(id, relicIcon(RELICS.find((r) => r.id === id)!.colors));
  return relicArt.get(id)!;
}
export { relicImg };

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
    body = `<p class="center muted" style="margin:0">Relíquias aparecem nas cavernas da Expedição. Coleção completa: <b style="color:#ffd56a">+25 💎</b>. Repetidas: +2 💎.</p>
      <section class="panel points"><img src="${UI('badge-crystal.png')}" alt=""><small>Relíquias<br>encontradas</small><b>${relicsFound()}/${RELICS.length}</b></section>${body}`;
  } else if (tab === 'cards') {
    const order: Rarity[] = ['common', 'rare', 'epic', 'legendary'];
    body = `<p class="center muted" style="margin:0">Cartas encontradas nas expedições: <b style="color:#ffd56a">${save.cardsFound.length}/${CARDS.length}</b></p>` +
      order
        .map(
          (r) => `<section class="panel"><div class="panel-title" style="color:${RARITY[r].color}">${RARITY[r].name.toUpperCase()}</div>
          <div class="codex-grid">${CARDS.filter((c) => c.rarity === r)
            .map((c) => {
              const known = save.cardsFound.includes(c.id);
              return `<div class="card static ${c.rarity} ${known ? '' : 'unknown'}" style="--rc:${RARITY[c.rarity].color}"><span class="card-inner"><span class="card-front">
                <span class="card-rarity">${RARITY[c.rarity].name}</span><span class="card-icon">${known ? c.icon : '?'}</span>
                <b class="card-name">${known ? esc(c.name) : '???'}</b><span class="card-desc">${known ? esc(c.desc) : 'Encontre nas expedições.'}</span>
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
    `${pageHeader('RELÍQUIAS', 'nav-relics.png')}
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
     <input class="name-input" id="name-input" maxlength="16" placeholder="Explorador" autocomplete="off">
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
    `<div class="avatar" style="width:96px;height:96px;margin:0 auto 10px"><img src="${skinById(save.skin).art}" alt=""></div>
     <h2>${esc(save.name || 'Explorador')}</h2>
     <p><b style="color:#ffd56a">Nível ${x.lv}</b> · ${x.rest}/${x.need} XP</p>
     <div class="bar" style="margin:8px 0 14px"><i style="width:${(x.rest / x.need) * 100}%"></i></div>
     <div class="col" style="text-align:left;gap:8px;margin:0">
       <div class="rule-chip"><span class="ic">★</span><div><small>Estrelas</small><b>${total}</b></div></div>
       <div class="rule-chip"><span class="ic">⛏</span><div><small>Cavernas concluídas</small><b>${save.stats.caves}</b></div></div>
       <div class="rule-chip"><img src="${UI('ico-gem.png')}" alt=""><div><small>Diamantes coletados</small><b>${save.stats.gems}</b></div></div>
       <div class="rule-chip"><span class="ic">🧩</span><div><small>Puzzles diários vencidos</small><b>${save.dailyWins}</b></div></div>
     </div>
     <input class="name-input" id="name-edit" maxlength="16" value="${esc(save.name)}">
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

