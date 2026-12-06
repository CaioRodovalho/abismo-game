import type { RegionId } from '../core/types.ts';

/** A campanha compartilha as ilustrações da Essência, sem duplicar sprites por fase. */
export const CAMPAIGN_ART_DIR = 'assets/ui/forest-pilot';
export const CAMPAIGN_DIRT = ['dirt0', 'dirt1', 'dirt2'] as const;
export const CAMPAIGN_WALL = ['wall0', 'wall1', 'wall2'] as const;
export const CAMPAIGN_TERRAIN = ['floor', ...CAMPAIGN_DIRT, ...CAMPAIGN_WALL] as const;
export const CAMPAIGN_TILES = [...CAMPAIGN_TERRAIN, 'gem', 'exit'] as const;
export type CampaignTerrain = (typeof CAMPAIGN_TERRAIN)[number];
export type CampaignTile = (typeof CAMPAIGN_TILES)[number] | 'exit-open';
export const campaignTileKey = (tile: CampaignTile, region?: RegionId) =>
  region && region !== 'forest' ? `essencia:${region}:${tile}` : `essencia:${tile}`;

/** Luz média do material por bioma. Conserva relevos e contraste da imagem-base.
 * Ordem: piso (escuro), terra escavável, parede sólida (dessaturada). */
type Grade = readonly [string, string, string];
const grades: Record<Exclude<RegionId, 'forest'>, Grade> = {
  ice: ['#192b42', '#aac0d2', '#4b647b'],
  fire: ['#20181c', '#985d41', '#55434a'],
  crystal: ['#191c32', '#8b76b2', '#4b4668'],
  fungi: ['#172b2a', '#94688d', '#445957'],
  mine: ['#211f21', '#946746', '#5a544b'],
  shadow: ['#1b1c2e', '#87718f', '#49465a'],
  ruins: ['#1b2827', '#9c805b', '#626353'],
  hive: ['#252222', '#b2824f', '#695647'],
};

export function gradeCampaignTerrain(source: CanvasImageSource, tile: CampaignTerrain, region: Exclude<RegionId, 'forest'>) {
  // Os WebP de terreno compartilham o mesmo tamanho; esta textura é criada uma vez por bioma.
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 128;
  const c = canvas.getContext('2d')!;
  c.drawImage(source, 0, 0, 128, 128);
  const pixels = c.getImageData(0, 0, 128, 128);
  const kind = tile === 'floor' ? 0 : tile.startsWith('dirt') ? 1 : 2;
  const base = [29, 129, 87][kind];
  const mix = [0.82, 0.84, 0.80][kind];
  const hex = grades[region][kind];
  const goal = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
  const d = pixels.data;
  for (let i = 0; i < d.length; i += 4) {
    if (!d[i + 3]) continue;
    const shade = (d[i] * .2126 + d[i + 1] * .7152 + d[i + 2] * .0722 - base) * .9;
    for (let k = 0; k < 3; k++) d[i + k] = d[i + k] * (1 - mix) + (goal[k] + shade) * mix;
  }
  c.putImageData(pixels, 0, 0);
  return canvas;
}
