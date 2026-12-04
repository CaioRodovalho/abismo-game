import { describe, expect, it } from 'vitest';
import { parseLevel } from '../src/core/legend.ts';
import { settle, step } from '../src/core/rules.ts';
import { Floor, Obj, type Dir, type State } from '../src/core/types.ts';

const load = (...rows: string[]) => settle(parseLevel({ rows }));
const run = (s: State, ...m: Dir[]) => m.reduce<State | null>((a, d) => (a ? step(a, d) : null), s);
const pos = (s: State) => [s.p % s.w, Math.floor(s.p / s.w)];
const at = (s: State, x: number, y: number) => s.obj[y * s.w + x];
const fl = (s: State, x: number, y: number) => s.floor[y * s.w + x];

describe('Vagonete', () => {
  it('corre pelo trilho até o fim e o explorador entra onde ele estava', () => {
    const s = run(load('#########', '#@V====.#', '#########'), 1)!;
    expect(at(s, 6, 1)).toBe(Obj.CART);
    expect(at(s, 2, 1)).toBe(Obj.NONE);
    expect(pos(s)).toEqual([2, 1]);
  });
  it('não sai do trilho', () => {
    const s = run(load('#######', '#@V   #', '#######'), 1);
    expect(s).toBeNull();
  });
  it('arrebenta tábuas no caminho e para antes delas', () => {
    const s = run(load('#########', '#@V==Z==#', '#########'), 1)!;
    expect(at(s, 5, 1)).toBe(Obj.NONE);
    expect(at(s, 4, 1)).toBe(Obj.CART);
  });
  it('encostado nas tábuas: arrebenta sem sair do lugar, e o explorador fica', () => {
    const s = run(load('#######', '#@VZ==#', '#######'), 1)!;
    expect(at(s, 3, 1)).toBe(Obj.NONE);
    expect(at(s, 2, 1)).toBe(Obj.CART);
    expect(pos(s)).toEqual([1, 1]);
  });
  it('o explorador não passa pelas tábuas', () => {
    expect(run(load('#####', '#@Z #', '#####'), 1)).toBeNull();
  });
  it('arrebenta a terra que segura uma rocha: a rocha cai', () => {
    const s = run(load('#########', '#    O  #', '#@V==+==#', '#########'), 1)!;
    expect(at(s, 5, 2)).toBe(Obj.ROCK);
    expect(at(s, 4, 2)).toBe(Obj.CART);
  });
  it('atropela rastejador e segue até o fim do trilho', () => {
    const s = run(load('#########', '#@V==z==#', '#########'), 1)!;
    expect(at(s, 7, 1)).toBe(Obj.CART);
    expect(s.obj.some((o) => o === Obj.CRAWLER_L || o === Obj.CRAWLER_R)).toBe(false);
  });
  it('para antes de rocha e diamante', () => {
    expect(at(run(load('########', '#@V==&=#', '########'), 1)!, 4, 1)).toBe(Obj.CART);
    expect(at(run(load('########', '#@V==*=#', '########'), 1)!, 4, 1)).toBe(Obj.CART);
  });
  it('rocha fica apoiada no vagonete (e depois no explorador que entra no lugar dele)', () => {
    const s0 = load('#######', '# O   #', '#@V===#', '#######');
    expect(at(s0, 2, 1)).toBe(Obj.ROCK);
    const s = run(s0, 1)!;
    expect(s.dead).toBeNull();
    expect(at(s, 2, 1)).toBe(Obj.ROCK);
    expect(at(s, 5, 2)).toBe(Obj.CART);
  });
  it('corre na vertical (empurrado para baixo)', () => {
    const s = run(load('#####', '#@  #', '#V  #', '#=  #', '#=  #', '#####'), 2)!;
    expect(at(s, 1, 4)).toBe(Obj.CART);
    expect(pos(s)).toEqual([1, 2]);
  });
});

describe('Agulha', () => {
  it('o vagonete vira na direção da seta', () => {
    const s = run(load('#######', '#@V=y #', '#   = #', '#   = #', '#######'), 1)!;
    expect(at(s, 4, 3)).toBe(Obj.CART);
  });
  it('o explorador pisa e a seta gira no sentido horário', () => {
    let s = load('#####', '#@} #', '#####');
    s = run(s, 1)!;
    expect(fl(s, 2, 1)).toBe(Floor.JUNC_D);
    s = run(s, 1, 3)!;
    expect(fl(s, 2, 1)).toBe(Floor.JUNC_L);
  });
  it('vagonete passando não gira a agulha', () => {
    const s = run(load('########', '#@V=}==#', '########'), 1)!;
    expect(fl(s, 4, 1)).toBe(Floor.JUNC_R);
    expect(at(s, 6, 1)).toBe(Obj.CART);
  });
  it('bomba destrói tábuas', () => {
    const s = run(load('########', '#   @BZ#', '########'), 1, 3, 3, 3)!;
    expect(s.dead).toBeNull();
    expect(at(s, 6, 1)).not.toBe(Obj.PLANKS);
  });
});

import { decodePath, replay } from '../src/core/solver.ts';
import pool from '../src/levels/baked/pool-mine.json';
import levels from '../src/levels/baked/mine.json';

describe('Mina Abandonada na campanha e no Infinito', () => {
  it('toda caverna do banco tem solução válida e usa o vagonete', () => {
    let n = 0;
    for (const tier of pool as { rows: string[]; solution: string }[][]) {
      for (const e of tier) {
        const end = replay(settle(parseLevel({ rows: e.rows })), decodePath(e.solution));
        expect(end?.won).toBe(true);
        expect(e.rows.some((r) => r.includes('V'))).toBe(true);
        n++;
      }
    }
    expect(n).toBeGreaterThan(0);
  });
  it('toda fase gerada da campanha tem vagonete e solução', () => {
    expect((levels as unknown[]).length).toBe(12);
    for (const l of levels as { rows: string[]; solution: string }[]) {
      expect(replay(settle(parseLevel({ rows: l.rows })), decodePath(l.solution))?.won).toBe(true);
      expect(l.rows.some((r) => r.includes('V'))).toBe(true);
    }
  });
});
