import { parseLevel } from './legend.ts';
import { isTimed, signature, step, type Recorder } from './rules.ts';
import { type Dir, type Level, type State } from './types.ts';

/**
 * Modo Juntos (co-op): dois exploradores no mesmo tabuleiro.
 *
 * Os dois seguem exatamente as mesmas regras do jogo solo (ninguém tem poder especial).
 * O que muda é que um precisa do outro: segurar placas, servir de freio no gelo, abrir caminho.
 * - Jogador 0 é o Laranja 🟠, jogador 1 é o Azul 🔵 (só identificam quem é quem).
 *
 * O motor de regras sempre move `s.p`. No estado guardado, `p` é sempre o Laranja e `p2` o Azul;
 * para mover o Azul, troca-se os dois de lugar, aplica o passo e destroca.
 * Cada movimento de qualquer um conta como um turno (rastejadores, bombas e gêiseres andam).
 * Uma morte encerra a tentativa dos dois. Vence quando os dois estão na saída.
 */

export type Who = 0 | 1;
export const ROLE_NAME: Record<Who, string> = { 0: 'Laranja', 1: 'Azul' };
export const ROLE_ICON: Record<Who, string> = { 0: '🟠', 1: '🔵' };

/** Fase do Modo Juntos: `1` é o início do Laranja, `2` o do Azul (o resto é a legenda normal). */
export interface CoopLevel extends Omit<Level, 'par' | 'solution'> {
  /** Movimentos da solução de referência (os dois somados). */
  par?: number;
  /** Solução de referência: maiúsculas = Laranja, minúsculas = Azul (URDL). */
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
  if (p2 < 0) throw new Error('Fase do Modo Juntos sem o segundo jogador (2)');
  const s = parseLevel({ rows, need: level.need });
  s.p2 = p2;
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

/**
 * A fase dá para resolver "um de cada vez"? (o jogador `first` faz tudo o que quiser,
 * depois só o outro se move). Se der, a cooperação não é necessária de verdade:
 * as fases do Modo Juntos precisam falhar aqui nas duas ordens (exigem vai e vem).
 */
export function solvableOneAtATime(start: State, first: Who, limit = 300_000): boolean {
  const timed = isTimed(start);
  const second = (1 - first) as Who;
  const seen = new Set<string>();
  let frontier: { s: State; phase: 0 | 1 }[] = [
    { s: start, phase: 0 },
    { s: start, phase: 1 },
  ];
  for (const f of frontier) seen.add(f.phase + signature(f.s, timed));
  let nodes = 0;
  while (frontier.length) {
    const next: typeof frontier = [];
    for (const { s, phase } of frontier) {
      const who = phase === 0 ? first : second;
      for (let d = 0 as Dir; d < 4; d = (d + 1) as Dir) {
        const r = coopStep(s, who, d);
        if (!r || r.dead) continue;
        if (r.won) return true;
        for (const ph of phase === 0 ? ([0, 1] as const) : ([1] as const)) {
          const key = ph + signature(r, timed);
          if (seen.has(key)) continue;
          seen.add(key);
          if (++nodes > limit) return true; // na dúvida, considera que dá (a fase é reprovada)
          next.push({ s: r, phase: ph });
        }
      }
    }
    frontier = next;
  }
  return false;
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
