import { hashSeed, Rng } from '../core/rng.ts';
import type { Level, RegionId } from '../core/types.ts';
import crystal from '../levels/baked/pool-crystal.json';
import fire from '../levels/baked/pool-fire.json';
import forest from '../levels/baked/pool-forest.json';
import fungi from '../levels/baked/pool-fungi.json';
import ice from '../levels/baked/pool-ice.json';
import mine from '../levels/baked/pool-mine.json';
import hive from '../levels/baked/pool-hive.json';
import ruins from '../levels/baked/pool-ruins.json';
import shadow from '../levels/baked/pool-shadow.json';
import { mirrorLevel } from '../levels/mirror.ts';
import { caveName } from '../levels/progression.ts';
import { REGION_ORDER } from './regions.ts';

/**
 * Banco de cavernas pré-geradas da Expedição (6 faixas de dificuldade).
 * Cada expedição embaralha o banco com a própria semente e espelha metade das salas,
 * então duas expedições raramente se repetem. Depois do banco, entra o gerador em tempo real.
 */
type PoolEntry = { rows: string[]; par: number; solution: string; w: number; h: number };
const POOLS: Record<RegionId, PoolEntry[][]> = {
  forest: forest as PoolEntry[][],
  ice: ice as PoolEntry[][],
  fire: fire as PoolEntry[][],
  crystal: crystal as PoolEntry[][],
  fungi: fungi as PoolEntry[][],
  mine: mine as PoolEntry[][],
  shadow: shadow as PoolEntry[][],
  ruins: ruins as PoolEntry[][],
  hive: hive as PoolEntry[][],
};

const ROOMS_PER_TIER = 4;

/**
 * Modo Infinito: cada caverna sorteia uma camada (todas, liberadas ou não).
 * Determinístico pela semente, e nunca repete a camada da caverna anterior.
 */
export function roomRegion(seed: number, room: number): RegionId {
  let prev: RegionId | null = null;
  let r: RegionId = REGION_ORDER[0];
  for (let i = 1; i <= room; i++) {
    const options = REGION_ORDER.filter((x) => x !== prev);
    r = new Rng(hashSeed(seed, 'mix', i)).pick(options);
    prev = r;
  }
  return r;
}

export function poolRoom(region: RegionId, room: number, seed: number): Level | null {
  const tiers = POOLS[region];
  const last = tiers.length - 1;
  const t = Math.min(last, Math.floor((room - 1) / ROOMS_PER_TIER));
  const k = room - 1 - t * ROOMS_PER_TIER;
  const tier = tiers[t];
  if (!tier || k >= tier.length) return null;
  const order = new Rng(hashSeed(seed, region, t)).shuffle(tier.map((_, i) => i));
  const e = tier[order[k]];
  const s = hashSeed(seed, room);
  const level: Level = {
    id: `exp-${region}-${room}`,
    region,
    name: caveName(region, s),
    w: e.w,
    h: e.h,
    rows: e.rows,
    par: e.par,
    solution: e.solution,
  };
  return new Rng(s).chance(0.5) ? mirrorLevel(level) : level;
}

/**
 * Plano B instantâneo para as cavernas fundas: quando a caverna gerada em tempo real
 * ainda não ficou pronta, usa uma da faixa mais difícil do banco. A cada volta pela faixa
 * a ordem é embaralhada de novo (e o espelhamento muda), para não ficar óbvio.
 */
export function poolFallback(region: RegionId, room: number, seed: number): Level {
  const tiers = POOLS[region];
  let t = tiers.length - 1;
  while (t > 0 && !tiers[t].length) t--;
  const tier = tiers[t];
  const lap = Math.floor(room / tier.length);
  const order = new Rng(hashSeed(seed, region, 'lap', lap)).shuffle(tier.map((_, i) => i));
  const e = tier[order[room % tier.length]];
  const s = hashSeed(seed, room, 'b');
  const level: Level = { id: `exp-${region}-${room}`, region, name: caveName(region, s), w: e.w, h: e.h, rows: e.rows, par: e.par, solution: e.solution };
  return (lap + room) % 2 ? mirrorLevel(level) : level;
}

/**
 * Puzzle diário: uma caverna da faixa mais difícil, escolhida pela data
 * (a mesma para todos os jogadores no mesmo dia), com região rotativa.
 */
export function dailyLevel(day: string): Level {
  const seed = hashSeed('daily', day);
  const rng = new Rng(seed);
  const regions: RegionId[] = ['forest', 'ice', 'fire', 'crystal'];
  const region = regions[Math.floor(Date.parse(day) / 86400000) % regions.length] ?? rng.pick(regions);
  const tiers = POOLS[region];
  const tier = tiers[tiers.length - 1].length ? tiers[tiers.length - 1] : tiers[tiers.length - 2];
  const e = tier[rng.int(0, tier.length - 1)];
  const level: Level = {
    id: `daily-${day}`,
    region,
    name: caveName(region, seed),
    w: e.w,
    h: e.h,
    rows: e.rows,
    par: e.par,
    solution: e.solution,
  };
  return rng.chance(0.5) ? mirrorLevel(level) : level;
}

/** Uma caverna específica do banco (usada pelas Expedições Especiais). */
export function poolEntry(region: RegionId, tier: number, index: number, mirror: boolean, id: string, name: string): Level {
  const tiers = POOLS[region];
  const t = tiers[Math.min(tier, tiers.length - 1)];
  const e = t[index % t.length];
  const level: Level = { id, region, name, w: e.w, h: e.h, rows: e.rows, par: e.par, solution: e.solution };
  return mirror ? mirrorLevel(level) : level;
}
