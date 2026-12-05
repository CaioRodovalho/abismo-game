import { hashSeed, Rng } from '../core/rng.ts';
import type { RegionId } from '../core/types.ts';
import { CAMPAIGN, completedIn, starsIn } from './campaign.ts';
import { REGION_ORDER } from './regions.ts';
import { persist, save } from './save.ts';

/**
 * Progressão permanente e diária: energia, XP, missões, baú, relíquias e conquistas.
 * Tudo salvo localmente.
 */

export const dayKey = (d = new Date()) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const yesterday = () => {
  const d = new Date();
  d.setDate(d.getDate() - 1);
  return dayKey(d);
};

/**
 * Sequência de dias: vencer qualquer caverna (Fases, Infinito, Puzzle do dia, desafios,
 * Jogar junto) conta o dia. Pular um dia zera.
 * `days` já vale 0 se a sequência quebrou; `today` diz se hoje já contou.
 */
export function playStreak(): { days: number; today: boolean; best: number } {
  const st = save.streak;
  const today = st.day === dayKey();
  const alive = today || st.day === yesterday();
  return { days: alive ? st.days : 0, today, best: st.best };
}

/** Conta o dia de hoje na sequência (chamar ao vencer uma caverna). */
export function markPlayedToday() {
  const st = save.streak;
  const now = dayKey();
  if (st.day === now) return;
  st.days = st.day === yesterday() ? st.days + 1 : 1;
  st.day = now;
  st.best = Math.max(st.best, st.days);
}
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
  // Menos de 1 hora: "14 min" (o antigo "14:55" parecia horário do relógio).
  return h ? `${h}h ${String(m).padStart(2, '0')}min` : m ? `${m} min` : `${sec} s`;
}

// ---------- Energia ----------
// Entrar numa fase nova da campanha ou começar uma descida do Infinito gasta 1.
// Morrer, recomeçar e repetir fases já concluídas não gastam nada.

export const MAX_ENERGY = 8;
/** Tempo para recuperar 1 de energia. */
export const REGEN_MS = 15 * 60 * 1000;

export function regenEnergy() {
  if (save.energy >= MAX_ENERGY) save.energyAt = 0;
  else {
    if (!save.energyAt) save.energyAt = Date.now();
    const n = Math.floor((Date.now() - save.energyAt) / REGEN_MS);
    if (n > 0) {
      save.energy = Math.min(MAX_ENERGY, save.energy + n);
      save.energyAt = save.energy >= MAX_ENERGY ? 0 : save.energyAt + n * REGEN_MS;
      persist();
    }
  }
  if (save.refillDay !== dayKey()) {
    save.refillDay = dayKey();
    save.refills = 0;
  }
}

/** Tempo até ganhar o próximo ponto de energia (0 se cheia). */
export function energyRefillIn(): number {
  if (save.energy >= MAX_ENERGY || !save.energyAt) return 0;
  return Math.max(0, REGEN_MS - (Date.now() - save.energyAt));
}

/** Tempo até a energia encher (0 se cheia). */
export function energyFullIn(): number {
  if (save.energy >= MAX_ENERGY) return 0;
  return energyRefillIn() + (MAX_ENERGY - save.energy - 1) * REGEN_MS;
}

/** Gasta 1 de energia. Retorna false se não houver. */
export function spendEnergy(): boolean {
  regenEnergy();
  if (save.energy <= 0) return false;
  if (save.energy >= MAX_ENERGY) save.energyAt = Date.now();
  save.energy--;
  persist();
  return true;
}

export const refillPrice = () => 40 * 2 ** Math.min(6, save.refills);

export function buyRefill(): boolean {
  regenEnergy();
  const price = refillPrice();
  if (save.energy >= MAX_ENERGY || save.diamonds < price) return false;
  save.diamonds -= price;
  save.energy = MAX_ENERGY;
  save.energyAt = 0;
  save.refills++;
  persist();
  return true;
}

// ---------- XP e nível ----------

/** Diamantes por nível de explorador. */
export const LEVEL_GEMS = 5;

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

/** Soma XP e devolve os níveis ganhos (cada nível dá LEVEL_GEMS 💎). */
export function addXp(n: number): number {
  const before = levelInfo().lv;
  save.xp += Math.max(0, Math.round(n));
  const after = levelInfo().lv;
  if (after > before) save.diamonds += (after - before) * LEVEL_GEMS;
  persist();
  return after - before;
}

// ---------- Missões diárias ----------

