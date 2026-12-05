import type { RegionId } from '../core/types.ts';

/**
 * Arte das células portada da versão 5 (mesmo traço do jogo original).
 * Tudo é desenhado num espaço de 64×64 unidades; quem chama ajusta a escala.
 */

let ctx!: CanvasRenderingContext2D;
let region: RegionId = 'forest';

/** Contexto em uso (para desenhos novos que precisam de caminhos livres). */
export const ctx_ = () => ctx;

export function useContext(c: CanvasRenderingContext2D, r: RegionId) {
  ctx = c;
  region = r;
}

type Pt = [number, number];
type Fill = string | CanvasGradient;

/** [solo, claro, escuro, ar] por região. */
export const PALETTES: Record<RegionId, [string, string, string, string]> = {
  forest: ['#a16a42', '#d09a59', '#5c382b', '#182332'],
  ice: ['#548da6', '#b5e5ef', '#3c708c', '#142c46'],
  fire: ['#a34e38', '#dd8550', '#5e2f2c', '#331a24'],
  crystal: ['#73549a', '#bd9cde', '#493568', '#201a3a'],
  fungi: ['#5a4566', '#9a7fb2', '#3a2e48', '#0f1c1c'],
  mine: ['#6b4a2e', '#a37a4c', '#4a321e', '#16110d'],
  shadow: ['#3e3552', '#5a4e74', '#2a2338', '#0c0a14'],
  ruins: ['#4e6a6a', '#86b3a8', '#304848', '#0b1a1e'],
  hive: ['#8a5a1e', '#c48a3a', '#5a3a12', '#1a0e04'],
};

export function rr(x: number, y: number, w: number, h: number, r: number, c: Fill, stroke?: string) {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
  ctx.fillStyle = c;
  ctx.fill();
  if (stroke) {
    ctx.strokeStyle = stroke;
    ctx.lineWidth = Math.max(1, w * 0.035);
    ctx.stroke();
  }
}

export function path(points: Pt[], c: Fill) {
  ctx.fillStyle = c;
  ctx.beginPath();
  points.forEach((p, i) => (i ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1])));
  ctx.closePath();
  ctx.fill();
}

export function ellipse(x: number, y: number, rx: number, ry: number, c: Fill) {
  ctx.beginPath();
  ctx.ellipse(x, y, rx, ry, 0, 0, 7);
  ctx.fillStyle = c;
  ctx.fill();
}

export function rect(x: number, y: number, w: number, h: number, c: Fill) {
  ctx.fillStyle = c;
  ctx.fillRect(x, y, w, h);
}

export function line(points: Pt[], c: string, w: number) {
  ctx.strokeStyle = c;
  ctx.lineWidth = w;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.beginPath();
  points.forEach((p, i) => (i ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1])));
  ctx.stroke();
}

export function artGlow(x: number, y: number, r: number, c: string) {
  const g = ctx.createRadialGradient(x, y, 0, x, y, r);
  g.addColorStop(0, c);
  g.addColorStop(1, '#0000');
  ctx.fillStyle = g;
  ctx.fillRect(x - r, y - r, r * 2, r * 2);
}

export function artGrad(x: number, y: number, x2: number, y2: number, stops: [number, string][]) {
  const g = ctx.createLinearGradient(x, y, x2, y2);
  stops.forEach(([p, c]) => g.addColorStop(p, c));
  return g;
}

function artCurve(pts: number[][], c: string, w: number) {
  ctx.beginPath();
  ctx.moveTo(pts[0][0], pts[0][1]);
  for (let j = 1; j < pts.length; j++) {
    const b = pts[j];
    ctx.bezierCurveTo(b[0], b[1], b[2], b[3], b[4], b[5]);
  }
  ctx.strokeStyle = c;
  ctx.lineWidth = w;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.stroke();
}

export function artSpark(x: number, y: number, r: number, c = '#fff4c9') {
  path(
    [
      [x, y - r],
      [x + r * 0.23, y - r * 0.23],
      [x + r, y],
      [x + r * 0.23, y + r * 0.23],
      [x, y + r],
      [x - r * 0.23, y + r * 0.23],
      [x - r, y],
      [x - r * 0.23, y - r * 0.23],
    ],
    c,
  );
}

