import { describe, expect, it } from 'vitest';
import { minerFrames } from '../src/game/miner.ts';
import { DIG_END, DIG_FRAMES, WALK_FRAMES, digImpact, digMovement, diggingFrame, digSwing, walkFrame } from '../src/game/minerMotion.ts';
import { SOIL_PIECES } from '../src/game/soilArt.ts';

describe('polimento com os desenhos originais', () => {
  it('gera quadros para as três vistas e encaixa o pé de apoio entre dois passos', () => {
    const frames = new Map(minerFrames().map(f => [f.key, f.pose]));
    for (const view of ['front', 'side', 'back']) {
      for (let i = 0; i < WALK_FRAMES; i++) expect(frames.get(`miner:${view}:walk${i}`)?.stride).toBe(1);
      for (let i = 0; i < DIG_FRAMES; i++) expect(frames.get(`miner:${view}:dig${i}`)).toBeDefined();
    }
    expect(walkFrame(0, 110, 110)).toBe(walkFrame(1, 0, 110));
    expect(walkFrame(1, 110, 110)).toBe(walkFrame(2, 0, 110));
  });

  it('sincroniza o quadro de contato e mantém o deslocamento dentro de um turno', () => {
    for (const turn of [62, 110]) {
      const at = digImpact(turn);
      expect(diggingFrame(at - .1, turn)).toBe(3);
      expect(diggingFrame(at, turn)).toBe(4);
      expect(diggingFrame(DIG_END, turn)).toBe(DIG_FRAMES - 1);
      expect(digMovement(at / turn, turn)).toBeCloseTo(.17);
      expect(digMovement(1, turn)).toBeCloseTo(1);
      const steps = Array.from({ length: 11 }, (_, i) => digMovement(i / 10, turn));
      expect(steps).toEqual([...steps].sort((a, b) => a - b));
    }
    expect(digSwing(.32)).toBe(-1);
    expect(digSwing(.5)).toBe(1);
    expect(digSwing(1)).toBe(0);
  });

  it('reparte a superfície da terra em cinco recortes', () => {
    const area = SOIL_PIECES.reduce((acc, part) => {
      const ring = [[32, 30], ...part.edge];
      const sum = ring.reduce((a, [x, y], i) => {
        const [xx, yy] = ring[(i + 1) % ring.length];
        return a + x * yy - y * xx;
      }, 0);
      return acc + Math.abs(sum) / 2;
    }, 0);
    expect(area).toBe(64 * 64);
  });
});
