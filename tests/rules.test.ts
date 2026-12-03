import { describe, expect, it } from 'vitest';
import { applyCard, drawCards, newRun, RARITY } from '../src/core/cards.ts';
import { parseLevel } from '../src/core/legend.ts';
import { Rng } from '../src/core/rng.ts';
import { settle, step } from '../src/core/rules.ts';
import { decodePath, replay } from '../src/core/solver.ts';
import { Floor, Obj, type Dir, type State } from '../src/core/types.ts';
import { CAMPAIGN } from '../src/game/campaign.ts';
import { mirrorLevel } from '../src/levels/mirror.ts';

const R = 1,
  D = 2,
  L = 3,
  W = 4;
const load = (...rows: string[]) => settle(parseLevel({ rows }));
function run(s: State, ...moves: Dir[]) {
  let cur: State | null = s;
  for (const m of moves) {
    cur = step(cur!, m);
    if (!cur) return null;
  }
  return cur;
}
const at = (s: State, x: number, y: number) => s.obj[y * s.w + x];
const pos = (s: State) => [s.p % s.w, Math.floor(s.p / s.w)];

describe('movimento e escavação', () => {
  it('cava terra e coleta diamantes', () => {
    const s = run(load('#####', '#@.D#', '#####'), R, R)!;
    expect(s.gems).toBe(1);
    expect(pos(s)).toEqual([3, 1]);
  });
  it('paredes bloqueiam', () => {
    expect(step(load('###', '#@#', '###'), R)).toBeNull();
  });
  it('a saída só abre com os diamantes', () => {
    const s = load('#####', '#@ D#', '#E###');
    expect(step(s, D)).toBeNull();
    const t = run(s, R, R, L, L, D)!;
    expect(t.won).toBe(true);
  });
});

describe('rochas e gravidade', () => {
  it('rocha sem apoio cai no início', () => {
    const s = load('#####', '#@O #', '#   #', '#####');
    expect(at(s, 2, 2)).toBe(Obj.ROCK);
  });
  it('dá para segurar uma rocha parada na cabeça', () => {
    const s = run(load('#####', '#@O.#', '# . #', '#####'), D, R)!;
    expect(s.dead).toBeNull();
    expect(at(s, 2, 1)).toBe(Obj.ROCK);
  });
  it('descer com a rocha em cima é fatal (ela cai junto)', () => {
    const t = run(load('#####', '#@O.#', '# ..#', '# ..#', '#####'), D, R, D)!;
    expect(t.dead).toBe('crush');
  });
  it('sair pelo lado é seguro', () => {
    const t = run(load('#####', '#@O.#', '# ..#', '# ..#', '#####'), D, R, R)!;
    expect(t.dead).toBeNull();
  });
  it('duas rochas empilhadas esmagam', () => {
    const s = run(load('#####', '# O #', '#@O.#', '# . #', '#####'), D, R)!;
    expect(s.dead).toBe('crush');
  });
  it('ao esmagar, as duas rochas da pilha descem juntas', () => {
    const s = run(load('#####', '# O #', '#@O.#', '# . #', '#####'), D, R)!;
    // Explorador em (2,3): a rocha de baixo cai nele e a de cima ocupa (2,2).
    expect(pos(s)).toEqual([2, 3]);
    expect(at(s, 2, 3)).toBe(Obj.ROCK);
    expect(at(s, 2, 2)).toBe(Obj.ROCK);
    expect(at(s, 2, 1)).toBe(Obj.NONE);
  });
  it('uma pilha que cai sobre o explorador esmaga', () => {
    const s = run(load('#####', '#@O #', '# O.#', '# ..#', '# ..#', '#####'), D, D, R)!;
    expect(s?.dead).toBe('crush');
  });
  it('empurra rochas só na horizontal', () => {
    const s = load('######', '#@O  #', '######');
    const t = run(s, R)!;
    expect(at(t, 3, 1)).toBe(Obj.ROCK);
    expect(step(load('###', '#@#', '#O#', '###'), D)).toBeNull();
  });
});