export function artFloor(i: number) {
  const air = PALETTES[region][3];
  rect(0, 0, 64, 64, artGrad(0, 0, 64, 64, [
    [0, air],
    [1, '#0a1321'],
  ]));
  const n = (i * 53 + 11) % 101;
  for (let j = 0; j < 7; j++) {
    const x = 5 + ((n + j * 29) % 54);
    const y = 5 + ((n * 3 + j * 17) % 54);
    ellipse(x, y, 1.2 + (j % 2), 0.8, '#a8c1d114');
  }
  // Friso discreto: ajuda a ler a grade sem redesenhar o piso.
  line([[4, 2], [60, 2]], '#b9c9d31a', 1);
  line([[3, 63], [63, 63]], '#0003', 1);
}

const STONE: Record<RegionId, [string, string, string]> = {
  forest: ['#a79878', '#73664f', '#403e36'],
  ice: ['#a4c5df', '#6186a4', '#304b66'],
  fire: ['#a18075', '#674a4a', '#382934'],
  crystal: ['#aa94c5', '#706184', '#382e50'],
  fungi: ['#8ea2a6', '#586c70', '#2c383c'],
  mine: ['#9a8c7a', '#625648', '#33291f'],
  shadow: ['#5e5878', '#3a3550', '#1e1a2c'],
  ruins: ['#a6b8a8', '#687e74', '#33443e'],
  hive: ['#c8a060', '#8a6430', '#4a3214'],
};
const ROCK: Record<RegionId, [string, string, string]> = {
  forest: ['#b0baa4', '#65776c', '#2d4547'],
  ice: ['#bed3df', '#7599b5', '#344a69'],
  fire: ['#bd9a85', '#76514d', '#3b303c'],
  crystal: ['#b6a5cc', '#76668e', '#40344f'],
  fungi: ['#b0a4bc', '#6e6280', '#3a3248'],
  mine: ['#b8ab98', '#7a6c5a', '#3e3428'],
  shadow: ['#8a84a6', '#56506e', '#2a2638'],
  ruins: ['#d6cfb4', '#968c70', '#4c4636'],
  hive: ['#cdb894', '#8c7a62', '#4e4232'],
};

export function artStone(x: number, y: number, w: number, h: number, seed = 0, kind: 'wall' | 'rock' | 'obsidian' = 'wall') {
  const [hi, mid, lo] = kind === 'rock' ? ROCK[region] : kind === 'obsidian' ? ['#8c849d', '#494258', '#211e30'] : STONE[region];
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(w / 64, h / 64);
  path([[5, 18], [17, 5], [42, 3], [57, 15], [61, 35], [53, 53], [35, 61], [15, 55], [3, 39]], '#17202b');
  path(
    [[7, 19], [19, 7], [41, 5], [55, 17], [58, 35], [50, 51], [34, 57], [17, 52], [6, 38]],
    artGrad(9, 5, 49, 58, [
      [0, hi],
      [0.45, mid],
      [1, lo],
    ]),
  );
  path([[7, 19], [19, 7], [41, 5], [46, 20], [30, 31], [13, 29]], artGrad(8, 7, 40, 30, [
    [0, '#ffffff45'],
    [1, hi + '44'],
  ]));
  path([[46, 20], [55, 17], [58, 35], [50, 51], [34, 57], [30, 31]], lo + '88');
  path([[13, 29], [30, 31], [34, 57], [17, 52], [6, 38]], mid + '88');
  line([[46, 20], [37, 32], [42, 40], [29, 49]], lo, 2.1);
  line([[10, 19], [20, 9], [39, 7]], hi, 2);
  for (let j = 0; j < 7; j++) {
    const xx = 11 + ((seed * 17 + j * 31) % 41);
    const yy = 12 + ((seed * 13 + j * 19) % 37);
    ellipse(xx, yy, 1 + (j % 2), 1, '#fff1');
  }
  ctx.restore();
}

export function artLeaf(x: number, y: number, a: number, scale = 1) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(a);
  ctx.scale(scale, scale);
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.quadraticCurveTo(-9, -10, 0, -20);
  ctx.quadraticCurveTo(13, -10, 0, 0);
  ctx.fillStyle = artGrad(-8, -15, 7, 0, [
    [0, '#d0e58a'],
    [0.45, '#6da34c'],
    [1, '#225a3b'],
  ]);
  ctx.fill();
  line([[0, -2], [1, -15]], '#d7e99b80', 1);
  ctx.restore();
}

