import { hashSeed } from '../core/rng.ts';
import type { Level, RegionId } from '../core/types.ts';
import crystal from '../levels/baked/crystal.json';
import fire from '../levels/baked/fire.json';
import forest from '../levels/baked/forest.json';
import fungi from '../levels/baked/fungi.json';
import handmadePar from '../levels/baked/handmade.json';
import ice from '../levels/baked/ice.json';
import mine from '../levels/baked/mine.json';
import hive from '../levels/baked/hive.json';
import ruins from '../levels/baked/ruins.json';
import shadow from '../levels/baked/shadow.json';
import { HANDMADE } from '../levels/handmade.ts';
import { caveName } from '../levels/progression.ts';
import { REGION_ORDER, REGIONS } from './regions.ts';
import { save } from './save.ts';

const BAKED: Record<RegionId, Level[]> = {
  forest: forest as Level[],
  ice: ice as Level[],
  fire: fire as Level[],
  crystal: crystal as Level[],
  fungi: fungi as Level[],
  mine: mine as Level[],
  shadow: shadow as Level[],
  ruins: ruins as Level[],
  hive: hive as Level[],
};

function assemble(region: RegionId): Level[] {
  const used = new Set(HANDMADE[region].map((l) => l.name));
  const generated = BAKED[region].map((l) => {
    let name = '';
    for (let k = 0; k < 50; k++) {
      name = caveName(region, hashSeed(l.id, k));
      if (!used.has(name)) break;
    }
    used.add(name);
    return { ...l, name };
  });
  const par = handmadePar as Record<string, { par: number; solution: string }>;
  const hand = HANDMADE[region].map((l) => ({ ...l, ...par[l.id] }));
  return [...hand, ...generated];
}

export const CAMPAIGN: Record<RegionId, Level[]> = {
  forest: assemble('forest'),
  ice: assemble('ice'),
  fire: assemble('fire'),
  crystal: assemble('crystal'),
  fungi: assemble('fungi'),
  mine: assemble('mine'),
  shadow: assemble('shadow'),
  ruins: assemble('ruins'),
  hive: assemble('hive'),
};

export const completedIn = (region: RegionId) => CAMPAIGN[region].filter((l) => (save.stars[l.id] ?? 0) > 0).length;
export const starsIn = (region: RegionId) => CAMPAIGN[region].reduce((a, l) => a + (save.stars[l.id] ?? 0), 0);

export function previousRegion(region: RegionId): RegionId | null {
  const i = REGION_ORDER.indexOf(region);
  return i > 0 ? REGION_ORDER[i - 1] : null;
}

/** Libera automaticamente regiões cujo requisito de progresso foi cumprido. */
export function refreshUnlocks(): RegionId[] {
  const fresh: RegionId[] = [];
  for (const r of REGION_ORDER) {
    if (save.unlocked.includes(r)) continue;
    const prev = previousRegion(r);
    if (prev && save.unlocked.includes(prev) && completedIn(prev) >= REGIONS[r].unlockAfter) {
      save.unlocked.push(r);
      fresh.push(r);
    }
  }
  return fresh;
}

/** Uma fase está disponível se é a primeira ou se a anterior foi concluída. */
export function levelOpen(region: RegionId, index: number): boolean {
  if (!save.unlocked.includes(region)) return false;
  if (index === 0) return true;
  return (save.stars[CAMPAIGN[region][index - 1].id] ?? 0) > 0;
}

export function starsFor(level: Level, moves: number): number {
  const par = level.par ?? moves;
  if (moves <= par) return 3;
  if (moves <= Math.ceil(par * 1.35) + 2) return 2;
  return 1;
}
