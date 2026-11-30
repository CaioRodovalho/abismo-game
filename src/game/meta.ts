import { hashSeed, Rng } from '../core/rng.ts';
import type { RegionId } from '../core/types.ts';
import { CAMPAIGN, starsIn } from './campaign.ts';
import { REGION_ORDER } from './regions.ts';
import { persist, save } from './save.ts';

/**
 * Progressão permanente e diária: energia, XP, missões, baú, relíquias e conquistas.
 * Tudo salvo localmente.
 */

export const dayKey = (d = new Date()) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
export function msToMidnight() {
  const end = new Date();
  end.setHours(24, 0, 0, 0);
  return end.getTime() - Date.now();
}
export function fmtTime(ms: number) {
  const s = Math.max(0, Math.ceil(ms / 1000));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  if (h >= 24) return `${Math.floor(h / 24)}d ${h % 24}h`;
  return h ? `${h}h ${String(m).padStart(2, '0')}min` : `${String(m).padStart(2, '0')}:${String(sec).padStart(2, '0')}`;
}

// ---------- Energia ----------

export const MAX_ENERGY = 5;
export const REFILL_MS = 30 * 60 * 1000;

export function regenEnergy() {
  if (save.energy <= 0 && save.energyEmptyAt && Date.now() - save.energyEmptyAt >= REFILL_MS) {
    save.energy = MAX_ENERGY;
    save.energyEmptyAt = 0;
    persist();
  }
  if (save.refillDay !== dayKey()) {
    save.refillDay = dayKey();
    save.refills = 0;
  }
}

export function energyRefillIn(): number {
  if (save.energy > 0 || !save.energyEmptyAt) return 0;
  return Math.max(0, REFILL_MS - (Date.now() - save.energyEmptyAt));
}

/** Cada derrota consome 1 de energia. */
export function spendEnergy() {
  regenEnergy();
  if (save.energy <= 0) return;
  save.energy--;
  if (save.energy === 0) save.energyEmptyAt = Date.now();
  persist();
}

export const refillPrice = () => 100 * 2 ** Math.min(6, save.refills);

export function buyRefill(): boolean {
  regenEnergy();
  const price = refillPrice();
  if (save.energy >= MAX_ENERGY || save.diamonds < price) return false;
  save.diamonds -= price;
  save.energy = MAX_ENERGY;
  save.energyEmptyAt = 0;
  save.refills++;
  persist();
  return true;
}

// ---------- XP e nível ----------

export function levelInfo(xp = save.xp) {
  let lv = 1;
  let rest = xp;
  let need = 100;
  while (rest >= need) {
    rest -= need;
    lv++;
    need = 100 + (lv - 1) * 40;
  }
  return { lv, rest, need };
}

/** Soma XP e devolve os níveis ganhos (cada nível dá 10 💎). */
export function addXp(n: number): number {
  const before = levelInfo().lv;
  save.xp += Math.max(0, Math.round(n));
  const after = levelInfo().lv;
  if (after > before) save.diamonds += (after - before) * 10;
  persist();
  return after - before;
}

// ---------- Missões diárias ----------

export const MISSIONS = [
  { id: 'caves', text: 'Conclua 3 cavernas', goal: 3, reward: 5, icon: 'assets/ui/btn-picks.png' },
  { id: 'gems', text: 'Colete 10 diamantes', goal: 10, reward: 8, icon: 'assets/ui/ico-gem.png' },
  { id: 'digs', text: 'Dê 25 picaretadas', goal: 25, reward: 10, icon: 'assets/ui/nav-forge.png' },
] as const;
export type MissionId = (typeof MISSIONS)[number]['id'];

function missionsToday() {
  if (save.missions.day !== dayKey()) save.missions = { day: dayKey(), progress: {}, claimed: [] };
  return save.missions;
}

export function missionProgress(id: MissionId) {
  return missionsToday().progress[id] ?? 0;
}

export function trackMission(id: MissionId, n = 1) {
  const m = missionsToday();
  m.progress[id] = (m.progress[id] ?? 0) + n;
  persist();
}

export function missionClaimable(id: MissionId) {
  const def = MISSIONS.find((m) => m.id === id)!;
  return missionProgress(id) >= def.goal && !missionsToday().claimed.includes(id);
}