export function artWall(i: number) {
  rr(0, 0, 64, 64, 4, '#242b31');
  artStone(-3, -2, 70, 35, i);
  artStone(-3, 30, 36, 36, i + 1);
  artStone(31, 30, 36, 36, i + 2);
  if (region === 'forest' && i % 3 === 0) {
    artLeaf(9, 13, -0.8, 0.45);
    artLeaf(22, 7, 1.2, 0.38);
  }
}

export function artEarth(i: number) {
  const [soil, light, dark] = PALETTES[region];
  rr(1, 2, 62, 61, 6, '#1a2630');
  rr(2, 1, 60, 58, 7, artGrad(5, 0, 45, 60, [
    [0, light],
    [0.4, soil],
    [1, dark],
  ]));
  line([[7, 7], [20, 4], [43, 5], [56, 10]], '#fff3', 2);
  line([[5, 51], [12, 57], [49, 57], [58, 50]], '#0005', 3);
  line([[9, 12], [15, 8], [29, 8]], '#ffe6bd34', 1.2);
  line([[15, 53], [27, 54], [40, 54], [48, 51]], '#fff2', 1);
  for (let j = 0; j < 10; j++) {
    const x = 8 + ((i * 41 + j * 23) % 48);
    const y = 10 + ((i * 17 + j * 31) % 42);
    ellipse(x, y, 2 + (j % 3), 1 + (j % 2), dark + '88');
    ellipse(x - 1, y - 1, 1.4, 1, '#fff2');
  }
}

export function artRock() {
  ellipse(32, 57, 28, 6, '#0008');
  artStone(2, 1, 60, 60, 3, 'rock');
}

export function artCrystal(x: number, y: number, w: number, h: number, base = '#46d8dc', pale = '#d8ffff', deep = '#176d9b') {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(w / 40, h / 48);
  path([[-22, -9], [-13, -24], [13, -24], [22, -9], [0, 25]], '#142638');
  path([[-20, -9], [-12, -22], [12, -22], [20, -9], [0, 23]], base);
  path([[-20, -9], [0, -9], [0, 23]], deep);
  path([[-12, -22], [12, -22], [0, -9]], pale);
  path([[0, -9], [20, -9], [0, 23]], artGrad(0, -8, 18, 19, [
    [0, base],
    [1, deep],
  ]));
  path([[-12, -22], [-20, -9], [0, -9]], base);
  line([[-18, -9], [-11, -21], [11, -21]], pale, 1.6);
  line([[0, -9], [0, 21]], pale + '65', 1);
  ctx.restore();
}

export function artGem() {
  // Prévia em Canvas e reserva caso gem-abismo.svg não carregue no Phaser.
  artGlow(32, 31, 29, '#58ffe033');
  const shape: Pt[] = [[14.5, 11], [49.5, 11], [58.5, 25.5], [32, 55], [5.5, 25.5]];
  path(shape, '#46cef0');
  path([[5.5, 25.5], [32, 55], [18, 25.5]], '#1879b8');
  path([[46, 25.5], [32, 55], [58.5, 25.5]], '#173c99');
  path([[18, 25.5], [32, 55], [46, 25.5]], '#28c9e7');
  path([[14.5, 11], [49.5, 11], [41.5, 18], [22.5, 18]], '#dbffff');
  path([[22.5, 18], [41.5, 18], [46, 25.5], [18, 25.5]], '#83fff6');
  line([[7, 25.5], [57, 25.5]], '#c1fffb', .9);
  artSpark(52.5, 9.5, 5, '#c6fffb');
}

export function artKey() {
  ctx.save();
  ctx.translate(32, 32);
  ctx.rotate(-0.7);
  const gold = artGrad(0, -14, 0, 13, [
    [0, '#fff2b0'],
    [0.45, '#f8c45c'],
    [1, '#a66a25'],
  ]);
  ellipse(-13, 2, 13, 13, '#4f3428');
  ellipse(-13, 0, 13, 13, gold);
  ellipse(-13, 0, 6, 6, '#17242b');
  rr(-2, -5, 29, 10, 2, gold, '#865126');
  rr(13, 1, 6, 11, 1, gold);
  rr(22, 2, 5, 7, 1, gold);
  line([[0, -3], [24, -3]], '#fff4c3', 1.4);
  ctx.restore();
}

