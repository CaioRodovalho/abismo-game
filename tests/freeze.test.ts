import { describe, expect, it } from 'vitest';
import { applyCard, newRun } from '../src/core/cards.ts';
import { Obj, type Level } from '../src/core/types.ts';
import { Session } from '../src/game/session.ts';

// Corredor com um rastejador: no jogo normal ele só anda no relógio; com o tempo congelado,
// anda a cada passo do explorador (ou ao esperar).
const level: Level = { id: 't', region: 'forest', name: 't', w: 7, h: 5, rows: ['#######', '#@....#', '#.....#', '#c   .#', '#E#####'] };
const crawlerAt = (s: Session) => s.state.obj.findIndex((o) => o === Obj.CRAWLER_R || o === Obj.CRAWLER_L);

describe('Carta Visão do Guardião (tempo congelado)', () => {
  it('sem a carta, o passo do explorador não move o rastejador', () => {
    const s = new Session(level, 'expedition', newRun('forest', 1));
    const before = crawlerAt(s);
    s.move(1);
    expect(crawlerAt(s)).toBe(before);
  });
  it('com a carta, cada passo move o rastejador', () => {
    const run = newRun('forest', 1);
    applyCard(run, 'guardianSight');
    const s = new Session(level, 'expedition', run);
    const before = crawlerAt(s);
    s.move(1);
    expect(crawlerAt(s)).not.toBe(before);
  });
  it('com a carta, esperar também passa um turno', () => {
    const run = newRun('forest', 1);
    applyCard(run, 'guardianSight');
    const s = new Session(level, 'expedition', run);
    const before = crawlerAt(s);
    expect(s.move(4)).not.toBeNull();
    expect(crawlerAt(s)).not.toBe(before);
  });
});
