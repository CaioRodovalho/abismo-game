import { relicIcon } from '../game/art.ts';
import type { RelicDef } from '../game/meta.ts';

const illustrations = new Set(['forest-0', 'forest-1', 'forest-2']);
const fallback = new Map<string, string>();

/** Uma mesma imagem em todos os lugares onde a relíquia aparece. */
export function relicArt(relic: RelicDef): string {
  if (illustrations.has(relic.id)) return `assets/ui/relics/${relic.id}.svg`;
  let src = fallback.get(relic.id);
  if (!src) {
    src = relicIcon(relic.colors);
    fallback.set(relic.id, src);
  }
  return src;
}