/** Portão dourado, saída aberta ou saída trancada (com o X vermelho). */
export function artGate(kind: 'gate' | 'exit' | 'exitOpen') {
  rr(1, 1, 62, 62, 7, '#1e2630');
  for (let j = 0; j < 3; j++) for (const x of [0, 49]) artStone(x, 2 + j * 20, 15, 20, j);
  artStone(12, 0, 40, 15, 3);
  rr(12, 13, 40, 48, 6, '#09131d');
  if (kind === 'gate') {
    for (let j = 0; j < 4; j++) {
      const x = 15 + j * 10;
      rr(x, 14, 6, 45, 2, artGrad(x, 0, x + 6, 0, [
        [0, '#ffe1a1'],
        [1, '#93602d'],
      ]));
    }
    rr(12, 24, 40, 5, 1, '#d69f52');
    rr(12, 47, 40, 5, 1, '#d69f52');
    ctx.strokeStyle = '#ffda86';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.arc(32, 30, 8, Math.PI, 0);
    ctx.stroke();
    rr(21, 30, 22, 18, 4, artGrad(0, 30, 0, 48, [
      [0, '#ffe6a0'],
      [1, '#ad712e'],
    ]), '#694626');
    ellipse(32, 37, 3, 3, '#5e4029');
    rect(30, 37, 4, 6, '#5e4029');
  } else if (kind === 'exitOpen') {
    artGlow(32, 33, 29, '#4fffc144');
    for (let j = 0; j < 5; j++) rr(15 + j * 2, 27 + j * 6, 34 - j * 4, 5, 1, ['#153c41', '#245b57', '#307d70', '#48a78e', '#7cdab2'][j]);
    path([[29, 17], [35, 17], [35, 26], [42, 26], [32, 37], [22, 26], [29, 26]], '#c2ffde');
    artCrystal(32, 7, 10, 12, '#8ef4c5', '#e5fff0', '#2a997a');
  } else {
    rr(13, 15, 38, 45, 3, artGrad(13, 15, 49, 60, [
      [0, '#b97562'],
      [0.5, '#8b4346'],
      [1, '#502c3c'],
    ]), '#4a2632');
    line([[32, 15], [32, 59]], '#502738', 2);
    for (const y of [20, 51]) {
      rr(15, y, 34, 4, 1, '#d38c6e');
      for (const x of [18, 46]) ellipse(x, y + 2, 1.5, 1.5, '#673c3c');
    }
    artCrystal(32, 37, 22, 26, '#72939f', '#b2cbd0', '#415866');
    ellipse(52, 10, 6, 6, '#d65a53');
    line([[49, 7], [55, 13]], '#fff0dc', 1.6);
    line([[55, 7], [49, 13]], '#fff0dc', 1.6);
  }
}

export function artRoots(i: number) {
  artEarth(i);
  const vines = [
    [[3, 7], [15, 10, 11, 31, 28, 30], [39, 31, 35, 51, 60, 57]],
    [[46, 2], [29, 12, 42, 24, 27, 35], [16, 46, 21, 53, 3, 59]],
    [[1, 40], [14, 28, 30, 38, 41, 23], [50, 14, 57, 17, 63, 10]],
  ];
  for (const p of vines) {
    artCurve(p, '#302b22', 12);
    artCurve(p, '#77502e', 8);
    const q = p.map((a) => a.map((v, k) => v + (k % 2 ? -2 : 0)));
    artCurve(q, '#c39456', 3.4);
  }
  for (let j = 0; j < 5; j++) {
    const x = 10 + ((j * 19) % 48);
    const y = 9 + ((j * 27) % 44);
    artLeaf(x, y, j * 1.5, 0.65 + (j % 2) * 0.15);
  }
}

