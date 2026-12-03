import { describe, expect, it } from 'vitest';
import { coopStep, parseCoop, posOf, replayCoop, solveCoop, type Who } from '../src/core/coop.ts';
import { doorsOpen, settle } from '../src/core/rules.ts';
import { Floor, Obj, ROLE, type Dir, type State } from '../src/core/types.ts';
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

describe('Modo Juntos: regras', () => {
  it('cada jogador move só o próprio explorador', () => {
    const s = run(load('######', '#1  2#', '######'), [1, L])!;
    expect(xy(s, posOf(s, 0))).toEqual([1, 1]);
    expect(xy(s, posOf(s, 1))).toEqual([3, 1]);
  });
  it('um explorador bloqueia o outro', () => {
    expect(run(load('#####', '#12 #', '#####'), [0, R])).toBeNull();
  });
  it('Brasa atravessa lava; Geada morre nela', () => {
    const s = run(load('######', '#1L 2#', '######'), [0, R])!;
    expect(s.dead).toBeNull();
    const t = run(load('######', '#1 L2#', '######'), [1, L])!;
    expect(t.dead).toBe('lava');
  });
  it('Geada não escorrega no gelo; Brasa escorrega', () => {
    const g = run(load('#######', '#2~~~ #', '#1    #', '#######'), [1, R])!;
    expect(xy(g, posOf(g, 1))).toEqual([2, 1]);
    const b = run(load('#######', '#1~~~ #', '#2    #', '#######'), [0, R])!;
    expect(xy(b, posOf(b, 0))).toEqual([5, 1]);
  });
  it('gelo rachado: quebra com a Brasa, aguenta a Geada', () => {
    const b = run(load('######', '#1f  #', '#2   #', '######'), [0, R], [0, R])!;
    expect(b.floor[1 * b.w + 2]).toBe(Floor.SPIKES);
    const g = run(load('######', '#2f  #', '#1   #', '######'), [1, R], [1, R])!;
    expect(g.floor[1 * g.w + 2]).toBe(Floor.FRAGILE);
  });
  it('só a Brasa acende bombas', () => {
    expect(run(load('######', '#2B  #', '#1   #', '######'), [1, R])).toBeNull();
    const s = run(load('######', '#1B  #', '#2   #', '######'), [0, R])!;
    expect(s.aux[1 * s.w + 2]).toBeGreaterThan(0);
  });
  it('explorador em pé na placa abre a porta', () => {
    const s = load('#######', '#1p|  #', '#2    #', '#######');
    expect(doorsOpen(s)).toBe(false);
    const t = run(s, [0, R])!;
    expect(doorsOpen(t)).toBe(true);
  });
  it('a chave pega por um serve para o outro', () => {
    const s = run(load('#######', '#1K   #', '#2G   #', '#######'), [0, R], [1, R])!;
    expect(s.keys).toBe(0);
    expect(s.obj[2 * s.w + 2]).toBe(Obj.NONE);
  });
  it('rocha caindo esmaga a Geada também', () => {
    const s = run(load('#####', '# O #', '# O #', '#2. #', '#1  #', '#####'), [1, R])!;
    expect(s.dead).toBe('crush');
  });
  it('vence só com os dois na saída', () => {
    const both = run(load('#######', '#1EE2 #', '#######'), [0, R])!;
    expect(both.won).toBe(false);
    const done = run(both, [1, L])!;
    expect(done.won).toBe(true);
  });
  it('interruptor não levanta barreira debaixo do outro', () => {
    // Barreira vermelha abaixada (flip=false → vermelha levantada). Usa azul: abaixada no início.
    const s = load('#######', '#1S   #', '#2b   #', '#######');
    const t = run(s, [1, R])!; // Geada em cima da barreira azul (abaixada)
    const u = run(t, [0, R])!; // Brasa pisa no interruptor: não pode levantar a azul
    expect(u.flip).toBe(false);
  });
});


describe('Modo Juntos: fases', () => {
  for (const lvl of COOP_LEVELS) {
    it(`${lvl.id} "${lvl.name}": a solução de referência vence`, () => {
      const end = replayCoop(settle(parseCoop(lvl)), lvl.solution!);
      expect(end?.won).toBe(true);
      expect(lvl.solution!.length).toBe(lvl.par);
    });
    it(`${lvl.id}: precisa dos dois papéis`, () => {
      const twoFire = settle(parseCoop(lvl));
      twoFire.role2 = ROLE.FIRE;
      const twoFrost = settle(parseCoop(lvl));
      twoFrost.role = ROLE.FROST;
      expect(solveCoop(twoFire, 300_000).path).toBeNull();
      expect(solveCoop(twoFrost, 300_000).path).toBeNull();
    });
  }
});