export function claimMission(id: MissionId): number {
  if (!missionClaimable(id)) return 0;
  const def = MISSIONS.find((m) => m.id === id)!;
  missionsToday().claimed.push(id);
  save.diamonds += def.reward;
  persist();
  return def.reward;
}

export const missionsPending = () => MISSIONS.filter((m) => missionClaimable(m.id)).length;

// ---------- Baú diário ----------

export const chestReady = () => save.chestDay !== dayKey();
export function openChest(): number {
  if (!chestReady()) return 0;
  const reward = new Rng(hashSeed('chest', dayKey(), save.name)).int(6, 18);
  save.chestDay = dayKey();
  save.diamonds += reward;
  persist();
  return reward;
}

// ---------- Puzzle diário ----------

export const DAILY_ENTRY = 12;
export const DAILY_REWARD = 36;

export function dailyStatus() {
  if (save.daily.day !== dayKey()) save.daily = { day: dayKey(), status: 'none' };
  return save.daily.status;
}

export const dailyLimit = (par: number) => par + Math.max(3, Math.ceil(par * 0.2));

// ---------- Relíquias ----------

export interface RelicDef {
  id: string;
  region: RegionId;
  name: string;
  rarity: 'common' | 'rare' | 'epic';
  colors: [string, string, string];
}

export const RELICS: RelicDef[] = [
  { id: 'forest-0', region: 'forest', name: 'Folha ancestral', rarity: 'common', colors: ['#8cdd96', '#e4ffd8', '#2f7a43'] },
  { id: 'forest-1', region: 'forest', name: 'Âmbar vivo', rarity: 'rare', colors: ['#f0b65c', '#fff0c4', '#9a5a1c'] },
  { id: 'forest-2', region: 'forest', name: 'Coração das raízes', rarity: 'epic', colors: ['#d5a2ff', '#f6e6ff', '#7a3fc0'] },
  { id: 'ice-0', region: 'ice', name: 'Floco eterno', rarity: 'common', colors: ['#ace7ff', '#f2fbff', '#3f86b8'] },
  { id: 'ice-1', region: 'ice', name: 'Pérola de geada', rarity: 'rare', colors: ['#6faeff', '#e2f0ff', '#2a56a8'] },
  { id: 'ice-2', region: 'ice', name: 'Coroa boreal', rarity: 'epic', colors: ['#9ff7ff', '#ffffff', '#4a6fd0'] },
  { id: 'fire-0', region: 'fire', name: 'Carvão solar', rarity: 'common', colors: ['#f4ab73', '#ffe6cc', '#8a3d1c'] },
  { id: 'fire-1', region: 'fire', name: 'Brasa real', rarity: 'rare', colors: ['#ff925d', '#fff0d0', '#b02a14'] },
  { id: 'fire-2', region: 'fire', name: 'Olho de magma', rarity: 'epic', colors: ['#ff5a3c', '#ffd27a', '#6a0f1c'] },
  { id: 'crystal-0', region: 'crystal', name: 'Fragmento lunar', rarity: 'common', colors: ['#c9b6ff', '#f5f0ff', '#6550aa'] },
  { id: 'crystal-1', region: 'crystal', name: 'Prisma antigo', rarity: 'rare', colors: ['#81d9ff', '#effaff', '#3a6fb0'] },
  { id: 'crystal-2', region: 'crystal', name: 'Estrela do abismo', rarity: 'epic', colors: ['#e1a8ff', '#fff2ff', '#8a2fc0'] },
];

/** Chance de encontrar uma relíquia ao concluir uma caverna da Expedição. */
export function rollRelic(region: RegionId, rng: Rng): RelicDef | null {
  if (!rng.chance(0.16)) return null;
  const tier = rng.weighted([
    [0, 65],
    [1, 28],
    [2, 7],
  ] as const);
  return RELICS.find((r) => r.id === `${region}-${tier}`)!;
}

export function addRelic(r: RelicDef): { duplicate: boolean; setBonus: boolean; diamonds: number } {
  const had = save.relics[r.id] ?? 0;
  save.relics[r.id] = had + 1;
  let diamonds = 0;
  let setBonus = false;
  if (had > 0) diamonds += 2;
  else if (RELICS.filter((x) => x.region === r.region).every((x) => save.relics[x.id])) {
    setBonus = true;
    diamonds += 25;
  }
  save.diamonds += diamonds;
  persist();
  return { duplicate: had > 0, setBonus, diamonds };
}