/** Gelo: 'flat' = piso liso, 'thick' = gelo espesso, 'crack' = gelo rachado. */
export function artIce(kind: 'flat' | 'thick' | 'crack', i: number) {
  rr(2, 3, 60, 58, 7, '#16354f');
  rr(3, 2, 58, 54, 8, artGrad(0, 0, 60, 60, [
    [0, '#e0faff'],
    [0.28, '#8cd7ed'],
    [0.65, '#428bad'],
    [1, '#275374'],
  ]), '#aad8ee');
  path([[6, 7], [39, 4], [56, 12], [48, 22], [12, 19]], '#e7ffff68');
  path([[9, 39], [27, 24], [56, 26], [47, 50], [13, 53]], '#90e6f133');
  line([[7, 8], [39, 5], [54, 11]], '#efffff', 2);
  if (kind === 'flat') {
    for (let j = 0; j < 3; j++) line([[9, 20 + j * 11], [45, 13 + j * 11]], '#efffff90', 2);
  } else {
    const frag = kind === 'crack';
    line([[24, 4], [32, 18], [23, 28], [38, 40], [30, 55]], frag ? '#244966' : '#4c89ac', frag ? 4 : 2);
    line([[23, 28], [9, 32]], '#e4ffff', 1.5);
    if (kind === 'thick') for (let j = 0; j < 3; j++) rr(12 + j * 14, 48, 10, 5, 2, '#e2f8ff', '#32688a');
    if (frag) line([[38, 40], [53, 29]], '#244966', 3);
  }
  artSpark(45, 12, 4 + (i % 3), '#f6ffff');
}

export function artSpikes() {
  const ice = region === 'ice';
  rr(3, 5, 58, 54, 7, artGrad(0, 5, 0, 59, [
    [0, ice ? '#426b86' : '#4c5144'],
    [1, '#17232d'],
  ]), '#17232d');
  for (let j = 0; j < 3; j++) {
    const x = 13 + j * 19;
    ellipse(x, 43, 9, 5, '#111b23');
    path([[x - 6, 43], [x, 13], [x + 6, 43]], ice ? '#9be6ff' : '#b8c7ab');
    path([[x, 13], [x + 6, 43], [x, 43]], ice ? '#4d86ac' : '#687a69');
    line([[x - 4, 40], [x, 13]], ice ? '#f1ffff' : '#eef3cf', 1.4);
  }
}

export function artFlame(x: number, y: number, h: number, w: number, offset = 0) {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(w / 22, h / 40);
  const sway = Math.sin(offset) * 3;
  ctx.beginPath();
  ctx.moveTo(-12, 0);
  ctx.bezierCurveTo(-23, -12, -7, -19, -10, -31);
  ctx.bezierCurveTo(-2, -26, 1 + sway, -35, 2 + sway, -44);
  ctx.bezierCurveTo(11, -30, 8, -22, 16, -24);
  ctx.bezierCurveTo(22, -11, 18, -3, 10, 1);
  ctx.quadraticCurveTo(0, 6, -12, 0);
  ctx.fillStyle = artGrad(0, -43, 0, 4, [
    [0, '#fff1a4'],
    [0.32, '#ffb33a'],
    [0.7, '#ff6b20'],
    [1, '#c62b22'],
  ]);
  ctx.fill();
  ctx.beginPath();
  ctx.moveTo(-6, 0);
  ctx.bezierCurveTo(-12, -8, -1, -14, 0, -28);
  ctx.bezierCurveTo(5, -16, 12, -9, 7, 0);
  ctx.quadraticCurveTo(0, 3, -6, 0);
  ctx.fillStyle = artGrad(0, -25, 0, 0, [
    [0, '#fff7bd'],
    [0.7, '#ffdf55'],
    [1, '#ff8c28'],
  ]);
  ctx.fill();
  ctx.restore();
}

