import { decodePath } from '../core/solver.ts';
import type { Dir, Level, RegionId, State } from '../core/types.ts';
import { serializeState, type WorkerRequest, type WorkerResponse } from './serial.ts';

/**
 * Cliente dos workers: promessas para gerar cavernas e pedir dicas.
 * São dois workers: um só para gerar cavernas (pode ficar ocupado por muitos segundos
 * adiantando as próximas) e outro para as dicas, que nunca esperam na fila da geração.
 */
const workers: Partial<Record<'gen' | 'hint', Worker>> = {};
let seq = 0;
const pending = new Map<number, (r: WorkerResponse) => void>();

function get(kind: 'gen' | 'hint'): Worker {
  let w = workers[kind];
  if (!w) {
    w = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' });
    w.onmessage = (e: MessageEvent<WorkerResponse>) => {
      pending.get(e.data.id)?.(e.data);
      pending.delete(e.data.id);
    };
    workers[kind] = w;
  }
  return w;
}

type Req = WorkerRequest extends infer R ? (R extends WorkerRequest ? Omit<R, 'id'> : never) : never;

function call(msg: Req): Promise<WorkerResponse> {
  const id = ++seq;
  return new Promise((resolve) => {
    pending.set(id, resolve);
    get(msg.kind === 'generate' ? 'gen' : 'hint').postMessage({ ...msg, id } as WorkerRequest);
  });
}

const roomCache = new Map<string, Promise<Level | null>>();
const roomDone = new Set<string>();

/** A caverna já foi gerada (ou falhou) e está esperando no cache? */
export const roomReady = (region: RegionId, room: number, seed: number) => roomDone.has(`${region}:${room}:${seed}`);

export function generateRoom(region: RegionId, room: number, seed: number): Promise<Level | null> {
  const key = `${region}:${room}:${seed}`;
  let p = roomCache.get(key);
  if (!p) {
    p = call({ kind: 'generate', region, room, seed }).then((r) => {
      roomDone.add(key);
      return r.level ?? null;
    });
    roomCache.set(key, p);
  }
  return p;
}

export async function solveFrom(state: State): Promise<Dir[] | null> {
  const r = await call({ kind: 'solve', state: serializeState(state) });
  return r.path ? decodePath(r.path) : null;
}
