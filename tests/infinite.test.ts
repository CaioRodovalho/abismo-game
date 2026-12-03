import { describe, expect, it } from 'vitest';
import { roomRegion } from '../src/game/pool.ts';
import { REGION_ORDER } from '../src/game/regions.ts';

describe('Modo Infinito misturado', () => {
  it('é determinístico pela semente', () => {
    for (let room = 1; room <= 20; room++) expect(roomRegion(1234, room)).toBe(roomRegion(1234, room));
  });
  it('nunca repete a camada da caverna anterior', () => {
    for (const seed of [1, 42, 99999, 31337]) {
      for (let room = 2; room <= 40; room++) expect(roomRegion(seed, room)).not.toBe(roomRegion(seed, room - 1));
    }
  });
  it('usa todas as camadas', () => {
    const seen = new Set(Array.from({ length: 40 }, (_, i) => roomRegion(777, i + 1)));
    expect([...seen].sort()).toEqual([...REGION_ORDER].sort());
  });
});
