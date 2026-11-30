import { decodePath } from '../core/solver.ts';
import type { Dir, Level, RegionId, State } from '../core/types.ts';
import { serializeState, type WorkerRequest, type WorkerResponse } from './serial.ts';

/** Cliente do worker: promessas para gerar cavernas e pedir dicas. */
let worker: Worker | null = null;
let seq = 0;
const pending = new Map<number, (r: WorkerResponse) => void>();

function get(): Worker {
  if (!worker) {
    worker = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' });
    worker.onmessage = (e: MessageEvent<WorkerResponse>) => {
      pending.get(e.data.id)?.(e.data);
      pending.delete(e.data.id);
    };
  }
  return worker;
}

type Req = WorkerRequest extends infer R ? (R extends WorkerRequest ? Omit<R, 'id'> : never) : never;

function call(msg: Req): Promise<WorkerResponse> {
  const id = ++seq;
  return new Promise((resolve) => {
    pending.set(id, resolve);
    get().postMessage({ ...msg, id } as WorkerRequest);
  });
}

const roomCache = new Map<string, Promise<Level | null>>();

export function generateRoom(region: RegionId, room: number, seed: number): Promise<Level | null> {
  const key = `${region}:${room}:${seed}`;
  let p = roomCache.get(key);
  if (!p) {
    p = call({ kind: 'generate', region, room, seed }).then((r) => r.level ?? null);
    roomCache.set(key, p);
  }
  return p;
}

export async function solveFrom(state: State): Promise<Dir[] | null> {
  const r = await call({ kind: 'solve', state: serializeState(state) });
  return r.path ? decodePath(r.path) : null;
}
