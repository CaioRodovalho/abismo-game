import type { Level, RegionId, State } from '../core/types.ts';

/** Mensagens trocadas com o worker (estado serializado como arrays simples). */
export interface SerializedState extends Omit<State, 'floor' | 'obj' | 'aux' | 'oid'> {
  floor: number[];
  obj: number[];
  aux: number[];
  oid: number[];
}

export type WorkerRequest =
  | { id: number; kind: 'generate'; region: RegionId; room: number; seed: number }
  | { id: number; kind: 'solve'; state: SerializedState };

export type WorkerResponse = { id: number; level?: Level | null; path?: string | null };

export function serializeState(s: State): SerializedState {
  return { ...s, floor: [...s.floor], obj: [...s.obj], aux: [...s.aux], oid: [...s.oid] };
}

export function reviveState(s: SerializedState): State {
  return {
    ...s,
    floor: Uint8Array.from(s.floor),
    obj: Uint8Array.from(s.obj),
    aux: Uint8Array.from(s.aux),
    oid: Int32Array.from(s.oid),
  };
}

export function expeditionDifficulty(room: number) {
  return Math.min(1, 0.05 + (room - 1) * 0.045);
}
