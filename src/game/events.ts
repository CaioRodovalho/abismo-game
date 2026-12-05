import { GEM_ART } from './assetPaths.ts';
import { hashSeed, Rng } from '../core/rng.ts';
import type { Level, RegionId } from '../core/types.ts';
import { PICKS, SKINS } from './cosmetics.ts';
import { addRelic, dayKey, MAX_ENERGY, RELICS } from './meta.ts';
import { poolEntry } from './pool.ts';
import { caveName } from '../levels/progression.ts';
import { persist, save } from './save.ts';

/**
 * Recompensas diárias e desafios:
 *  - Check-in diário: calendário de 7 dias. Cada dia dá diamantes e Cristais do Abismo.
 *  - Trilha dos Cristais: os cristais (só do check-in) liberam prêmios. Ao completar, a trilha recomeça.
 *  - Desafios da semana: 3 câmaras com regras próprias, renovadas toda semana, 1 tentativa por dia.
 */

const DAY = 86_400_000;
const EPOCH = new Date(2026, 0, 5).getTime(); // uma segunda-feira

// ---------- Check-in diário ----------

export interface CheckinDay {
  gems: number;
  crystals: number;
}

/** Prêmios dos 7 dias seguidos. O 7º dia é o baú grande. */
export const CHECKIN: CheckinDay[] = [
  { gems: 5, crystals: 10 },
  { gems: 6, crystals: 10 },
  { gems: 8, crystals: 15 },
  { gems: 10, crystals: 15 },
  { gems: 12, crystals: 20 },
  { gems: 15, crystals: 20 },
  { gems: 30, crystals: 35 },
];

const yesterdayKey = () => dayKey(new Date(Date.now() - DAY));

/** Já resgatou hoje? */
export const checkinReady = () => save.checkin.day !== dayKey();

/**
 * Índice (0–6) do dia do calendário que vale hoje.
 * Perder um dia volta para o Dia 1; depois do Dia 7 começa um novo ciclo.
 */
export function checkinIndex(): number {
  const c = save.checkin;
  if (c.day === dayKey()) return Math.max(0, c.streak - 1);
  if (c.day === yesterdayKey() && c.streak < CHECKIN.length) return c.streak;
  return 0;
}

/** Quantos dias do ciclo atual já foram resgatados (para pintar o calendário). */
export function checkinDone(): number {
  const c = save.checkin;
  if (c.day === dayKey()) return c.streak;
  if (c.day === yesterdayKey() && c.streak < CHECKIN.length) return c.streak;
  return 0;
}

/** Resgata o dia de hoje. Devolve o prêmio ou null se já resgatou. */
export function claimCheckin(): (CheckinDay & { day: number }) | null {
  if (!checkinReady()) return null;
  const i = checkinIndex();
  const r = CHECKIN[i];
  save.checkin = { day: dayKey(), streak: i + 1 };
  save.diamonds += r.gems;
  crystalState().points += r.crystals;
  persist();
  return { ...r, day: i + 1 };
}

// ---------- Trilha dos Cristais ----------

/** Estado da trilha. */
const crystalState = () => save.crystals;

export const eventPoints = () => crystalState().points;
/** Quantas vezes a trilha já foi completada + 1. */
export const trackCycle = () => crystalState().cycle + 1;

export type EventRewardKind = 'gems' | 'energy' | 'relic' | 'pick' | 'skin';
export interface EventReward {
  at: number;
  kind: EventRewardKind;
  amount: number;
  label: string;
  icon: string;
}

/** Marcos da trilha. Um ciclo de check-in (7 dias) rende 125 cristais. */
export const EVENT_TRACK: EventReward[] = [
  { at: 10, kind: 'gems', amount: 10, label: '10 diamantes', icon: GEM_ART },
  { at: 25, kind: 'energy', amount: MAX_ENERGY, label: 'Energia cheia', icon: 'assets/ui/ico-bolt.png' },
  { at: 45, kind: 'gems', amount: 20, label: '20 diamantes', icon: GEM_ART },
  { at: 70, kind: 'relic', amount: 1, label: 'Relíquia surpresa', icon: 'assets/ui/event-hex.png' },
  { at: 100, kind: 'gems', amount: 30, label: '30 diamantes', icon: 'assets/ui/treasure/handful.svg' },
  { at: 125, kind: 'pick', amount: 80, label: 'Picareta Cristalina', icon: 'assets/ui/pick-crystal.webp' },
  { at: 155, kind: 'gems', amount: 50, label: '50 diamantes', icon: 'assets/ui/treasure/handful.svg' },
  { at: 185, kind: 'energy', amount: MAX_ENERGY, label: 'Energia cheia', icon: 'assets/ui/ico-bolt.png' },
  { at: 215, kind: 'skin', amount: 150, label: 'Skin exclusiva', icon: 'assets/ui/skin-crystal.webp' },
  { at: 250, kind: 'gems', amount: 150, label: 'Baú dos Cristais', icon: 'assets/ui/chest.png' },
];

export const eventClaimable = (i: number) => crystalState().points >= EVENT_TRACK[i].at && !crystalState().claimed.includes(i);
export const eventPending = () => EVENT_TRACK.filter((_, i) => eventClaimable(i)).length;

export interface ClaimResult {
  text: string;
  /** Diamantes recebidos (para a animação). */
  gems: number;
  /** A trilha foi completada e recomeçou. */
  restarted: boolean;
}