export function artVent(state: 'idle' | 'warn' | 'hot', alt: boolean) {
  ellipse(32, 38, 29, 23, '#0007');
  for (let j = 0; j < 7; j++) {
    const a = (j * 2 * Math.PI) / 7;
    artStone(32 + Math.cos(a) * 21 - 9, 36 + Math.sin(a) * 16 - 8, 18, 16, j, 'obsidian');
  }
  ellipse(32, 36, 18, 14, artGrad(0, 20, 0, 50, [
    [0, '#281e24'],
    [1, state === 'hot' ? '#ff8d29' : state === 'warn' ? '#ae4a28' : '#422c30'],
  ]));
  if (state === 'hot') {
    artGlow(32, 28, 34, '#ff8c3766');
    for (let j = 0; j < 3; j++) artFlame(19 + j * 13, 43, 31 + (j === 1 ? 9 : 0), 13, j);
  } else if (state === 'warn') {
    artGlow(32, 36, 25, '#ff9a3f88');
    ellipse(32, 36, 11, 6, '#ffa64d');
    for (let j = 0; j < 3; j++) ellipse(22 + j * 10, 22 - j * 2, 2, 3, '#ffca71');
  } else ellipse(32, 36, 12, 6, '#251b26');
  if (alt) for (const x of [10, 54]) ellipse(x, 52, 3, 3, '#dc9b5c');
}

export function artBomb(lit: boolean) {
  ellipse(32, 52, 23, 7, '#0008');
  ellipse(32, 34, 23, 22, artGrad(9, 9, 51, 55, [
    [0, '#7f8797'],
    [0.35, '#3b4458'],
    [1, '#211c30'],
  ]));
  ellipse(23, 23, 8, 5, '#ffffff44');
  rr(25, 9, 14, 10, 3, '#a88b58', '#3b3038');
  artCurve([[32, 10], [32, 1, 44, -1, 47, 9]], '#d4b68e', 3);
  if (lit) {
    artGlow(47, 9, 16, '#ff9d31bb');
    artSpark(47, 9, 7, '#fff3a1');
  } else artSpark(47, 9, 2.5, '#9a8a70');
}

export function artObsidian(i: number) {
  artStone(1, 1, 62, 62, i, 'obsidian');
  line([[12, 47], [26, 35], [39, 40], [55, 21]], '#ac7cbd66', 2);
}

export function artMagmaCrust(i: number, cracked: boolean) {
  artStone(1, 1, 62, 62, i, 'obsidian');
  artGlow(32, 32, 26, '#ff6a3266');
  line([[21, 3], [28, 20], [17, 33], [40, 43], [33, 61]], '#9c3e26', 6);
  line([[21, 3], [28, 20], [17, 33], [40, 43], [33, 61]], '#ffae52', cracked ? 4 : 2.3);
}

export function artQuartz(i: number, cracked: boolean) {
  artEarth(i);
  artGlow(32, 32, 28, '#cb8cff55');
  for (let j = 0; j < 3; j++) artCrystal(13 + j * 18, 36 - (j % 2) * 8, 15 + (j % 2) * 7, 26 + (j % 2) * 12, '#b17be6', '#f2cfff', '#6444a5');
  if (cracked) line([[13, 37], [31, 27], [49, 37]], '#2a1550', 3);
}

export function artPortal() {
  ellipse(32, 34, 28, 23, '#0e192b');
  artGlow(32, 32, 30, '#a58bff99');
  ctx.save();
  ctx.translate(32, 32);
  for (let j = 0; j < 3; j++) {
    ctx.strokeStyle = ['#b4baff', '#7649da', '#e3cbff'][j];
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.ellipse(0, 0, 24 - j * 6, 22 - j * 6, j * 0.5, j, 5.3 + j);
    ctx.stroke();
  }
  ctx.restore();
  ellipse(32, 32, 9, 8, '#dfcfff');
}

export function artArrow() {
  rr(3, 3, 58, 58, 7, '#292940', '#9679ba');
  path([[8, 23], [32, 23], [32, 12], [56, 32], [32, 52], [32, 41], [8, 41]], artGrad(0, 12, 0, 52, [
    [0, '#e4c6ff'],
    [1, '#9461d0'],
  ]));
}

// ---------- Cores das skins do explorador (desenho em miner.ts) ----------

export interface SkinColors {
  top: string;
  bottom: string;
  rim: string;
  coat: string;
  shade: string;
  pants: string;
  boot: string;
  pack: string;
  packLight: string;
  strap: string;
  trim: string;
  scarf: string;
  hair: [string, string];
  /** Peças próprias do traje (capa, coroa, ombreiras...): id do traje. */
  kit?: string;
}

export interface PickColors {
  metal: string;
  handle: string;
  /** Formato próprio da cabeça da picareta: id da picareta. */
  kit?: string;
}

