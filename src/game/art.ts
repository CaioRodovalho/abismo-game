import type { RegionId } from '../core/types.ts';
import { pickById, skinById } from './cosmetics.ts';
import * as A from './legacyArt.ts';

/**
 * Texturas desenhadas com Canvas 2D em alta resolução (T px por célula) e registradas no Phaser.
 * O terreno usa o traço da versão 5 (legacyArt.ts). Nenhum arquivo de imagem é necessário.
 */
export const T = 128;

type Ctx = CanvasRenderingContext2D;
export type Painter = (c: Ctx) => void;

function canvas(w = T, h = T): [HTMLCanvasElement, Ctx] {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return [c, c.getContext('2d')!];
}

function rad(c: Ctx, x: number, y: number, r: number, stops: [number, string][]) {
  const g = c.createRadialGradient(x, y, 0, x, y, r);
  for (const [o, col] of stops) g.addColorStop(o, col);
  return g;
}

export interface TextureSink {
  add(key: string, canvas: HTMLCanvasElement): void;
}

function paint(sink: TextureSink, key: string, p: Painter, w = T, h = T) {
  const [cv, c] = canvas(w, h);
  p(c);
  sink.add(key, cv);
}

/** Desenha no espaço clássico de 64 unidades, escalado para T px. */
function classic(sink: TextureSink, key: string, region: RegionId, fn: () => void) {
  paint(sink, key, (c) => {
    c.scale(T / 64, T / 64);
    A.useContext(c, region);
    fn();
  });
}

// ---------- Elementos novos no mesmo traço ----------

function door(open: boolean) {
  return () => {
    A.rr(1, 1, 62, 62, 7, '#1e2630');
    for (let j = 0; j < 3; j++) for (const x of [0, 49]) A.artStone(x, 2 + j * 20, 15, 20, j);
    A.artStone(12, 0, 40, 15, 3);
    if (open) {
      A.rr(12, 13, 40, 48, 6, '#09131d');
      A.artGlow(32, 40, 26, '#7cf0c455');
      for (let j = 0; j < 4; j++) A.rr(16, 20 + j * 10, 32, 4, 2, '#2f6a5c');
      return;
    }
    A.rr(13, 14, 38, 47, 4, A.artGrad(0, 14, 0, 61, [
      [0, '#9b97a8'],
      [0.5, '#6d6979'],
      [1, '#403d4b'],
    ]), '#2d2b33');
    for (const y of [24, 36, 48]) A.line([[16, y], [48, y]], '#3a3744', 2);
    A.artGlow(32, 37, 10, '#7cf0c4aa');
    A.ellipse(32, 37, 5, 5, '#5ce1b0');
  };
}

function plate() {
  A.ellipse(32, 50, 24, 7, '#0007');
  A.rr(10, 14, 44, 38, 9, '#3a3744', '#1b1a22');
  A.rr(14, 17, 36, 30, 7, A.artGrad(0, 17, 0, 47, [
    [0, '#9ef7d2'],
    [0.5, '#3fb48d'],
    [1, '#1f6a55'],
  ]));
  A.line([[18, 21], [44, 21]], '#e8fff4', 2);
  A.artGlow(32, 32, 20, '#7cf0c444');
}

function switchTile(flip: boolean) {
  return () => {
    A.rr(6, 10, 52, 48, 8, '#283048', '#9c82b9');
    A.ellipse(32, 35, 20, 15, '#1b1630');
    A.ellipse(32, 31, 18, 14, A.artGrad(0, 17, 0, 45, flip ? [
      [0, '#b6dcff'],
      [1, '#2f6fd0'],
    ] : [
      [0, '#ffc0c8'],
      [1, '#c8303f'],
    ]));
    A.ellipse(26, 26, 5, 3, '#ffffff88');
    A.artGlow(32, 31, 22, flip ? '#4fa3ff55' : '#ff5a6e55');
  };
}

function barrier(color: 'red' | 'blue', up: boolean) {
  const [hi, mid, lo] = color === 'red' ? ['#ffb3bd', '#e0465a', '#7a1426'] : ['#b8dcff', '#3d8de8', '#163f80'];
  return () => {
    if (up) {
      A.rr(3, 3, 58, 58, 8, '#141a2a');
      A.rr(5, 4, 54, 54, 8, A.artGrad(0, 4, 0, 58, [
        [0, hi],
        [0.4, mid],
        [1, lo],
      ]));
      A.path([[8, 8], [40, 6], [30, 20], [9, 22]], '#ffffff40');
      A.line([[16, 48], [48, 16]], '#ffffffaa', 3);
      A.artGlow(32, 32, 30, mid + '44');
    } else {
      A.rr(8, 8, 48, 48, 8, mid + '22');
      A.line([[12, 12], [52, 12], [52, 52], [12, 52], [12, 12]], mid + 'aa', 2);
      A.ellipse(32, 32, 4, 4, mid + '88');
    }
  };
}

