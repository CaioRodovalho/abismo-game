import { parseLevel } from '../core/legend.ts';
import { settle } from '../core/rules.ts';
import { decodePath, replay } from '../core/solver.ts';
import type { Level } from '../core/types.ts';

const SWAP: Record<string, string> = { '>': '<', '<': '>', c: 'q', q: 'c', '}': '{', '{': '}', x: 'z', z: 'x' };

/**
 * Espelha a fase na horizontal (as regras são simétricas, a gravidade é vertical).
 * A solução espelhada é conferida; se algo não bater, devolve a fase original.
 */
export function mirrorLevel(l: Level): Level {
  const rows = l.rows.map((r) => [...r].reverse().map((ch) => SWAP[ch] ?? ch).join(''));
  const solution = l.solution ? [...l.solution].map((c) => (c === 'L' ? 'R' : c === 'R' ? 'L' : c)).join('') : undefined;
  const m: Level = { ...l, rows, solution };
  if (solution) {
    const end = replay(settle(parseLevel(m)), decodePath(solution));
    if (!end?.won) return l;
  }
  return m;
}
