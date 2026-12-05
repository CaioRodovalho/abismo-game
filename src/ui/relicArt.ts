import type { RelicDef } from '../game/meta.ts';

/** Uma mesma ilustração no acervo e no aviso de descoberta. */
export function relicArt(relic: Pick<RelicDef, 'id'>): string {
  return `assets/ui/relics/${relic.id}.svg`;
}
