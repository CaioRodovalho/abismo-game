import type { RegionId } from '../core/types.ts';
import type { TextureSink } from './art.ts';
import * as A from './legacyArt.ts';

const origin: [number, number] = [32, 30];
export const SOIL_PIECES = [
  { edge: [[0, 22], [0, 0], [22, 0]], cx: 13, cy: 13, tilt: -29 },
  { edge: [[22, 0], [64, 0], [64, 16]], cx: 42, cy: 12, tilt: 32 },
  { edge: [[64, 16], [64, 64], [55, 64]], cx: 54, cy: 37, tilt: 38 },
  { edge: [[55, 64], [15, 64]], cx: 36, cy: 49, tilt: -27 },
  { edge: [[15, 64], [0, 64], [0, 22]], cx: 14, cy: 43, tilt: -35 },
] as const;
export const soilPieceKey = (region: RegionId, variant: number, i: number) => `${region}:dirt${variant}:piece${i}`;

/** Recorta o bloco do próprio jogo, com a mesma paleta e os mesmos grãos de cada região. */
export function buildSoilPieces(sink: TextureSink, region: RegionId, texture?: (variant: number) => CanvasImageSource) {
  for (let v = 0; v < 3; v++) {
    for (const [i, piece] of SOIL_PIECES.entries()) {
      const canvas = document.createElement('canvas');
      canvas.width = canvas.height = 64;
      const c = canvas.getContext('2d')!;
      c.save();
      c.beginPath();
      c.moveTo(...origin);
      for (const [x, y] of piece.edge) c.lineTo(x, y);
      c.closePath();
      c.clip();
      A.useContext(c, region);
      if (texture) c.drawImage(texture(v), 0, 0, 64, 64);
      else A.artEarth(v * 5 + 2);
      const a = piece.edge[0];
      const z = piece.edge[piece.edge.length - 1];
      A.line([[a[0], a[1]], origin, [z[0], z[1]]], '#281921aa', 2.6);
      c.restore();
      sink.add(soilPieceKey(region, v, i), canvas);
    }
  }
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 64;
  const c = canvas.getContext('2d')!;
  A.useContext(c, region);
  A.line([[10, 24], [21, 26], origin, [29, 19], [24, 8]], '#291c20aa', 1.8);
  A.line([origin, [43, 26], [54, 20]], '#291c20aa', 1.8);
  A.line([origin, [26, 42], [19, 49]], '#291c20aa', 1.8);
  A.line([origin, [42, 42], [51, 48]], '#291c20aa', 1.8);
  sink.add('dirt:impact', canvas);
}