/** Resgata um marco da trilha. */
export function claimEventReward(i: number): ClaimResult | null {
  if (!eventClaimable(i)) return null;
  const st = crystalState();
  const r = EVENT_TRACK[i];
  st.claimed.push(i);
  let text = r.label;
  let gems = 0;
  switch (r.kind) {
    case 'gems':
      gems = r.amount;
      text = r.label;
      break;
    case 'energy':
      save.energy = Math.max(save.energy, MAX_ENERGY);
      save.energyAt = 0;
      text = 'Energia recarregada!';
      break;
    case 'relic': {
      const rng = new Rng(hashSeed('track-relic', st.cycle, st.points));
      const relic = rng.pick(RELICS);
      const res = addRelic(relic);
      text = `Relíquia: ${relic.name}`;
      // addRelic já somou os diamantes de repetida; devolve aqui para somar uma vez só abaixo.
      save.diamonds -= res.diamonds;
      gems = res.diamonds;
      break;
    }
    case 'pick': {
      const pick = PICKS.find((p) => p.id === 'crystal')!;
      if (save.picks.includes(pick.id)) {
        gems = r.amount;
        text = `Você já tem a ${pick.name}`;
      } else {
        save.picks.push(pick.id);
        text = `Picareta ${pick.name} desbloqueada!`;
      }
      break;
    }
    case 'skin': {
      const skin = SKINS.find((s) => s.id === 'crystal')!;
      if (save.skins.includes(skin.id)) {
        gems = r.amount;
        text = `Você já tem ${skin.name}`;
      } else {
        save.skins.push(skin.id);
        text = `Skin ${skin.name} desbloqueada!`;
      }
      break;
    }
  }
  save.diamonds += gems;
  const last = EVENT_TRACK[EVENT_TRACK.length - 1].at;
  const restarted = st.claimed.length === EVENT_TRACK.length;
  if (restarted) {
    st.cycle++;
    st.points = Math.max(0, st.points - last);
    st.claimed = [];
  }
  persist();
  return { text, gems, restarted };
}

// ---------- Desafios da semana ----------

export interface SpecialDef {
  id: string;
  name: string;
  region: RegionId;
  art: string;
  difficulty: string;
  bars: number;
  entry: number;
  reward: number;
  undo: boolean;
  limit: boolean;
  desc: string;
  rule: string;
  tiers: [number, number, number];
}

export const SPECIALS: SpecialDef[] = [
  {
    id: 'ruins',
    name: 'Ruínas Perdidas',
    region: 'forest',
    art: 'exp-ruins.webp',
    difficulty: 'Média',
    bars: 2,
    entry: 15,
    reward: 30,
    undo: true,
    limit: false,
    desc: 'Explore uma civilização esquecida e recupere suas relíquias.',
    rule: 'Desfazer liberado',
    tiers: [2, 3, 4],
  },
  {
    id: 'rift',
    name: 'Fenda Congelada',
    region: 'ice',
    art: 'exp-ice.webp',
    difficulty: 'Alta',
    bars: 3,
    entry: 20,
    reward: 40,
    undo: true,
    limit: true,
    desc: 'Enfrente o frio eterno: cada câmara tem limite de movimentos.',
    rule: 'Limite de movimentos',
    tiers: [3, 4, 5],
  },
  {
    id: 'forge',
    name: 'Coração da Forja',
    region: 'fire',
    art: 'region-fire.webp',
    difficulty: 'Alta',
    bars: 3,
    entry: 25,
    reward: 50,
    undo: false,
    limit: false,
    desc: 'O calor não perdoa: aqui não existe desfazer.',
    rule: 'Sem desfazer',
    tiers: [3, 4, 5],
  },
  {
    id: 'guardian',
    name: 'Sala do Guardião',
    region: 'crystal',
    art: 'exp-guardian.webp',
    difficulty: 'Muito alta',
    bars: 4,
    entry: 30,
    reward: 70,
    undo: false,
    limit: true,
    desc: 'Derrote o Guardião das Profundezas: sem desfazer e com limite de movimentos.',
    rule: 'Sem desfazer · limite',
    tiers: [4, 5, 5],
  },
];

export const specialById = (id: string) => SPECIALS.find((s) => s.id === id)!;

/** Semana atual (as câmaras mudam toda segunda-feira). */
export function weekInfo() {
  const now = Date.now();
  const id = Math.floor((now - EPOCH) / (7 * DAY));
  return { id, endsIn: EPOCH + (id + 1) * 7 * DAY - now };
}

export function specialChambers(def: SpecialDef): Level[] {
  const week = weekInfo().id;
  return def.tiers.map((tier, k) => {
    const rng = new Rng(hashSeed('special', def.id, week, k));
    return poolEntry(def.region, tier, rng.int(0, 99), rng.chance(0.5), `special-${def.id}-${week}-${k}`, caveName(def.region, hashSeed(def.id, week, k)));
  });
}

export const specialLimit = (par: number) => par + Math.max(4, Math.ceil(par * 0.35));

function specialsToday() {
  if (save.specials.day !== dayKey()) save.specials = { day: dayKey(), status: {} };
  return save.specials;
}

export const specialStatus = (id: string): 'none' | 'won' | 'lost' => specialsToday().status[id] ?? 'none';

export function setSpecialStatus(id: string, status: 'won' | 'lost') {
  specialsToday().status[id] = status;
  persist();
}

export const specialsAvailable = () => SPECIALS.filter((s) => save.unlocked.includes(s.region) && specialStatus(s.id) === 'none').length;
