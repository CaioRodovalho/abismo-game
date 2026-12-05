/** Contrato do atlas exportado por scripts/diorama/render.py. */
export const DIORAMA_SPRITE_SIZE = 96;
export const DIORAMA_POSES = 24;
export const DIORAMA_DIRECTIONS = 8;
export const DIORAMA_DIG_HIT = 48;
export const DIORAMA_DIG_LENGTH = 168;
const WALK_COUNT = 12;
const WALK_FIRST = 3;
const DIG_FIRST = 15;
const DIG_TIMES = [0, 16, 32, DIORAMA_DIG_HIT, 65, 88, 116, 146] as const;
const TAU = Math.PI * 2;
const clamp = (n: number) => Math.max(0, Math.min(1, n));

export type DioramaAction = 'idle' | 'blink' | 'walk' | 'dig' | 'push' | 'cheer' | 'hurt';

/** 0 olha para baixo/tela; PI mostra as costas. */
export const dioramaHeading = (dx: number, dy: number) => Math.atan2(dx, dy);

/** Giro pelo lado mais curto, com o mesmo amortecimento em taxas de quadro diferentes. */
export function turnDiorama(from: number, target: number, deltaMs: number, reduce: boolean) {
  if (reduce) return target;
  const difference = Math.atan2(Math.sin(target - from), Math.cos(target - from));
  if (Math.abs(difference) < .035) return target;
  return from + difference * (1 - Math.exp(-Math.min(50, Math.max(0, deltaMs)) / 22));
}

export function dioramaFrame(
  heading: number,
  act: DioramaAction,
  elapsed = 0,
  duration = 1,
  step = 0,
) {
  const last = DIORAMA_POSES * DIORAMA_DIRECTIONS;
  if (act === 'hurt') return last;
  if (act === 'cheer') return last + 1;
  const sector = (Math.round(heading * DIORAMA_DIRECTIONS / TAU) % DIORAMA_DIRECTIONS + DIORAMA_DIRECTIONS) % DIORAMA_DIRECTIONS;
  let pose = 0;
  switch (act) {
    case 'walk': {
      const phase = (step % 2) * .5 + clamp(elapsed / Math.max(1, duration)) * .5;
      pose = WALK_FIRST + (Math.floor(phase * WALK_COUNT + .5) % WALK_COUNT);
      break;
    }
    case 'dig': {
      let i = 0;
      while (i + 1 < DIG_TIMES.length && elapsed >= DIG_TIMES[i + 1]) i++;
      pose = DIG_FIRST + i;
      break;
    }
    case 'blink': pose = 2; break;
    case 'push': pose = 23; break;
    default: pose = Math.floor(elapsed / 570) % 2;
  }
  return sector * DIORAMA_POSES + pose;
}

/** Usa o mesmo tempo de turno. O pouco de impulso inicial vira avanço no contato da picareta. */
export function dioramaDigEase(progress: number, duration: number) {
  const hit = Math.min(.65, DIORAMA_DIG_HIT / Math.max(1, duration));
  const p = clamp(progress);
  if (p <= hit) return .12 * (p / hit) ** 2;
  const advance = (p - hit) / (1 - hit);
  return .12 + .88 * (1 - (1 - advance) ** 2);
}