function lava(frame: number) {
  return () => {
    A.rect(0, 0, 64, 64, A.artGrad(0, 0, 0, 64, [
      [0, '#ffb43c'],
      [0.6, '#e2541e'],
      [1, '#9c2414'],
    ]));
    for (let j = 0; j < 6; j++) {
      const x = (j * 23 + frame * 11) % 64;
      const y = (j * 37 + frame * 7) % 64;
      A.ellipse(x, y, 6 + (j % 3) * 3, 3 + (j % 2) * 2, j % 2 ? '#fff0965a' : '#8a160a55');
    }
    A.artGlow(32, 32, 40, '#ffd76a33');
  };
}

function crawler(region: RegionId, frame: number): Painter {
  const body = region === 'ice' ? '#e8f4ff' : region === 'fire' ? '#ff8a3c' : region === 'crystal' ? '#c48cff' : '#9bd46a';
  const dark = region === 'ice' ? '#7a9cc0' : region === 'fire' ? '#a3401a' : region === 'crystal' ? '#6a3cb0' : '#4f7d2c';
  return (c) => {
    c.fillStyle = 'rgba(0,0,0,.4)';
    c.beginPath();
    c.ellipse(T * 0.5, T * 0.84, T * 0.36, T * 0.07, 0, 0, Math.PI * 2);
    c.fill();
    const bob = frame ? 4 : 0;
    for (let k = 3; k >= 0; k--) {
      const x = T * 0.25 + k * 18;
      const y = T * 0.62 + (k % 2 ? bob : -bob);
      c.fillStyle = rad(c, x - 6, y - 8, 28, [
        [0, '#ffffff'],
        [0.25, k % 2 ? dark : body],
        [1, dark],
      ]);
      c.beginPath();
      c.arc(x, y, k === 3 ? 26 : 20, 0, Math.PI * 2);
      c.fill();
      c.strokeStyle = 'rgba(20,10,20,.55)';
      c.lineWidth = 4;
      c.stroke();
    }
    const hx = T * 0.25 + 54;
    c.fillStyle = '#fff';
    c.beginPath();
    c.arc(hx + 6, T * 0.56, 9, 0, Math.PI * 2);
    c.fill();
    c.fillStyle = '#1a1020';
    c.beginPath();
    c.arc(hx + 9, T * 0.56, 5, 0, Math.PI * 2);
    c.fill();
    c.strokeStyle = dark;
    c.lineWidth = 5;
    c.lineCap = 'round';
    c.beginPath();
    c.moveTo(hx, T * 0.42);
    c.lineTo(hx + 8, T * 0.24);
    c.stroke();
  };
}

// ---------- Partículas ----------

const spark: Painter = (c) => {
  c.fillStyle = rad(c, 16, 16, 16, [
    [0, 'rgba(255,255,255,1)'],
    [0.4, 'rgba(255,255,255,.6)'],
    [1, 'rgba(255,255,255,0)'],
  ]);
  c.fillRect(0, 0, 32, 32);
};

const chunk: Painter = (c) => {
  c.fillStyle = '#fff';
  c.beginPath();
  c.roundRect(4, 4, 16, 16, 4);
  c.fill();
};

const ring: Painter = (c) => {
  c.strokeStyle = '#fff';
  c.lineWidth = 6;
  c.beginPath();
  c.arc(T / 2, T / 2, T / 2 - 6, 0, Math.PI * 2);
  c.stroke();
};

const hintArrow: Painter = (c) => {
  c.fillStyle = '#ffe9a8';
  c.strokeStyle = '#8a5a14';
  c.lineWidth = 6;
  c.beginPath();
  c.moveTo(T / 2, 14);
  c.lineTo(T - 22, T / 2);
  c.lineTo(T / 2 + 16, T / 2);
  c.lineTo(T / 2 + 16, T - 16);
  c.lineTo(T / 2 - 16, T - 16);
  c.lineTo(T / 2 - 16, T / 2);
  c.lineTo(22, T / 2);
  c.closePath();
  c.fill();
  c.stroke();
};

const vignette =
  (w: number, h: number): Painter =>
  (c) => {
    c.fillStyle = rad(c, w / 2, h / 2, Math.max(w, h) * 0.7, [
      [0.5, 'rgba(0,0,0,0)'],
      [1, 'rgba(0,0,0,.55)'],
    ]);
    c.fillRect(0, 0, w, h);
  };

const REGION_IDS: RegionId[] = ['forest', 'ice', 'fire', 'crystal'];

