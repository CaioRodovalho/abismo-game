import { describe, expect, it } from 'vitest';
import { parseLevel } from '../src/core/legend.ts';
import { settle } from '../src/core/rules.ts';
import { decodePath, replay } from '../src/core/solver.ts';
import { poolFallback, poolRoom, roomRegion } from '../src/game/pool.ts';
import { REGION_ORDER } from '../src/game/regions.ts';

describe('Infinito: plano B das cavernas fundas', () => {
  it('sempre devolve uma caverna com solução, em qualquer região e profundidade', () => {
    for (const r of REGION_ORDER) {
      for (let room = 20; room < 140; room += 7) {
        const l = poolFallback(r, room, 12345);
        const end = replay(settle(parseLevel(l)), decodePath(l.solution!));
        expect(end?.won, `${r} caverna ${room}`).toBe(true);
      }
    }
  });
  it('não repete a mesma caverna em sequência numa volta pela faixa', () => {
    const seen = new Set<string>();
    for (let room = 0; room < 9; room++) seen.add(poolFallback('mine', room, 7).rows.join('|'));
    expect(seen.size).toBeGreaterThan(5);
  });
  it('o banco acaba lá pela caverna 30 (depois disso entra o gerador adiantado)', () => {
    let first = 1;
    while (first < 400 && poolRoom(roomRegion(99, first), first, 99)) first++;
    expect(first).toBeGreaterThan(20);
    expect(first).toBeLessThan(60);
  });
});