export const relicsFound = () => RELICS.filter((r) => save.relics[r.id]).length;

// ---------- Conquistas ----------

export interface Achievement {
  id: string;
  group: 'expedicao' | 'campanha' | 'colecao' | 'mestre';
  title: string;
  desc: string;
  goal: number;
  reward: number;
  badge: string;
  progress: () => number;
}

const REGION_NAMES: Record<RegionId, string> = { forest: 'Bosque', ice: 'Picos', fire: 'Forja', crystal: 'Cristal' };
const DEPTHS: [number, number][] = [
  [3, 5],
  [5, 10],
  [10, 20],
  [15, 30],
  [20, 45],
  [30, 70],
];

export const ACHIEVEMENTS: Achievement[] = [
  ...REGION_ORDER.flatMap((r) =>
    DEPTHS.map(([depth, reward]) => ({
      id: `depth-${r}-${depth}`,
      group: 'expedicao' as const,
      title: `Infinito ${REGION_NAMES[r]}: caverna ${depth}`,
      desc: `Alcance a caverna ${depth} no Modo Infinito.`,
      goal: depth,
      reward,
      badge: 'assets/ui/ins-4.png',
      progress: () => save.expeditionBest[r] ?? 0,
    })),
  ),
  ...[
    [15, 10],
    [45, 25],
    [90, 45],
    [150, 70],
    [192, 120],
  ].map(([n, reward]) => ({
    id: `stars-${n}`,
    group: 'campanha' as const,
    title: `${n} estrelas`,
    desc: `Junte ${n} estrelas na campanha.`,
    goal: n,
    reward,
    badge: 'assets/ui/ins-1.png',
    progress: () => REGION_ORDER.reduce((a, r) => a + starsIn(r), 0),
  })),
  ...REGION_ORDER.map((r) => ({
    id: `region-${r}`,
    group: 'campanha' as const,
    title: `Mestre de ${REGION_NAMES[r]}`,
    desc: `Conclua todas as fases da região.`,
    goal: CAMPAIGN[r].length,
    reward: 40,
    badge: 'assets/ui/ins-5.png',
    progress: () => CAMPAIGN[r].filter((l) => save.stars[l.id]).length,
  })),
  ...[
    [3, 15],
    [6, 30],
    [12, 80],
  ].map(([n, reward]) => ({
    id: `relics-${n}`,
    group: 'colecao' as const,
    title: `Caçador de relíquias ${n}`,
    desc: `Encontre ${n} relíquias diferentes.`,
    goal: n,
    reward,
    badge: 'assets/ui/ins-2.png',
    progress: relicsFound,
  })),
  ...[
    [1, 10],
    [7, 35],
    [30, 120],
  ].map(([n, reward]) => ({
    id: `daily-${n}`,
    group: 'mestre' as const,
    title: n === 1 ? 'Primeiro desafio' : `${n} desafios diários`,
    desc: `Vença ${n} puzzle${n > 1 ? 's' : ''} diário${n > 1 ? 's' : ''}.`,
    goal: n,
    reward,
    badge: 'assets/ui/ins-3.png',
    progress: () => save.dailyWins,
  })),
  ...[
    [5, 15],
    [10, 35],
    [20, 80],
  ].map(([n, reward]) => ({
    id: `level-${n}`,
    group: 'mestre' as const,
    title: `Explorador nível ${n}`,
    desc: `Alcance o nível ${n}.`,
    goal: n,
    reward,
    badge: 'assets/ui/badge-mountain.png',
    progress: () => levelInfo().lv,
  })),
];

export const achievementDone = (a: Achievement) => a.progress() >= a.goal;
export const achievementClaimable = (a: Achievement) => achievementDone(a) && !save.achievements.includes(a.id);
export const achievementsPending = () => ACHIEVEMENTS.filter(achievementClaimable).length;

export function claimAchievement(a: Achievement): number {
  if (!achievementClaimable(a)) return 0;
  save.achievements.push(a.id);
  save.diamonds += a.reward;
  persist();
  return a.reward;
}

export const achievementPoints = () => ACHIEVEMENTS.filter((a) => save.achievements.includes(a.id)).reduce((s, a) => s + a.reward * 10, 0);