describe('mecânicas regionais', () => {
  it('raiz precisa de dois golpes', () => {
    const s = load('#####', '#@R #', '#####');
    const a = run(s, R)!;
    expect(at(a, 2, 1)).toBe(Obj.ROOT1);
    expect(pos(a)).toEqual([1, 1]);
    const b = run(a, R)!;
    expect(at(b, 2, 1)).toBe(Obj.NONE);
  });
  it('chave abre portão', () => {
    const s = load('######', '#@KG #', '######');
    expect(pos(run(s, R, R, R)!)).toEqual([4, 1]);
    expect(step(load('#####', '#@G #', '#####'), R)).toBeNull();
  });
  it('porta abre com rocha na placa', () => {
    const s = load('#######', '#@ Op #', '#|#####', '#E#####');
    expect(step(s, D)).toBeNull();
    const t = run(s, R, R, L, L, D)!;
    expect(t).not.toBeNull();
  });
  it('gelo: desliza até bater', () => {
    const s = run(load('#######', '#@~~~ #', '#######'), R)!;
    expect(pos(s)).toEqual([5, 1]);
  });
  it('gelo: rocha empurrada desliza', () => {
    const s = run(load('#######', '#@%~~ #', '#######'), R)!;
    expect(at(s, 5, 1)).toBe(Obj.ROCK);
  });
  it('gelo rachado vira espinhos', () => {
    const s = run(load('#####', '#@f #', '#####'), R, R)!;
    expect(s.floor[1 * 5 + 2]).toBe(Floor.SPIKES);
    expect(run(s, L)!.dead).toBe('spikes');
  });
  it('lava mata e vira ponte com rocha', () => {
    expect(run(load('####', '#@L#', '####'), R)!.dead).toBe('lava');
    const s = run(load('######', '#@O  #', '###L##', '###E##'), R)!;
    expect(s.floor[2 * 6 + 3]).toBe(Floor.NONE);
  });
  it('bomba explode em 3 turnos e quebra obsidiana', () => {
    const s = load('#######', '# @B  #', '#XXXXX#', '#######');
    let t = run(s, R)!; // acende
    expect(t.aux[1 * 7 + 3]).toBeGreaterThan(0);
    t = run(t, L, W)!;
    expect(t.obj[2 * 7 + 3]).toBe(Obj.NONE);
    expect(t.dead).toBeNull();
  });
  it('explosão atinge quem estiver perto', () => {
    const s = load('#######', '# @B  #', '#XXXXX#', '#######');
    expect(run(s, R, W, W)!.dead).toBe('blast');
  });
  it('gêiser entra em erupção a cada 4 turnos', () => {
    const s = load('#####', '#@g #', '#####');
    expect(run(s, R, W, W)!.dead).toBe('geyser');
    expect(run(s, R, R)!.dead).toBeNull();
  });
  it('interruptor alterna as barreiras', () => {
    const s = load('#######', '#@S r #', '#######');
    expect(run(s, R, R, R)).not.toBeNull();
    const blocked = load('#######', '#@ r  #', '#######');
    expect(run(blocked, R, R)).toBeNull();
  });
  it('portal teleporta', () => {
    const s = run(load('#######', '#@P#P #', '#######'), R)!;
    expect(pos(s)).toEqual([4, 1]);
  });
  it('mão única só deixa entrar na direção da seta', () => {
    expect(step(load('#####', '#@< #', '#####'), R)).toBeNull();
    expect(step(load('#####', '#@> #', '#####'), R)).not.toBeNull();
  });
  it('rastejador esmagado vira diamante', () => {
    const s = load('######', '#@O  #', '### ##', '#  c #', '######');
    const t = run(s, R)!;
    expect(at(t, 3, 3)).toBe(Obj.GEM);
    expect(t.dead).toBeNull();
  });
});

describe('campanha', () => {
  for (const [region, levels] of Object.entries(CAMPAIGN)) {
    it(`todas as fases de ${region} são resolvidas pela solução gravada`, () => {
      for (const l of levels) {
        expect(l.solution, l.id).toBeTruthy();
        const end = replay(settle(parseLevel(l)), decodePath(l.solution!));
        expect(end?.won, l.id).toBe(true);
        expect(l.solution!.replace(/W/g, '').length, l.id).toBe(l.par);
      }
    });
  }
  it('fases espelhadas continuam solucionáveis', () => {
    for (const l of Object.values(CAMPAIGN).flat()) {
      const m = mirrorLevel(l);
      expect(replay(settle(parseLevel(m)), decodePath(m.solution!))?.won, l.id).toBe(true);
    }
  });
});

describe('cartas', () => {
  it('sorteia 3 cartas distintas e respeita a garantia de raridade', () => {
    const run = newRun('forest', 1);
    for (let i = 0; i < 40; i++) {
      const cards = drawCards(run, i, new Rng(i + 7));
      expect(cards).toHaveLength(3);
      expect(new Set(cards.map((c) => c.id)).size).toBe(3);
      if (i >= 1) expect(cards.some((c) => RARITY[c.rarity].order >= 1)).toBe(true);
    }
  });
  it('não oferece cartas únicas repetidas', () => {
    const run = newRun('forest', 1);
    applyCard(run, 'hourglass');
    for (let i = 0; i < 30; i++) expect(drawCards(run, 3, new Rng(i)).some((c) => c.id === 'hourglass')).toBe(false);
  });
});

describe('banco da Expedição', () => {
  it('as primeiras 30 cavernas de cada região são solucionáveis (inclusive espelhadas)', async () => {
    const { poolRoom } = await import('../src/game/pool.ts');
    for (const region of ['forest', 'ice', 'fire', 'crystal'] as const) {
      for (let room = 1; room <= 30; room++) {
        const l = poolRoom(region, room, 12345);
        expect(l, `${region} ${room}`).not.toBeNull();
        const end = replay(settle(parseLevel(l!)), decodePath(l!.solution!));
        expect(end?.won, `${region} ${room}`).toBe(true);
      }
    }
  });
});
