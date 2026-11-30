import { hashSeed, Rng } from '../core/rng.ts';
import type { Level, RegionId } from '../core/types.ts';
import { PICKS, SKINS } from './cosmetics.ts';
import { addRelic, dayKey, MAX_ENERGY, RELICS } from './meta.ts';
import { poolEntry } from './pool.ts';
import { caveName } from '../levels/progression.ts';
import { persist, save } from './save.ts';

/**
 * Conteúdo por tempo limitado:
 *  - Evento de temporada (Festival dos Cristais): a cada 14 dias, com trilha de recompensas.
 *  - Expedições Especiais: 3 câmaras com regras próprias, renovadas toda semana, 1 tentativa por dia.
 */

const DAY = 86_400_000;
const EPOCH = new Date(2026, 0, 5).getTime(); // uma segunda-feira
const EVENT_DAYS = 14;

// ---------- Evento de temporada ----------

export function eventInfo() {
  const now = Date.now();
  const id = Math.floor((now - EPOCH) / (EVENT_DAYS * DAY));
  const end = EPOCH + (id + 1) * EVENT_DAYS * DAY;
  return { id, endsIn: end - now };
}

function eventState() {
  const { id } = eventInfo();
  if (save.event.id !== id) save.event = { id, points: 0, claimed: [] };
  return save.event;
}

export const eventPoints = () => eventState().points;

/** Cristais do Abismo: a moeda do evento. */
export function addEventPoints(n: number) {
  eventState().points += n;
  persist();
}

export type EventRewardKind = 'gems' | 'energy' | 'relic' | 'pick' | 'skin';
export interface EventReward {
  at: number;
  kind: EventRewardKind;
  amount: number;
  label: string;
  icon: string;
}

export const EVENT_TRACK: EventReward[] = [
  { at: 5, kind: 'gems', amount: 20, label: '20 diamantes', icon: 'assets/ui/ico-gem.png' },
  { at: 12, kind: 'energy', amount: MAX_ENERGY, label: 'Energia cheia', icon: 'assets/ui/ico-bolt.png' },
  { at: 20, kind: 'gems', amount: 40, label: '40 diamantes', icon: 'assets/ui/ico-gem.png' },
  { at: 30, kind: 'relic', amount: 1, label: 'Relíquia surpresa', icon: 'assets/ui/event-hex.png' },
  { at: 42, kind: 'gems', amount: 60, label: '60 diamantes', icon: 'assets/ui/gem-pile.png' },
  { at: 56, kind: 'pick', amount: 80, label: 'Picareta Cristalina', icon: 'assets/ui/pick-crystal.webp' },
  { at: 72, kind: 'gems', amount: 100, label: '100 diamantes', icon: 'assets/ui/gem-pile.png' },
  { at: 90, kind: 'energy', amount: MAX_ENERGY, label: 'Energia cheia', icon: 'assets/ui/ico-bolt.png' },
  { at: 110, kind: 'skin', amount: 150, label: 'Skin exclusiva', icon: 'assets/ui/skin-crystal.webp' },
  { at: 135, kind: 'gems', amount: 300, label: 'Baú do evento', icon: 'assets/ui/chest.png' },
];

export const eventClaimable = (i: number) => eventState().points >= EVENT_TRACK[i].at && !eventState().claimed.includes(i);
export const eventPending = () => EVENT_TRACK.filter((_, i) => eventClaimable(i)).length;

/** Resgata um marco da trilha. Devolve o texto da recompensa recebida. */
export function claimEventReward(i: number): string | null {
  if (!eventClaimable(i)) return null;
  const r = EVENT_TRACK[i];
  eventState().claimed.push(i);
  let text = r.label;
  switch (r.kind) {
    case 'gems':
      save.diamonds += r.amount;
      text = `+${r.amount} 💎`;
      break;
    case 'energy':
      save.energy = Math.max(save.energy, MAX_ENERGY);
      save.energyEmptyAt = 0;
      text = 'Energia recarregada!';
      break;
    case 'relic': {
      const rng = new Rng(hashSeed('event-relic', eventInfo().id));
      const relic = rng.pick(RELICS);
      const res = addRelic(relic);
      text = `Relíquia: ${relic.name}${res.duplicate ? ' (+2 💎)' : ''}`;
      break;
    }
    case 'pick': {
      const pick = PICKS.find((p) => p.id === 'crystal')!;
      if (save.picks.includes(pick.id)) {
        save.diamonds += r.amount;
        text = `Você já tem a ${pick.name}: +${r.amount} 💎`;
      } else {
        save.picks.push(pick.id);
        text = `Picareta ${pick.name} desbloqueada!`;
      }
      break;
    }
    case 'skin': {
      const skin = SKINS.find((s) => s.id === 'crystal')!;
      if (save.skins.includes(skin.id)) {
        save.diamonds += r.amount;
        text = `Você já tem ${skin.name}: +${r.amount} 💎`;
      } else {
        save.skins.push(skin.id);
        text = `Skin ${skin.name} desbloqueada!`;
      }
      break;
    }
  }
  persist();
  return text;
}

// ---------- Expedições Especiais ----------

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
    entry: 20,
    reward: 55,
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
    entry: 25,
    reward: 70,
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
    entry: 35,
    reward: 90,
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
    entry: 45,
    reward: 130,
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
