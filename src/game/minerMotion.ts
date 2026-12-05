/** Tempos e quadros compartilhados entre o desenho original e a cena Phaser. */
export const WALK_FRAMES = 12;
export const DIG_FRAMES = 9;
export const DIG_HIT = 46;
export const DIG_END = 166;
const clamp = (n: number) => Math.min(1, Math.max(0, n));
const smooth = (n: number) => { const p = clamp(n); return p * p * (3 - 2 * p); };

/** Um turno é meia passada, alternando qual pé avança. */
export function walkFrame(step: number, elapsed: number, duration: number): number {
  const initial = (step % 2) * (WALK_FRAMES / 2);
  return (initial + Math.round(clamp(elapsed / Math.max(1, duration)) * WALK_FRAMES / 2)) % WALK_FRAMES;
}

export const digImpact = (duration: number) => Math.min(DIG_HIT, Math.max(1, duration) * .56);

/** Quatro quadros de preparo, contato no quinto e quatro quadros de recuperação. */
export function diggingFrame(elapsed: number, duration: number): number {
  const hit = digImpact(duration);
  if (elapsed < hit) return Math.floor(clamp(elapsed / hit) * 4);
  return 4 + Math.floor(clamp((elapsed - hit) / (DIG_END - hit)) * (DIG_FRAMES - 5) + .000001);
}

/** O golpe tem leve antecipação, mas não muda o tempo total do deslocamento. */
export function digMovement(progress: number, duration: number) {
  const contact = digImpact(duration) / Math.max(1, duration);
  const p = clamp(progress);
  if (p <= contact) return .17 * (p / contact) ** 2;
  const after = (p - contact) / (1 - contact);
  return .17 + .83 * (1 - (1 - after) ** 2);
}

/** Percurso contínuo do braço usado também na vitrine, sem saltar de -1 direto para 1. */
export function digSwing(progress: number) {
  const p = clamp(progress);
  if (p < .32) return -smooth(p / .32);
  if (p < .5) return -1 + 2 * smooth((p - .32) / .18);
  return 1 - smooth((p - .5) / .5);
}
