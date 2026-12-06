/** Edição de arte para avaliação: apenas o primeiro tabuleiro da campanha. */
export const FOREST_PILOT_DIR = 'assets/ui/forest-pilot';
export const FOREST_PILOT_TILES = [
  'floor', 'wall0', 'wall1', 'wall2', 'dirt0', 'dirt1', 'dirt2', 'gem', 'exit',
] as const;
export type ForestPilotTile = (typeof FOREST_PILOT_TILES)[number] | 'exit-open';
export const forestPilotKey = (tile: ForestPilotTile) => `forest-pilot:${tile}`;
export const forestPilotDirt = (variant: number) => FOREST_PILOT_TILES[4 + variant];