export const MISSIONS = [
  { id: 'caves', text: 'Conclua 3 cavernas', goal: 3, reward: 3, icon: 'assets/ui/rewards/mission-caves.svg' },
  { id: 'gems', text: 'Colete 10 diamantes', goal: 10, reward: 4, icon: 'assets/ui/rewards/mission-gems.svg' },
  { id: 'digs', text: 'Dê 25 picaretadas', goal: 25, reward: 6, icon: 'assets/ui/rewards/mission-digs.svg' },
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

/** Puzzle do dia: aposta alta, prêmio alto (é a caverna mais difícil do dia). */
export const DAILY_ENTRY = 50;
export const DAILY_REWARD = 1200;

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

/** Diamantes por relíquia repetida e por coleção completa de uma região. */
export const RELIC_DUP_GEMS = 1;
export const RELIC_SET_GEMS = 15;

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
  { id: 'fungi-0', region: 'fungi', name: 'Esporo dourado', rarity: 'common', colors: ['#f2d36b', '#fff6c8', '#8a6a1c'] },
  { id: 'fungi-1', region: 'fungi', name: 'Cogumelo lunar', rarity: 'rare', colors: ['#7dffd4', '#e8fff8', '#1f8a6a'] },
  { id: 'fungi-2', region: 'fungi', name: 'Coração do micélio', rarity: 'epic', colors: ['#ff7ad0', '#ffe6f6', '#8a1f6a'] },
  { id: 'mine-0', region: 'mine', name: 'Prego de ouro', rarity: 'common', colors: ['#f2c86b', '#fff3cf', '#8a6418'] },
  { id: 'mine-1', region: 'mine', name: 'Lampião do capataz', rarity: 'rare', colors: ['#ffb347', '#fff0d6', '#9a4a10'] },
  { id: 'mine-2', region: 'mine', name: 'Pepita-mãe', rarity: 'epic', colors: ['#ffd84a', '#fffbe0', '#b06a00'] },
  { id: 'shadow-0', region: 'shadow', name: 'Pavio eterno', rarity: 'common', colors: ['#ffb45a', '#fff0d6', '#6a3a10'] },
  { id: 'shadow-1', region: 'shadow', name: 'Lágrima de vulto', rarity: 'rare', colors: ['#b892ff', '#f2eaff', '#4a2a8a'] },
  { id: 'shadow-2', region: 'shadow', name: 'Olho da noite', rarity: 'epic', colors: ['#7a5cff', '#e6e0ff', '#1e1050'] },
  { id: 'ruins-0', region: 'ruins', name: 'Pena de pedra', rarity: 'common', colors: ['#d6cfb4', '#fffbea', '#6e6448'] },
  { id: 'ruins-1', region: 'ruins', name: 'Runa partida', rarity: 'rare', colors: ['#6fe3cf', '#eafffb', '#1e6a5e'] },
  { id: 'ruins-2', region: 'ruins', name: 'Coração do avesso', rarity: 'epic', colors: ['#4ad8ff', '#e8fbff', '#0e3a6a'] },
  { id: 'hive-0', region: 'hive', name: 'Gota de âmbar', rarity: 'common', colors: ['#ffb02e', '#fff2c8', '#8a5210'] },
  { id: 'hive-1', region: 'hive', name: 'Ferrão de cristal', rarity: 'rare', colors: ['#ffe07a', '#fffbe6', '#6a4a10'] },
  { id: 'hive-2', region: 'hive', name: 'Coroa da rainha', rarity: 'epic', colors: ['#ff8a2e', '#fff0d6', '#7a2a00'] },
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
  if (had > 0) diamonds += RELIC_DUP_GEMS;
  else if (RELICS.filter((x) => x.region === r.region).every((x) => save.relics[x.id])) {
    setBonus = true;
    diamonds += RELIC_SET_GEMS;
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

const REGION_NAMES: Record<RegionId, string> = { forest: 'Bosque', ice: 'Picos', fire: 'Forja', crystal: 'Cristal', fungi: 'Cogumelos', mine: 'Mina', shadow: 'Sombras', ruins: 'Ruínas', hive: 'Colmeia' };
const DEPTHS: [number, number][] = [
  [3, 3],
  [5, 5],
  [10, 10],
  [15, 15],
  [20, 25],
  [30, 40],
];

export const ACHIEVEMENTS: Achievement[] = [
  ...DEPTHS.map(([depth, reward]) => ({
    id: `depth-${depth}`,
    group: 'expedicao' as const,
    title: `Infinito: caverna ${depth}`,
    desc: `Alcance a caverna ${depth} no Modo Infinito.`,
    goal: depth,
    reward,
    badge: 'assets/ui/ins-4.png',
    progress: () => save.infiniteBest,
  })),
  ...[
    [15, 5],
    [45, 15],
    [90, 25],
    [150, 40],
    [192, 70],
  ].map(([n, reward]) => ({
    id: `stars-${n}`,
    group: 'campanha' as const,
    title: `${n} estrelas`,
    desc: `Junte ${n} estrelas nas Fases.`,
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
    reward: 25,
    badge: 'assets/ui/ins-5.png',
    progress: () => CAMPAIGN[r].filter((l) => save.stars[l.id]).length,
  })),
  ...[
    [3, 10],
    [6, 20],
    [12, 40],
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
    [1, 5],
    [7, 20],
    [30, 60],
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
    [5, 8],
    [10, 15],
    [20, 40],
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

// ---------- Roupas e picaretas ganhas por conquista ----------

export interface CosmeticGoal {
  text: string;
  goal: number;
  progress: () => number;
}

export const totalStars = () => REGION_ORDER.reduce((a, r) => a + starsIn(r), 0);

export const COSMETIC_GOALS: Record<string, CosmeticGoal> = {
  'skin:ranger': { text: 'Ganhe 3 estrelas em todas as fases do Bosque Perdido', goal: CAMPAIGN.forest.length * 3, progress: () => starsIn('forest') },
  'skin:frost': { text: 'Conclua todas as fases dos Picos Congelados', goal: CAMPAIGN.ice.length, progress: () => CAMPAIGN.ice.filter((l) => save.stars[l.id]).length },
  'skin:legend': { text: 'Alcance a caverna 25 no Modo Infinito', goal: 25, progress: () => save.infiniteBest },
  'pick:master': { text: 'Junte 150 estrelas nas Fases', goal: 150, progress: totalStars },
};

export const goalReached = (key: string) => {
  const g = COSMETIC_GOALS[key];
  return !!g && g.progress() >= g.goal;
};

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

// ---------- Metas de longo prazo: títulos e maestria ----------

/** Títulos por estrelas nas Fases (aparecem no perfil e no ranking, também para os outros). */
export const TITLES: [number, string][] = [
  [0, 'Novato'],
  [15, 'Escavador'],
  [45, 'Explorador'],
  [90, 'Minerador'],
  [150, 'Desbravador'],
  [220, 'Veterano das Grutas'],
  [300, 'Lenda das Profundezas'],
  [384, 'Mestre do Abismo'],
];

/** Título para uma quantidade de estrelas, e o próximo (com quantas faltam). */
export function titleOf(stars: number): { name: string; next: { name: string; need: number } | null } {
  let i = 0;
  while (i + 1 < TITLES.length && stars >= TITLES[i + 1][0]) i++;
  const nx = TITLES[i + 1];
  return { name: TITLES[i][1], next: nx ? { name: nx[1], need: nx[0] - stars } : null };
}

/** Prêmio por fazer 3 estrelas em todas as fases de uma região (a coroa). */
export const MASTERY_GEMS = 100;
export const regionMastered = (r: RegionId) => CAMPAIGN[r].every((l) => (save.stars[l.id] ?? 0) >= 3);
export const masteryClaimable = (r: RegionId) => regionMastered(r) && !save.mastery.includes(r);

export function claimMastery(r: RegionId): number {
  if (!masteryClaimable(r)) return 0;
  save.mastery.push(r);
  save.diamonds += MASTERY_GEMS;
  persist();
  return MASTERY_GEMS;
}

// ---------- Modos liberados aos poucos ----------

export type Feature = 'infinite' | 'daily' | 'together' | 'specials' | 'creative';

/** Cada modo abre quando o jogador já venceu `gate` fases (assim o começo não tem botões demais). */
export const FEATURES: Record<Feature, { gate: number; name: string; icon: string; desc: string }> = {
  infinite: { gate: 5, name: 'Modo Infinito', icon: '♾️', desc: 'Cavernas misturadas sem fim, com cartas de poder e relíquias. Quanto mais fundo, maior o recorde.' },
  daily: { gate: 8, name: 'Puzzle do dia', icon: '🧩', desc: 'Uma caverna difícil por dia, igual para todos. Só uma tentativa: vença com menos gestos e compare com os amigos.' },
  together: { gate: 10, name: 'Jogar junto', icon: '👥', desc: 'Duas pessoas na mesma caverna, cada uma no seu celular. Um não passa sem o outro.' },
  specials: { gate: 12, name: 'Desafios da semana', icon: '🏆', desc: 'Três câmaras seguidas com regras especiais que mudam toda semana.' },
  creative: { gate: 17, name: 'Modo Criativo', icon: '🛠', desc: 'Monte a sua própria caverna, publique e desafie os amigos a vencer.' },
};

/** Fases vencidas no total (todas as regiões). */
export const campaignWins = () => REGION_ORDER.reduce((a, r) => a + completedIn(r), 0);

export const featureOpen = (f: Feature) => save.features.includes(f) || campaignWins() >= FEATURES[f].gate;

/** Quantas fases ainda faltam para liberar o modo. */
export const featureMissing = (f: Feature) => Math.max(0, FEATURES[f].gate - campaignWins());

/** Modos que acabaram de abrir e ainda não foram anunciados (já ficam marcados como vistos). */
export function takeNewFeatures(): Feature[] {
  const fresh = (Object.keys(FEATURES) as Feature[]).filter((f) => !save.features.includes(f) && campaignWins() >= FEATURES[f].gate);
  if (fresh.length) {
    save.features.push(...fresh);
    persist();
  }
  return fresh;
}
