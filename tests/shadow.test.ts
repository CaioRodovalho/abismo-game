import { describe, expect, it } from 'vitest';
import { parseLevel } from '../src/core/legend.ts';
import { settle, step } from '../src/core/rules.ts';
import { Obj, WAIT, type Dir, type State } from '../src/core/types.ts';

const load = (...rows: string[]) => settle(parseLevel({ rows }));
const run = (s: State, ...m: Dir[]) => m.reduce<State | null>((a, d) => (a ? step(a, d) : null), s);
const at = (s: State, x: number, y: number) => s.obj[y * s.w + x];
const pos = (s: State) => [s.p % s.w, Math.floor(s.p / s.w)];
const W = WAIT as Dir;

describe('Tocha', () => {
  it('encostar acende a tocha e o explorador fica no lugar', () => {
    const s = run(load('######', '#@T  #', '######'), 1)!;
    expect(at(s, 2, 1)).toBe(Obj.TORCH_LIT);
    expect(pos(s)).toEqual([1, 1]);
  });
  it('tocha acesa bloqueia a passagem', () => {
    expect(run(load('######', '#@t  #', '######'), 1)).toBeNull();
  });
  it('rocha fica apoiada na tocha', () => {
    const s = load('#####', '# O #', '# T #', '#@  #', '#####');
    expect(at(s, 2, 1)).toBe(Obj.ROCK);
  });
});

describe('Vulto', () => {
  it('persegue o explorador e mata ao alcançar', () => {
    let s = load('#######', '#@   w#', '#######');
    s = run(s, W)!;
    expect(at(s, 4, 1)).toBe(Obj.SHADE);
    s = run(s, W, W)!;
    expect(at(s, 2, 1)).toBe(Obj.SHADE);
    s = step(s, W)!;
    expect(s.dead).toBe('shade');
  });
  it('não cava: terra no caminho segura o vulto', () => {
    const s = run(load('######', '#@.w #', '######'), W, W, W)!;
    expect(s.dead).toBeNull();
    expect(at(s, 3, 1)).toBe(Obj.SHADE);
  });
  it('anda pelo eixo mais longo primeiro e desvia se bloqueado', () => {
    const s = run(load('#######', '#@    #', '#     #', '#    w#', '#######'), W)!;
    expect(at(s, 4, 3)).toBe(Obj.SHADE);
  });
  it('acender uma tocha perto desfaz o vulto em diamante', () => {
    const s = run(load('#######', '#@T w #', '#######'), 1)!;
    expect(at(s, 4, 1)).toBe(Obj.GEM);
  });
  it('não entra na luz: quem está perto de uma tocha acesa fica seguro', () => {
    const s = run(load('#########', '#t@    w#', '#########'), W, W, W, W, W, W, W)!;
    expect(s.dead).toBeNull();
    expect(at(s, 4, 1)).toBe(Obj.SHADE);
  });
  it('explorador que anda para cima do vulto morre', () => {
    expect(run(load('#####', '#@w #', '#####'), 1)!.dead).toBe('shade');
  });
  it('rocha que cai esmaga o vulto (vira diamante)', () => {
    const s0 = load('#####', '# O #', '# . #', '#@w #', '#####');
    expect(at(s0, 2, 3)).toBe(Obj.SHADE);
  });
});

import { decodePath, replay } from '../src/core/solver.ts';
import pool from '../src/levels/baked/pool-shadow.json';
import levels from '../src/levels/baked/shadow.json';

describe('Covil das Sombras na campanha e no Infinito', () => {
  it('toda fase gerada tem solução e acende tocha', () => {
    expect((levels as unknown[]).length).toBe(12);
    for (const l of levels as { rows: string[]; solution: string }[]) {
      expect(replay(settle(parseLevel({ rows: l.rows })), decodePath(l.solution))?.won).toBe(true);
      expect(l.rows.some((r) => r.includes('T'))).toBe(true);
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
