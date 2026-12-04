import { describe, expect, it } from 'vitest';
import { coopStep, parseCoop, posOf, replayCoop, solvableOneAtATime, type Who } from '../src/core/coop.ts';
import { doorsOpen, settle } from '../src/core/rules.ts';
import { Floor, Obj, type Dir, type State } from '../src/core/types.ts';
import { COOP_LEVELS } from '../src/levels/coop.ts';

const R = 1,
  L = 3;
const load = (...rows: string[]) => parseCoop({ rows });
function run(s: State, ...moves: [Who, Dir][]) {
  let cur: State | null = s;
  for (const [who, d] of moves) {
    cur = coopStep(cur!, who, d);
    if (!cur) return null;
    if (cur.dead) return cur;
  }
  return cur;
}
const xy = (s: State, i: number) => [i % s.w, Math.floor(i / s.w)];

describe('Modo Juntos: regras (os dois exploradores são iguais)', () => {
  it('cada jogador move só o próprio explorador', () => {
    const s = run(load('######', '#1  2#', '######'), [1, L])!;
    expect(xy(s, posOf(s, 0))).toEqual([1, 1]);
    expect(xy(s, posOf(s, 1))).toEqual([3, 1]);
  });
  it('um explorador bloqueia o outro', () => {
    expect(run(load('#####', '#12 #', '#####'), [0, R])).toBeNull();
  });
  it('as mecânicas valem igual para os dois: lava mata qualquer um', () => {
    expect(run(load('######', '#1L 2#', '######'), [0, R])!.dead).toBe('lava');
    expect(run(load('######', '#1 L2#', '######'), [1, L])!.dead).toBe('lava');
  });
  it('os dois escorregam no gelo', () => {
    const g = run(load('#######', '#2~~~ #', '#1    #', '#######'), [1, R])!;
    expect(xy(g, posOf(g, 1))).toEqual([5, 1]);
  });
  it('um serve de freio para o outro no gelo', () => {
    const g = run(load('#######', '#1~~~2#', '#######'), [0, R])!;
    expect(xy(g, posOf(g, 0))).toEqual([4, 1]);
  });
  it('explorador em pé na placa abre a porta', () => {
    const s = load('#######', '#1p|  #', '#2    #', '#######');
    expect(doorsOpen(s)).toBe(false);
    expect(doorsOpen(run(s, [0, R])!)).toBe(true);
  });
  it('a chave que um pega serve para o outro', () => {
    const s = run(load('#######', '#1K   #', '#2G   #', '#######'), [0, R], [1, R])!;
    expect(s.keys).toBe(0);
    expect(s.obj[2 * s.w + 2]).toBe(Obj.NONE);
  });
  it('rochas empilhadas esmagam qualquer um dos dois', () => {
    expect(run(load('#####', '# O #', '# O #', '#2. #', '#1  #', '#####'), [1, R])!.dead).toBe('crush');
  });
  it('vence só com os dois na saída', () => {
    const both = run(load('#######', '#1EE2 #', '#######'), [0, R])!;
    expect(both.won).toBe(false);
    expect(run(both, [1, L])!.won).toBe(true);
  });
  it('interruptor não levanta barreira debaixo do outro', () => {
    const s = load('#######', '#1S   #', '#2b   #', '#######');
    const u = run(run(s, [1, R])!, [0, R])!;
    expect(u.flip).toBe(false);
    expect(u.floor[1 * u.w + 2]).toBe(Floor.SWITCH);
  });
});

describe('Modo Juntos: fases', () => {
  for (const lvl of COOP_LEVELS) {
    it(`${lvl.id} "${lvl.name}": a solução de referência vence`, () => {
      const end = replayCoop(settle(parseCoop(lvl)), lvl.solution!);
      expect(end?.won).toBe(true);
      expect(lvl.solution!.length).toBe(lvl.par);
    });
    it(`${lvl.id}: um precisa do outro (não dá para resolver um de cada vez)`, () => {
      const s = settle(parseCoop(lvl));
      expect(solvableOneAtATime(s, 0)).toBe(false);
      expect(solvableOneAtATime(s, 1)).toBe(false);
    }, 90_000);
    it(`${lvl.id}: cabe na tela em pé (no máximo 9 colunas)`, () => {
      expect(Math.max(...lvl.rows.map((r) => r.length))).toBeLessThanOrEqual(9);
    });
  }
});
