import { parseLevel } from './legend.ts';
import { isTimed, signature, step, type Recorder } from './rules.ts';
import { ROLE, type Dir, type Level, type State } from './types.ts';

/**
 * Modo Juntos (co-op): dois exploradores no mesmo tabuleiro.
 *
 * - Jogador 0 é a Brasa 🔥 (anda na lava, acende bombas, escorrega no gelo).
 * - Jogador 1 é a Geada ❄ (não escorrega no gelo, não quebra gelo rachado, morre na lava).
 *
 * O motor de regras sempre move `s.p`. No estado guardado, `p` é sempre a Brasa e `p2` a Geada;
 * para mover a Geada, troca-se os dois de lugar, aplica o passo e destroca.
 * Cada movimento de qualquer um conta como um turno (rastejadores, bombas e gêiseres andam).
 * Uma morte encerra a tentativa dos dois. Vence quando os dois estão na saída.
 */

export type Who = 0 | 1;
export const ROLE_OF: Record<Who, number> = { 0: ROLE.FIRE, 1: ROLE.FROST };
export const ROLE_NAME: Record<Who, string> = { 0: 'Brasa', 1: 'Geada' };
export const ROLE_ICON: Record<Who, string> = { 0: '🔥', 1: '❄' };

/** Fase do Modo Juntos: `1` é o início da Brasa, `2` o da Geada (o resto é a legenda normal). */
export interface CoopLevel extends Omit<Level, 'par' | 'solution'> {
  /** Movimentos da solução de referência (os dois somados). */
  par?: number;
  /** Solução de referência: maiúsculas = Brasa, minúsculas = Geada (URDL). */
  solution?: string;
  /** Texto curto que explica a ideia da fase. */
  tip: string;
}

export function parseCoop(level: Pick<CoopLevel, 'rows' | 'need'>): State {
  let p2 = -1;
  const w = Math.max(...level.rows.map((r) => r.length));
  const rows = level.rows.map((r, y) =>
    [...r]
      .map((ch, x) => {
        if (ch === '1') return '@';
        if (ch === '2') {
          p2 = y * w + x;
          return ' ';
        }
        return ch;
      })
      .join(''),
  );
  if (p2 < 0) throw new Error('Fase do Modo Juntos sem a Geada (2)');
  const s = parseLevel({ rows, need: level.need });
  s.p2 = p2;
  s.role = ROLE.FIRE;
  s.role2 = ROLE.FROST;
  return s;
}

/** Troca quem é `p` e quem é `p2` (o motor sempre move `p`). */
function swap(s: State): State {
  const p = s.p;
  const role = s.role;
  s.p = s.p2!;
  s.role = s.role2;
  s.p2 = p;
  s.role2 = role;
  return s;
}

/** Posição de cada jogador. */
export const posOf = (s: State, who: Who) => (who === 0 ? s.p : s.p2!);

/**
 * Um passo do jogador `who`. Null se o movimento não é possível.
 * `realtime`: o passo move só o explorador; o mundo anda no relógio (who 0, d = WAIT).
 */
export function coopStep(src: State, who: Who, d: Dir, rec?: Recorder, realtime = false): State | null {
  if (who === 0) return step(src, d, rec, realtime);
  const from = rec ? rec.frames.length : 0;
  const swapped = swap({ ...src });
  const r = step(swapped, d, rec, realtime);
  if (!r) return null;
  // Os quadros gravados para a animação também voltam à ordem normal.
  if (rec) for (let k = from; k < rec.frames.length; k++) swap(rec.frames[k]);
  return swap(r);
}

/** Quem morreu (pela posição do evento de morte). */
export function deadWho(s: State, at: number): Who {
  return at === s.p2 ? 1 : 0;
}

// ---------- Solucionador (busca em largura nos dois jogadores) ----------

/** `W` = um tique do relógio do mundo (não é movimento de ninguém). */
const MOVE_CHARS: Record<Who, string> = { 0: 'URDLW', 1: 'urdlW' };
export const encodeMove = (who: Who, d: Dir) => MOVE_CHARS[who][d];
export function decodeCoop(path: string): { who: Who; d: Dir }[] {
  return [...path].map((c) => {
    const up = 'URDLW'.indexOf(c);
    if (up >= 0) return { who: 0 as Who, d: up as Dir };
    return { who: 1 as Who, d: 'urdl'.indexOf(c) as Dir };
  });
}

export interface CoopSolve {
  path: string | null;
  nodes: number;
  exhausted: boolean;
}

/** Menor solução em número de movimentos (os dois somados). */
export function solveCoop(start: State, limit = 400_000): CoopSolve {
  const timed = isTimed(start);
  const seen = new Set<string>([signature(start, timed)]);
  let frontier: { s: State; path: string }[] = [{ s: start, path: '' }];
  let nodes = 0;
  while (frontier.length) {
    const next: { s: State; path: string }[] = [];
    for (const { s, path } of frontier) {
      for (const who of [0, 1] as Who[]) {
        for (let d = 0 as Dir; d < 4; d = (d + 1) as Dir) {
          const r = coopStep(s, who, d);
          if (!r || r.dead) continue;
          const p = path + encodeMove(who, d);
          if (r.won) return { path: p, nodes, exhausted: false };
          const sig = signature(r, timed);
          if (seen.has(sig)) continue;
          seen.add(sig);
          if (++nodes > limit) return { path: null, nodes, exhausted: true };
          next.push({ s: r, path: p });
        }
      }
    }
    frontier = next;
  }
  return { path: null, nodes, exhausted: false };
}

/** Reproduz uma solução. Devolve o estado final (ou null se algum passo falhar). */
export function replayCoop(start: State, path: string, realtime = false): State | null {
  let s: State | null = start;
  for (const { who, d } of decodeCoop(path)) {
    s = coopStep(s!, who, d, undefined, realtime);
    if (!s) return null;
    if (s.dead) return s;
  }
  return s;
}
