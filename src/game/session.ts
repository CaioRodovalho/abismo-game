import type { RunState } from '../core/cards.ts';
import { parseLevel } from '../core/legend.ts';
import { clone, dynamite, isTimed, settle, step, type Recorder } from '../core/rules.ts';
import type { Dir, Level, State } from '../core/types.ts';

export type Mode = 'campaign' | 'expedition';

/** Uma partida em andamento: estado atual, histórico para desfazer e contagem de movimentos. */
export class Session {
  readonly start: State;
  state: State;
  history: State[] = [];
  moves = 0;
  readonly timed: boolean;
  usedHint = false;
  readonly level: Level;
  readonly mode: Mode;
  readonly run?: RunState;

  constructor(level: Level, mode: Mode, run?: RunState) {
    this.level = level;
    this.mode = mode;
    this.run = run;
    const s = parseLevel(level);
    if (run?.sharpPick) s.rootHits = 1;
    if (run) s.helmet = run.helmet;
    this.start = settle(s);
    this.state = clone(this.start);
    this.timed = isTimed(this.start);
  }

  move(d: Dir): { next: State; rec: Recorder } | null {
    const rec: Recorder = { events: [], frames: [] };
    // No jogo, o passo move só o explorador; o mundo anda no relógio (tick).
    // Carta "Visão do Guardião" (tempo congelado): o relógio para e cada passo seu é um turno do mundo.
    const next = step(this.state, d, rec, this.timed && !this.run?.freeze);
    if (!next) return null;
    this.history.push(this.state);
    this.state = next;
    this.moves++;
    return { next, rec };
  }

  /**
   * O tempo passa sozinho (cavernas com criaturas, bombas ou gêiseres).
   * Não conta movimento nem entra no histórico: desfazer volta para antes da última ação do jogador.
   */
  tick(): { next: State; rec: Recorder } | null {
    const rec: Recorder = { events: [], frames: [] };
    const next = step(this.state, 4, rec);
    if (!next) return null;
    this.state = next;
    return { next, rec };
  }

  blast(): { next: State; rec: Recorder } {
    const rec: Recorder = { events: [], frames: [] };
    const next = dynamite(this.state, rec);
    this.history.push(this.state);
    this.state = next;
    this.moves++;
    return { next, rec };
  }

  canUndo() {
    return this.history.length > 0;
  }

  undo(): State | null {
    const prev = this.history.pop();
    if (!prev) return null;
    this.state = prev;
    this.moves = Math.max(0, this.moves - 1);
    return prev;
  }

  restart(): State {
    this.history = [];
    this.moves = 0;
    this.state = clone(this.start);
    return this.state;
  }
}
