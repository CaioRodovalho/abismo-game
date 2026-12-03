import { describe, expect, it } from 'vitest';
import { parseLevel } from '../src/core/legend.ts';
import { doorsOpen, settle, step } from '../src/core/rules.ts';
import { Floor, Obj, type Dir, type State } from '../src/core/types.ts';

const load = (...rows: string[]) => settle(parseLevel({ rows }));
const run = (s: State, ...m: Dir[]) => m.reduce<State | null>((a, d) => (a ? step(a, d) : null), s);
const pos = (s: State) => [s.p % s.w, Math.floor(s.p / s.w)];
const at = (s: State, x: number, y: number) => s.obj[y * s.w + x];

describe('Cogumelo-mola', () => {
  it('salta por cima de espinhos e cai duas casas adiante', () => {
    const s = run(load('########', '#@m^  E#', '########'), 1)!;
    expect(s.dead).toBeNull();
    expect(pos(s)).toEqual([4, 1]);
  });
  it('salta por cima de uma rocha e da lava', () => {
    expect(pos(run(load('#######', '#@mO  #', '#######'), 1)!)).toEqual([4, 1]);
    const lava = run(load('#######', '#@mL  #', '#######'), 1)!;
    expect(lava.dead).toBeNull();
    expect(pos(lava)).toEqual([4, 1]);
  });
  it('não atravessa parede: fica no cogumelo', () => {
    expect(pos(run(load('#######', '#@m#  #', '#######'), 1)!)).toEqual([2, 1]);
  });
  it('funciona na vertical também', () => {
    const s = run(load('####', '#@##', '#m##', '#^##', '# ##', '####'), 2)!;
    expect(pos(s)).toEqual([1, 4]);
  });
  it('encadeia em outro cogumelo', () => {
    expect(pos(run(load('##########', '#@m^m^  E#', '##########'), 1)!)).toEqual([6, 1]);
  });
  it('cai em espinhos se a casa de pouso for espinho', () => {
    expect(run(load('#######', '#@m ^ #', '#######'), 1)!.dead).toBe('spikes');
  });
});

describe('Caixote', () => {
  it('empurra para cima e para baixo (rocha não deixa)', () => {
    const s = run(load('#####', '#   #', '# C #', '# @ #', '#####'), 0)!;
    expect(at(s, 2, 1)).toBe(Obj.CRATE);
    expect(pos(s)).toEqual([2, 2]);
  });
  it('não cai com a gravidade', () => {
    const s = load('#####', '# C #', '#   #', '#@  #', '#####');
    expect(at(s, 2, 1)).toBe(Obj.CRATE);
  });
  it('aperta a placa e abre a porta', () => {
    const s = run(load('######', '#@Cp|#', '######'), 1)!;
    expect(doorsOpen(s)).toBe(true);
  });
  it('queima na lava (a lava continua)', () => {
    const s = run(load('######', '#@CL #', '######'), 1)!;
    expect(at(s, 3, 1)).toBe(Obj.NONE);
    expect(s.floor[1 * s.w + 3]).toBe(Floor.LAVA);
  });
  it('rocha pode ficar em cima do caixote', () => {
    const s = load('#####', '# O #', '# C #', '#@  #', '#####');
    expect(at(s, 2, 1)).toBe(Obj.ROCK);
  });
  it('não empurra dois caixotes seguidos', () => {
    expect(run(load('#######', '#@CC  #', '#######'), 1)).toBeNull();
  });
});

import { decodePath, replay } from '../src/core/solver.ts';
import pool from '../src/levels/baked/pool-fungi.json';

describe('Gruta dos Cogumelos no Infinito', () => {
  it('toda caverna do banco tem solução válida', () => {
    let n = 0;
    for (const tier of pool as { rows: string[]; solution: string }[][]) {
      for (const e of tier) {
        const end = replay(settle(parseLevel({ rows: e.rows })), decodePath(e.solution));
        expect(end?.won).toBe(true);
        n++;
      }
    }
    expect(n).toBeGreaterThan(0);
  });
});
