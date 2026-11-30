import { isCrawler, isTimed, remainingGems, signature, step } from './rules.ts';
import { Floor, Obj, WAIT, type Dir, type State } from './types.ts';

export const DIR_CHARS = 'URDLW';
export const encodePath = (p: Dir[]) => p.map((d) => DIR_CHARS[d]).join('');
export const decodePath = (s: string) => [...s].map((c) => DIR_CHARS.indexOf(c) as Dir);
/** Meta de movimentos: esperar não conta (o tempo corre sozinho no jogo). */
export const parOf = (p: Dir[]) => p.filter((d) => d !== 4).length;

export interface SolveResult {
  path: Dir[] | null;
  nodes: number;
  /** true se a busca parou por limite (sem solução encontrada não prova que não existe). */
  exhausted: boolean;
}

function heuristic(s: State, exit: number): number {
  const w = s.w;
  const px = s.p % w;
  const py = (s.p / w) | 0;
  if (s.gems < s.need) {
    let best = 999;
    for (let i = 0; i < s.obj.length; i++) {
      const o = s.obj[i];
      if (o === Obj.GEM || isCrawler(o)) {
        const d = Math.abs((i % w) - px) + Math.abs(((i / w) | 0) - py);
        if (d < best) best = d;
      }
    }
    const ex = exit >= 0 ? Math.abs((exit % w) - px) + Math.abs(((exit / w) | 0) - py) : 0;
    return best + (s.need - s.gems - 1) * 2 + ex * 0.5;
  }
  if (exit < 0) return 0;
  return Math.abs((exit % w) - px) + Math.abs(((exit / w) | 0) - py);
}

class Heap<T> {
  private a: { k: number; v: T }[] = [];
  get size() {
    return this.a.length;
  }
  push(k: number, v: T) {
    const a = this.a;
    a.push({ k, v });
    let i = a.length - 1;
    while (i > 0) {
      const p = (i - 1) >> 1;
      if (a[p].k <= a[i].k) break;
      [a[p], a[i]] = [a[i], a[p]];
      i = p;
    }
  }
  pop(): T | undefined {
    const a = this.a;
    if (!a.length) return undefined;
    const top = a[0].v;
    const last = a.pop()!;
    if (a.length) {
      a[0] = last;
      let i = 0;
      for (;;) {
        const l = i * 2 + 1;
        const r = l + 1;
        let m = i;
        if (l < a.length && a[l].k < a[m].k) m = l;
        if (r < a.length && a[r].k < a[m].k) m = r;
        if (m === i) break;
        [a[m], a[i]] = [a[i], a[m]];
        i = m;
      }
    }
    return top;
  }
}

interface Node {
  s: State;
  g: number;
  parent: Node | null;
  d: Dir;
}

function unwind(n: Node): Dir[] {
  const out: Dir[] = [];
  for (let c: Node | null = n; c && c.parent; c = c.parent) out.push(c.d);
  return out.reverse();
}

/**
 * Busca A* ponderada. weight = 1 dá a solução ótima (mais lento);
 * weight > 1 encontra soluções boas muito mais rápido.
 */
export function solve(start: State, opts: { maxNodes?: number; weight?: number; maxDepth?: number } = {}): SolveResult {
  const maxNodes = opts.maxNodes ?? 60000;
  const weight = opts.weight ?? 1.4;
  const maxDepth = opts.maxDepth ?? 140;
  const timed = isTimed(start);
  const moves: Dir[] = timed ? [0, 1, 2, 3, WAIT] : [0, 1, 2, 3];
  const exit = start.floor.indexOf(Floor.EXIT);
  const seen = new Map<string, number>();
  const heap = new Heap<Node>();
  heap.push(0, { s: start, g: 0, parent: null, d: 0 });
  seen.set(signature(start, timed), 0);
  let nodes = 0;
  while (heap.size) {
    const node = heap.pop()!;
    if (++nodes > maxNodes) return { path: null, nodes, exhausted: true };
    if (node.g >= maxDepth) continue;
    for (const d of moves) {
      const s = step(node.s, d);
      if (!s || s.dead) continue;
      const child: Node = { s, g: node.g + 1, parent: node, d };
      if (s.won) return { path: unwind(child), nodes, exhausted: false };
      if (s.gems + remainingGems(s) < s.need) continue;
      const key = signature(s, timed);
      const prev = seen.get(key);
      if (prev !== undefined && prev <= child.g) continue;
      seen.set(key, child.g);
      heap.push(child.g + weight * heuristic(s, exit), child);
    }
  }
  return { path: null, nodes, exhausted: false };
}

/** Repete um caminho e devolve o estado final (ou null se algum passo for inválido). */
export function replay(start: State, path: Dir[]): State | null {
  let s: State | null = start;
  for (const d of path) {
    s = step(s, d);
    if (!s || s.dead) return null;
  }
  return s;
}
