import { describe, expect, it } from 'vitest';
import { parseLevel } from '../src/core/legend.ts';
import { settle, step } from '../src/core/rules.ts';
import { Obj, type Dir, type State } from '../src/core/types.ts';

const load = (...rows: string[]) => settle(parseLevel({ rows }));
const run = (s: State, ...m: Dir[]) => m.reduce<State | null>((a, d) => (a ? step(a, d) : null), s);
const at = (s: State, x: number, y: number) => s.obj[y * s.w + x];
const pos = (s: State) => [s.p % s.w, Math.floor(s.p / s.w)];

describe('Mel', () => {
  it('rocha que cai no mel gruda e não cai mais', () => {
    const s = load('#####', '# O #', '#   #', '# H #', '#   #', '#@  #', '#####');
    expect(at(s, 2, 3)).toBe(Obj.ROCK);
  });
  it('rocha grudada vira plataforma: dá para passar embaixo dela', () => {
    let s = load('#####', '#   #', '# Q #', '#@  #', '#####');
    s = run(s, 1)!;
    expect(s.dead).toBeNull();
    expect(pos(s)).toEqual([2, 3]);
    expect(at(s, 2, 2)).toBe(Obj.ROCK);
  });
  it('empurrada para fora do mel, a rocha volta a cair', () => {
    let s = load('######', '#@Q  #', '#.#  #', '######');
    s = run(s, 1)!;
    expect(at(s, 3, 2)).toBe(Obj.ROCK);
  });
  it('quem pisa no mel gruda: o próximo gesto só solta', () => {
    let s = load('#####', '#@H #', '#####');
    s = run(s, 1)!;
    expect(s.sticky).toBe(true);
    s = run(s, 1)!;
    expect(pos(s)).toEqual([2, 1]);
    expect(s.sticky).toBe(false);
    s = run(s, 1)!;
    expect(pos(s)).toEqual([3, 1]);
  });
  it('o deslize no gelo para no mel', () => {
    const s = run(load('#######', '#@~~H #', '#######'), 1)!;
    expect(pos(s)).toEqual([4, 1]);
    expect(s.sticky).toBe(true);
  });
});

describe('Vespa', () => {
  it('voa na vertical e volta ao bater', () => {
    let s = load('#####', '#   #', '#   #', '# W #', '#@  #', '#####');
    s = run(s, 4)!;
    expect(at(s, 2, 2)).toBe(Obj.WASP_U);
    s = run(s, 4)!;
    expect(at(s, 2, 1)).toBe(Obj.WASP_U);
    s = run(s, 4)!;
    expect(at(s, 2, 1)).toBe(Obj.WASP_D);
    s = run(s, 4)!;
    expect(at(s, 2, 2)).toBe(Obj.WASP_D);
  });
  it('não cai: fica no ar sem gravidade', () => {
    const s = load('#####', '# W #', '#   #', '#   #', '#@  #', '#####');
    expect(at(s, 2, 1)).toBe(Obj.WASP_U);
  });
  it('encostar na vespa pica (fatal)', () => {
    const s = run(load('#####', '#@W #', '#.  #', '#####'), 1)!;
    expect(s.dead).toBe('sting');
  });
  it('a vespa voando em cima do explorador pica', () => {
    const s = run(load('#####', '# M #', '#   #', '#@  #', '#####'), 1, 4)!;
    expect(s.dead).toBe('sting');
  });
  it('presa no mel não voa mais', () => {
    let s = load('#####', '#   #', '# M #', '# H #', '#   #', '#@  #', '#####');
    s = run(s, 4, 4, 4)!;
    expect(at(s, 2, 3)).toBe(Obj.WASP_D);
  });
  it('rocha caindo esmaga a vespa (vira diamante)', () => {
    let s = load('#####', '# O #', '# . #', '#@  #', '# M #', '#   #', '#####');
    // Cava a terra que segurava a rocha e sai de baixo: a rocha cai sobre a vespa.
    s = run(s, 1, 0, 3)!;
    expect(s.dead).toBeNull();
    const gemOrWasp = [...s.obj].filter((o) => o === Obj.GEM).length;
    expect(gemOrWasp).toBe(1);
  });
});
