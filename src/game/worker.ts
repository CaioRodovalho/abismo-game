/// <reference lib="webworker" />
import { generate } from '../core/generator.ts';
import { hashSeed } from '../core/rng.ts';
import { encodePath, solve } from '../core/solver.ts';
import type { Level, RegionId } from '../core/types.ts';
import { caveName, paramsFor } from '../levels/progression.ts';
import { expeditionDifficulty, reviveState, type WorkerRequest, type WorkerResponse } from './serial.ts';

/**
 * Trabalho pesado fora da thread principal: gerar cavernas da Expedição e calcular dicas.
 * A interface nunca trava enquanto o solver pensa.
 */
function makeRoom(region: RegionId, room: number, seed: number): Level | null {
  const difficulty = expeditionDifficulty(room);
  for (let k = 0; k < 8; k++) {
    const s = hashSeed(seed, room, k);
    const params = paramsFor(region, difficulty, s);
    const c = generate(params, s, { attempts: 8, maxNodes: 22000, goodEnough: 40 + difficulty * 20 });
    if (c) return { ...c.level, id: `exp-${region}-${room}`, name: caveName(region, s) };
  }
  return null;
}

const ctx = self as unknown as DedicatedWorkerGlobalScope;
ctx.onmessage = (e: MessageEvent<WorkerRequest>) => {
  const msg = e.data;
  if (msg.kind === 'generate') {
    const level = makeRoom(msg.region, msg.room, msg.seed);
    ctx.postMessage({ id: msg.id, level } satisfies WorkerResponse);
  } else {
    const r = solve(reviveState(msg.state), { maxNodes: 80000, weight: 1.3 });
    ctx.postMessage({ id: msg.id, path: r.path ? encodePath(r.path) : null } satisfies WorkerResponse);
  }
};