/** Gera todas as texturas do tabuleiro (menos o explorador, que depende da skin). */
export function buildTextures(sink: TextureSink) {
  for (const r of REGION_IDS) {
    for (let v = 0; v < 3; v++) {
      classic(sink, `${r}:floor${v}`, r, () => A.artFloor(v * 7 + 3));
      classic(sink, `${r}:dirt${v}`, r, () => A.artEarth(v * 5 + 2));
      classic(sink, `${r}:wall${v}`, r, () => A.artWall(v * 3));
    }
    classic(sink, `${r}:rock`, r, () => A.artRock());
    const root = (cracked: boolean) => () => {
      if (r === 'forest') {
        A.artRoots(4);
        if (cracked) A.line([[10, 8], [30, 30], [22, 44], [40, 58]], '#1b120c', 4);
      } else if (r === 'ice') A.artIce(cracked ? 'crack' : 'thick', 2);
      else if (r === 'fire') A.artMagmaCrust(5, cracked);
      else A.artQuartz(6, cracked);
    };
    classic(sink, `${r}:root`, r, root(false));
    classic(sink, `${r}:root1`, r, root(true));
    classic(sink, `${r}:fragile`, r, () => {
      if (r === 'ice') A.artIce('crack', 1);
      else {
        A.artFloor(9);
        A.line([[4, 12], [26, 22], [20, 37], [43, 43], [54, 60]], '#000a', 5);
        A.line([[26, 22], [45, 8]], '#000a', 3);
        A.line([[5, 14], [27, 24], [22, 38], [44, 45], [54, 59]], '#e7aa7666', 1.5);
      }
    });
    classic(sink, `${r}:spikes`, r, () => {
      A.artFloor(2);
      A.artSpikes();
    });
    classic(sink, `${r}:door`, r, door(false));
    classic(sink, `${r}:doorOpen`, r, door(true));
    paint(sink, `${r}:crawler0`, crawler(r, 0));
    paint(sink, `${r}:crawler1`, crawler(r, 1));
  }
  classic(sink, 'gem', 'forest', () => A.artGem());
  classic(sink, 'key', 'forest', () => A.artKey());
  classic(sink, 'gate', 'forest', () => A.artGate('gate'));
  classic(sink, 'exit', 'forest', () => A.artGate('exit'));
  classic(sink, 'exitOpen', 'forest', () => A.artGate('exitOpen'));
  classic(sink, 'ice', 'ice', () => A.artIce('flat', 0));
  classic(sink, 'portal', 'crystal', () => A.artPortal());
  classic(sink, 'obsidian', 'fire', () => A.artObsidian(4));
  classic(sink, 'bomb', 'fire', () => A.artBomb(false));
  classic(sink, 'bombLit', 'fire', () => A.artBomb(true));
  classic(sink, 'geyserIdle', 'fire', () => A.artVent('idle', false));
  classic(sink, 'geyserWarn', 'fire', () => A.artVent('warn', false));
  classic(sink, 'geyserErupt', 'fire', () => A.artVent('hot', false));
  classic(sink, 'plate', 'forest', plate);
  classic(sink, 'lava0', 'fire', lava(0));
  classic(sink, 'lava1', 'fire', lava(1));
  classic(sink, 'switch0', 'crystal', switchTile(false));
  classic(sink, 'switch1', 'crystal', switchTile(true));
  classic(sink, 'redUp', 'crystal', barrier('red', true));
  classic(sink, 'redDown', 'crystal', barrier('red', false));
  classic(sink, 'blueUp', 'crystal', barrier('blue', true));
  classic(sink, 'blueDown', 'crystal', barrier('blue', false));
  for (let d = 0; d < 4; d++) {
    paint(sink, `arrow${d}`, (c) => {
      c.translate(T / 2, T / 2);
      c.rotate((d * Math.PI) / 2);
      c.translate(-T / 2, -T / 2);
      c.scale(T / 64, T / 64);
      A.useContext(c, 'crystal');
      A.artArrow();
    });
  }
  paint(sink, 'spark', spark, 32, 32);
  paint(sink, 'chunk', chunk, 24, 24);
  paint(sink, 'ring', ring);
  paint(sink, 'hint', hintArrow);
  paint(sink, 'vignette', vignette(512, 512), 512, 512);
}

export const MINER_POSES = ['front', 'frontDig', 'side', 'sideStep', 'sideDig', 'back', 'backStep'] as const;
export type MinerPoseKey = (typeof MINER_POSES)[number];

