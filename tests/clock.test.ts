import { describe, expect, it } from 'vitest';
import { parseCoop, replayCoop } from '../src/core/coop.ts';
import { parseLevel } from '../src/core/legend.ts';
import { isTimed, settle, step } from '../src/core/rules.ts';
import { decodePath } from '../src/core/solver.ts';
import { Obj, WAIT, type State } from '../src/core/types.ts';
import { CAMPAIGN } from '../src/game/campaign.ts';
import { COOP_LEVELS } from '../src/levels/coop.ts';

/** Joga como no jogo de verdade: o passo move só o explorador; o mundo anda no relógio. */
function playRealtime(start: State, path: string): State | null {
  let s: State | null = start;
  for (const d of decodePath(path)) {
    s = step(s!, d, undefined, true);
    if (!s || s.dead || s.won) return s;
    // Um tique do relógio depois de cada passo (só nas cavernas com tempo).
    if (isTimed(start) && d !== WAIT) {
      s = step(s, WAIT, undefined, true);
      if (!s || s.dead || s.won) return s;
    } else if (d === WAIT) continue;
  }
  return s;
}

describe('relógio do mundo independe da velocidade do jogador', () => {
  it('andar não acelera a bomba; só o relógio', () => {
    let s = settle(parseLevel({ rows: ['#######', '#@B   #', '#     #', '#######'] }));
    s = step(s, 1, undefined, true)!; // acende (explorador fica parado)
    const fuse = s.aux[1 * s.w + 2];
    s = step(s, 2, undefined, true)!;
    s = step(s, 1, undefined, true)!;
    s = step(s, 1, undefined, true)!;
    expect(s.aux[1 * s.w + 2]).toBe(fuse); // três passos e o pavio não andou
    s = step(s, WAIT, undefined, true)!;
    expect(s.aux[1 * s.w + 2]).toBe(fuse - 1);
  });
  it('rastejador só anda no relógio', () => {
    let s = settle(parseLevel({ rows: ['########', '#@  c  #', '########'] }));
    const at = () => s.obj.findIndex((o) => o === Obj.CRAWLER_R || o === Obj.CRAWLER_L);
    const before = at();
    s = step(s, 4 as never, undefined, true) ?? s;
    expect(at()).not.toBe(before);
    const mid = at();
    s = step(s, 1, undefined, true)!;
    expect(at()).toBe(mid);
  });
});

describe('todas as fases continuam com solução no relógio novo', () => {
  for (const [region, list] of Object.entries(CAMPAIGN)) {
    it(`campanha: ${region}`, () => {
      for (const lvl of list) {
        if (!lvl.solution) continue;
        const end = playRealtime(settle(parseLevel(lvl)), lvl.solution);
        expect(end?.won, lvl.id).toBe(true);
      }
    });
  }
  it('Modo Juntos (um tique depois de cada passo)', () => {
    for (const lvl of COOP_LEVELS) {
      const start = settle(parseCoop(lvl));
      // Um tique depois de cada passo, menos o último (a fase já terminou).
      const path = isTimed(start) ? [...lvl.solution!].map((c) => c + 'W').join('').slice(0, -1) : lvl.solution!;
      expect(replayCoop(start, path, true)?.won, lvl.id).toBe(true);
    }
  });
});
