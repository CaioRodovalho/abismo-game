import { describe, expect, it } from 'vitest';
import { parseLevel } from '../src/core/legend.ts';
import { settle, step } from '../src/core/rules.ts';
import { Obj, type Dir, type State } from '../src/core/types.ts';

const load = (...rows: string[]) => settle(parseLevel({ rows }));
const run = (s: State, ...m: Dir[]) => m.reduce<State | null>((a, d) => (a ? step(a, d) : null), s);
const at = (s: State, x: number, y: number) => s.obj[y * s.w + x];
const pos = (s: State) => [s.p % s.w, Math.floor(s.p / s.w)];

describe('Pedra-pluma', () => {
  it('cai para cima até bater', () => {
    const s = load('#####', '#   #', '#   #', '# o #', '#@  #', '#####');
    expect(at(s, 2, 1)).toBe(Obj.FLOAT);
  });
  it('terra em cima segura a pedra-pluma', () => {
    const s = load('#####', '# . #', '# o #', '#@  #', '#####');
    expect(at(s, 2, 2)).toBe(Obj.FLOAT);
  });
  it('cavar a terra de cima e sair de lado solta a pedra-pluma', () => {
    // Explorador cava a terra (2,2) por cima da pedra e sai para a esquerda.
    let s = load('#####', '#   #', '#@. #', '# o #', '#####');
    s = run(s, 1)!;
    expect(pos(s)).toEqual([2, 2]);
    expect(at(s, 2, 3)).toBe(Obj.FLOAT); // segurando com os pés
    s = run(s, 3)!;
    expect(at(s, 2, 1)).toBe(Obj.FLOAT);
  });
  it('subir com a pedra-pluma embaixo esmaga (ela já está caindo)', () => {
    const s = run(load('#####', '#   #', '# @ #', '# o #', '#####'), 0)!;
    expect(s.dead).toBe('crush');
  });
  it('duas pedras-pluma empilhadas embaixo esmagam', () => {
    const s = run(load('#####', '#@. #', '# o #', '# o #', '#####'), 1)!;
    expect(s.dead).toBe('crush');
  });
  it('empurra de lado e aperta placa', () => {
    const s = run(load('#######', '#@o p #', '#.#.#.#', '#  |  #', '#######'), 1, 1)!;
    expect(at(s, 4, 1)).toBe(Obj.FLOAT);
    expect(s.dead).toBeNull();
  });
  it('não empurra na vertical', () => {
    expect(run(load('#####', '#   #', '# @ #', '# o #', '# . #', '#####'), 2)).toBeNull();
  });
  it('subindo esmaga o rastejador (vira diamante)', () => {
    const s = load('#####', '# c #', '#   #', '# o #', '#@  #', '#####');
    expect(at(s, 2, 1)).toBe(Obj.GEM);
  });
});

describe('Runa da gravidade', () => {
  it('pisar inverte a gravidade: a rocha cai para cima', () => {
    let s = load('######', '#    #', '#  O #', '#@U  #', '######');
    // A rocha (3,2) estava apoiada na... nada: cai para baixo primeiro.
    expect(at(s, 3, 3)).toBe(Obj.ROCK);
    s = run(s, 1)!;
    expect(s.grav).toBe(true);
    expect(at(s, 3, 1)).toBe(Obj.ROCK);
  });
  it('pisar de novo desvira', () => {
    let s = load('#######', '#     #', '#@U O #', '#######');
    s = run(s, 1)!;
    expect(at(s, 4, 1)).toBe(Obj.ROCK);
    s = run(s, 3, 1)!;
    expect(s.grav).toBe(false);
    expect(at(s, 4, 2)).toBe(Obj.ROCK);
  });
  it('com a gravidade invertida a pedra-pluma cai para baixo e afunda na lava', () => {
    const s = run(load('#####', '#@Uo#', '#  L#', '#####'), 1)!;
    expect(at(s, 3, 2)).toBe(Obj.NONE);
    expect(s.floor[2 * s.w + 3]).toBe(0);
  });
  it('inverter com a rocha empilhada embaixo esmaga', () => {
    // Pisa na runa em cima de uma pilha de duas rochas: a pilha "cai" para cima nele.
    const s = run(load('#####', '#@U #', '# O #', '# O #', '#####'), 1)!;
    expect(s.dead).toBe('crush');
  });
  it('rocha que cai para cima segura no explorador parado', () => {
    // Explorador em pé na runa, em cima de uma rocha: invertendo, ela encosta nele mas não esmaga.
    let s = run(load('######', '#@U  #', '# O  #', '# .  #', '######'), 1)!;
    expect(s.dead).toBeNull();
    expect(at(s, 2, 2)).toBe(Obj.ROCK);
    s = run(s, 1)!;
    expect(at(s, 2, 1)).toBe(Obj.ROCK);
  });
});

import { decodePath, replay } from '../src/core/solver.ts';
import { HANDMADE } from '../src/levels/handmade.ts';
import pool from '../src/levels/baked/pool-ruins.json';
import levels from '../src/levels/baked/ruins.json';

describe('Ruínas Invertidas na campanha e no Infinito', () => {
  it('tutoriais têm runa ou pedra-pluma', () => {
    expect(HANDMADE.ruins.length).toBe(4);
    for (const l of HANDMADE.ruins) expect(l.rows.some((r) => r.includes('U') || r.includes('o'))).toBe(true);
  });
  it('toda fase gerada tem solução e inverte a gravidade', () => {
    expect((levels as unknown[]).length).toBe(12);
    for (const l of levels as { rows: string[]; solution: string }[]) {
      const end = replay(settle(parseLevel({ rows: l.rows })), decodePath(l.solution));
      expect(end?.won).toBe(true);
      expect(l.rows.some((r) => r.includes('U'))).toBe(true);
    }
  });
  it('toda caverna do banco tem solução válida', () => {
    let n = 0;
    for (const tier of pool as { rows: string[]; solution: string }[][])
      for (const e of tier) {
        expect(replay(settle(parseLevel({ rows: e.rows })), decodePath(e.solution))?.won).toBe(true);
        n++;
      }
    expect(n).toBeGreaterThan(0);
  });
});