/** Gera o explorador (7 poses) com a skin e a picareta equipadas. */
export function buildMiner(sink: TextureSink, skinId: string, pickId: string) {
  const skin = skinById(skinId).colors;
  const pick = pickById(pickId).colors;
  const poses: Record<MinerPoseKey, A.MinerPose> = {
    front: { side: false, back: false, stride: 0, swing: 0 },
    frontDig: { side: false, back: false, stride: 0, swing: 0.9 },
    side: { side: true, back: false, stride: 0, swing: 0 },
    sideStep: { side: true, back: false, stride: 0.8, swing: 0 },
    sideDig: { side: true, back: false, stride: 0.2, swing: 1 },
    back: { side: false, back: true, stride: 0, swing: 0 },
    backStep: { side: false, back: true, stride: 0.8, swing: 0 },
  };
  for (const k of MINER_POSES) {
    classic(sink, `miner:${k}`, 'forest', () => A.artMiner(skin, pick, poses[k]));
  }
}

export type PreviewPose = 'front' | 'dig' | 'side' | 'back';
const PREVIEW_POSES: Record<PreviewPose, A.MinerPose> = {
  front: { side: false, back: false, stride: 0, swing: 0 },
  dig: { side: true, back: false, stride: 0.2, swing: 1 },
  side: { side: true, back: false, stride: 0.6, swing: 0 },
  back: { side: false, back: true, stride: 0, swing: 0 },
};
const previewCache = new Map<string, string>();

/** O explorador de verdade (mesmo desenho da caverna) como imagem para os menus. Fica em cache. */
export function minerPreview(skinId: string, pickId: string, size = 256, pose: PreviewPose = 'front'): string {
  const key = `${skinId}|${pickId}|${size}|${pose}`;
  const hit = previewCache.get(key);
  if (hit) return hit;
  const [cv, c] = canvas(size, size);
  // Margem para a ponta da picareta não encostar na borda.
  c.scale(size / 72, size / 72);
  c.translate(4, 5);
  A.useContext(c, 'forest');
  A.artMiner(skinById(skinId).colors, pickById(pickId).colors, PREVIEW_POSES[pose]);
  const url = cv.toDataURL('image/png');
  previewCache.set(key, url);
  return url;
}

/** Ícone da picareta (mesmo desenho usado na mão do explorador). */
export function pickIcon(pickId: string, size = 160): string {
  const key = `pick|${pickId}|${size}`;
  const hit = previewCache.get(key);
  if (hit) return hit;
  const [cv, c] = canvas(size, size);
  c.scale(size / 64, size / 64);
  A.useContext(c, 'forest');
  const col = pickById(pickId).colors;
  A.artGlow(32, 28, 30, col.metal + '55');
  c.translate(17.7, 49);
  c.scale(1.9, 1.9);
  A.artPickTool(col);
  const url = cv.toDataURL('image/png');
  previewCache.set(key, url);
  return url;
}

/** Ícone de relíquia desenhado como cristal (data URL). */
export function relicIcon(colors: [string, string, string], size = 128): string {
  const [cv, c] = canvas(size, size);
  c.scale(size / 64, size / 64);
  A.useContext(c, 'crystal');
  A.artGlow(32, 32, 30, colors[0] + '88');
  A.artCrystal(32, 33, 40, 46, colors[0], colors[1], colors[2]);
  A.artSpark(16, 14, 5, '#fff');
  return cv.toDataURL('image/png');
}

/** Miniatura de uma caverna (tela do puzzle diário). */
export function boardPreview(rows: string[], region: RegionId, cell = 26): string {
  const h = rows.length;
  const w = Math.max(...rows.map((r) => r.length));
  const [cv, c] = canvas(w * cell, h * cell);
  const classicSkin = skinById('classic').colors;
  const basicPick = pickById('basic').colors;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const ch = rows[y][x] ?? '#';
      const i = y * w + x;
      c.save();
      c.translate(x * cell, y * cell);
      c.scale(cell / 64, cell / 64);
      A.useContext(c, region);
      A.artFloor(i);
      switch (ch) {
        case '#':
          A.artWall(i);
          break;
        case '.':
          A.artEarth(i);
          break;
        case 'O':
        case '%':
          A.artRock();
          break;
        case 'D':
        case '$':
          A.artGem();
          break;
        case 'E':
          A.artGate('exit');
          break;
        case 'K':
          A.artKey();
          break;
        case 'G':
          A.artGate('gate');
          break;
        case 'R':
          A.artRoots(i);
          break;
        case 'X':
          A.artObsidian(i);
          break;
        case 'B':
          A.artBomb(false);
          break;
        case '~':
          A.artIce('flat', i);
          break;
        case 'P':
          A.artPortal();
          break;
        case '^':
          A.artSpikes();
          break;
        case 'g':
        case 'h':
          A.artVent('idle', ch === 'h');
          break;
        case 'L':
          lava(0)();
          break;
        case '@':
          A.artMiner(classicSkin, basicPick, { side: false, back: false, stride: 0, swing: 0 });
          break;
      }
      c.restore();
    }
  }
  return cv.toDataURL('image/png');
}
