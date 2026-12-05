import type { TextureSink } from './art.ts';

export const DIORAMA_LEVEL = 'forest-1';
export const DIORAMA_MINER = 'diorama-miner';
export const DIORAMA_SHEET = 'assets/ui/diorama/explorador.webp';
// As cinco peças repartem a superfície original da célula a partir do ponto de impacto.
const HIT = [32, 30] as const;
export const DIORAMA_SHARDS = [
  { ring: [[0, 23], [0, 0], [21, 0]], cx: 13, cy: 13, spin: -29 },
  { ring: [[21, 0], [64, 0], [64, 17]], cx: 41, cy: 13, spin: 33 },
  { ring: [[64, 17], [64, 64], [55, 64]], cx: 54, cy: 38, spin: 47 },
  { ring: [[55, 64], [16, 64]], cx: 36, cy: 49, spin: -32 },
  { ring: [[16, 64], [0, 64], [0, 23]], cx: 15, cy: 43, spin: -45 },
] as const;

type Ctx = CanvasRenderingContext2D;

function box(c: Ctx, x: number, y: number, w: number, h: number, radius: number, color: string | CanvasGradient) {
  c.beginPath();
  c.roundRect(x, y, w, h, radius);
  c.fillStyle = color;
  c.fill();
}

function dot(c: Ctx, x: number, y: number, w: number, h: number, style: string, rot = 0) {
  c.beginPath();
  c.ellipse(x, y, w, h, rot, 0, Math.PI * 2);
  c.fillStyle = style;
  c.fill();
}

function path(c: Ctx, fill: string | CanvasGradient, fn: () => void) {
  c.beginPath();
  fn();
  c.closePath();
  c.fillStyle = fill;
  c.fill();
}

function line(c: Ctx, color: string, width: number, fn: () => void) {
  c.beginPath();
  fn();
  c.strokeStyle = color;
  c.lineWidth = width;
  c.lineCap = 'round';
  c.lineJoin = 'round';
  c.stroke();
}

function gradient(c: Ctx, stops: [string, string, string], endX = 37, endY = 63) {
  const g = c.createLinearGradient(6, 3, endX, endY);
  stops.forEach((col, i) => g.addColorStop(i / 2, col));
  return g;
}

/** Tiny repeatable grains, not a random texture generated on every turn. */
function grain(c: Ctx, seed: number, color: string, n: number, margin: number, bottom = 59) {
  let state = seed + 17;
  const sample = () => {
    state = (state * 48271) % 2147483647;
    return state / 2147483647;
  };
  for (let i = 0; i < n; i++) {
    const x = margin + sample() * (64 - margin * 2);
    const y = margin + sample() * (bottom - margin);
    dot(c, x, y, .35 + sample() * .62, .27 + sample() * .39, color, sample() * 2);
  }
}

function leaf(c: Ctx, x: number, y: number, length: number, angle: number, light = '#92a468') {
  c.save();
  c.translate(x, y);
  c.rotate(angle);
  path(c, '#354135', () => { c.moveTo(0, 2); c.quadraticCurveTo(length * .48, -length * .62, length, 0); c.quadraticCurveTo(length * .49, length * .47, 0, 2); });
  path(c, light, () => { c.moveTo(1, .5); c.quadraticCurveTo(length * .54, -length * .45, length - 1, 0); c.quadraticCurveTo(length * .48, length * .16, 1, .5); });
  c.restore();
}

function pebble(c: Ctx, x: number, y: number, w: number, h: number, light = '#8c9881') {
  c.save();
  c.translate(x, y);
  c.scale(w / 45, h / 32);
  const profile = (offset: number) => {
    c.moveTo(2, 12 + offset); c.bezierCurveTo(1, 6 + offset, 12, 1 + offset, 21, 2 + offset);
    c.bezierCurveTo(36, -2 + offset, 42, 6 + offset, 44, 13 + offset);
    c.quadraticCurveTo(49, 25 + offset, 32, 27 + offset);
    c.bezierCurveTo(18, 31 + offset, 0, 28 + offset, 2, 12 + offset);
  };
  dot(c, 22, 27, 23, 8, '#111a20a0');
  path(c, '#28363a', () => profile(4));
  path(c, gradient(c, [light, '#59665e', '#303f42'], 35, 32), () => profile(0));
  line(c, '#b9b99a74', 1.4, () => { c.moveTo(5, 11); c.bezierCurveTo(8, 6, 16, 5, 21, 5); });
  line(c, '#2536319c', 1.0, () => { c.moveTo(31, 18); c.lineTo(36, 20); c.lineTo(38, 24); });
  c.restore();
}

function floor(c: Ctx, i: number) {
  box(c, 0, 0, 64, 64, 0, '#182629');
  box(c, 1, 1, 62, 62, 6, gradient(c, ['#344747', '#2a3b3e', '#243438']));
  line(c, '#6e858038', 1, () => { c.moveTo(6, 3); c.lineTo(56, 3); });
  line(c, '#15282a88', 1, () => { c.moveTo(6, 61); c.lineTo(58, 61); });
  grain(c, i + 11, '#8aa79929', 21, 7);
  if (i === 1) {
    dot(c, 11, 49, 3, 1.8, '#67766a66', -.2);
    dot(c, 15, 52, 1.9, 1.2, '#74877844');
    leaf(c, 51, 13, 6, 1.6, '#81927472');
  }
}

function dirt(c: Ctx, i: number) {
  box(c, 3, 7, 58, 55, 11, '#12252677');
  box(c, 3, 4, 58, 55, 12, '#4a2b24');
  box(c, 4, 3, 56, 48, 11, gradient(c, [['#e5ad72', '#d7a36d', '#e0a66f'][i], '#bc895b', '#92573c']));
  line(c, '#f5cd947b', 2, () => { c.moveTo(9, 15); c.quadraticCurveTo(10, 8, 18, 8); c.lineTo(44, 8); });
  line(c, '#d2955e8b', 1.6, () => { c.moveTo(8, 41); c.quadraticCurveTo(10, 49, 20, 51); c.lineTo(47, 50); });
  grain(c, i + 1, '#79503650', 35, 9, 48);
  dot(c, 17, 24 + i * 2, 3.6, 1.7, '#94633e', -.28);
  dot(c, 17, 23 + i * 2, 2.8, 1, '#d9a571', -.28);
  if (i < 2) {
    dot(c, 52, 17, 3, 1.8, '#a66f46', .16);
    line(c, '#8b5d44a8', 1.5, () => { c.moveTo(34, 18); c.lineTo(31, 24); c.lineTo(34, 30); c.lineTo(28, 34); });
  }
}

function wall(c: Ctx, i: number) {
  box(c, 1, 5, 62, 58, 12, '#192624');
  pebble(c, 3, 2, 58, 44, ['#909583', '#a0a491', '#859780'][i]);
  pebble(c, 5, 34, 28, 26, '#778878');
  pebble(c, 32, 35, 27, 24, '#85917f');
  if (i !== 2) {
    dot(c, 13 + 17 * i, 12, 8, 4, '#5d744c', -.28);
    dot(c, 16 + 17 * i, 10, 7, 2.8, '#7b9360', -.2);
    leaf(c, 16 + 17 * i, 11, 10, -.63);
    leaf(c, 13 + 17 * i, 13, 8, .65, '#779654');
  }
  if (i === 2) {
    line(c, '#51493b', 5.2, () => { c.moveTo(-4, 61); c.quadraticCurveTo(9, 44, 23, 48); c.quadraticCurveTo(43, 52, 58, 37); });
    line(c, '#998568', 1.4, () => { c.moveTo(-2, 59); c.quadraticCurveTo(9, 43, 23, 47); c.quadraticCurveTo(43, 51, 58, 36); });
    leaf(c, 28, 48, 9, -.72);
  }
}

function doorPanel(c: Ctx) {
  for (let i = 0; i < 4; i++) box(c, 16 + i * 8, 21 + (i === 0 || i === 3 ? 5 : 0), 7, 36 - (i === 0 || i === 3 ? 5 : 0), 2, i % 2 ? '#69503e' : '#795540');
  box(c, 13, 38, 37, 5, 2, '#a67b4e');
  box(c, 26, 33, 13, 18, 4, '#d1a166');
  dot(c, 32.5, 42, 2.1, 3.4, '#3e2a23');
}

function arch(c: Ctx, open: boolean) {
  if (open) {
    const beam = c.createRadialGradient(32, 45, 2, 32, 40, 29);
    beam.addColorStop(0, '#9ae0b080');
    beam.addColorStop(1, '#9ae0b000');
    box(c, 0, 4, 64, 60, 8, beam);
  }
  path(c, '#132825', () => { c.moveTo(7, 60); c.lineTo(7, 28); c.bezierCurveTo(7, 5, 56, 5, 56, 28); c.lineTo(56, 60); });
  if (open) {
    const light = c.createLinearGradient(0, 22, 0, 61);
    light.addColorStop(0, '#172d30');
    light.addColorStop(1, '#6dac88');
    path(c, light, () => { c.moveTo(16, 60); c.lineTo(16, 28); c.quadraticCurveTo(32, 10, 47, 28); c.lineTo(47, 60); });
    for (let i = 0; i < 4; i++) box(c, 19 - i, 44 + i * 4, 26 + i * 2, 2, 1, '#a4d9a768');
  } else {
    doorPanel(c);
  }
  for (const x of [6, 46]) for (const y of [20, 33, 46]) pebble(c, x, y, 12, 13, '#8f9b84');
  pebble(c, 12, 10, 18, 12, '#818f7b'); pebble(c, 25, 4, 16, 16, '#a3a78e'); pebble(c, 39, 10, 13, 12, '#8c9c87');
  leaf(c, 49, 17, 9, -.92); leaf(c, 49, 17, 8, .22, '#78955e');
  dot(c, 32, 10, 2.8, 3.2, open ? '#d9ffb4' : '#f4c37f');
  line(c, open ? '#c3edb191' : '#876d508a', 1.5, () => { c.moveTo(11, 60); c.lineTo(52, 60); });
}

export function buildDiorama(sink: TextureSink) {
  const add = (key: string, draw: (c: Ctx) => void) => {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 128;
    const c = canvas.getContext('2d')!;
    c.scale(2, 2);
    draw(c);
    sink.add('diorama:' + key, canvas);
  };
  for (let i = 0; i < 3; i++) {
    add('floor' + i, c => floor(c, i));
    add('dirt' + i, c => dirt(c, i));
    add('wall' + i, c => wall(c, i));
    for (const [j, shard] of DIORAMA_SHARDS.entries()) {
      add(`dirt${i}-shard${j}`, c => {
        c.save();
        c.beginPath();
        c.moveTo(...HIT);
        for (const [x, y] of shard.ring) c.lineTo(x, y);
        c.closePath();
        c.clip();
        dirt(c, i);
        // Uma face escura aparece na linha que acabou de separar do bloco.
        line(c, '#6d412e', 2.7, () => {
          c.moveTo(shard.ring[0][0], shard.ring[0][1]);
          c.lineTo(...HIT);
          const last = shard.ring[shard.ring.length - 1];
          c.lineTo(last[0], last[1]);
        });
        c.restore();
      });
    }
  }
  add('doorPanel', doorPanel);
  add('exit', c => arch(c, false));
  add('exitOpen', c => arch(c, true));
  add('crack', c => line(c, '#573527', 2, () => {
    c.moveTo(8, 25); c.lineTo(22, 27); c.lineTo(...HIT); c.lineTo(33, 20); c.lineTo(23, 8);
    c.moveTo(...HIT); c.lineTo(43, 29); c.lineTo(55, 21);
    c.moveTo(...HIT); c.lineTo(26, 42); c.lineTo(19, 48);
    c.moveTo(...HIT); c.lineTo(46, 45); c.lineTo(50, 49);
  }));
  add('lamp', c => {
    const g = c.createRadialGradient(32, 32, 0, 32, 32, 32);
    g.addColorStop(0, '#ffc877c4'); g.addColorStop(.5, '#eab65454'); g.addColorStop(1, '#eab65400');
    box(c, 0, 0, 64, 64, 0, g);
  });
  add('sprig', c => {
    line(c,'#67784e',3,() => { c.moveTo(29, 60); c.quadraticCurveTo(27, 37, 47, 15); });
    leaf(c, 33, 34, 21, -2.44, '#8ba569');
    leaf(c, 36, 29, 19, .08, '#93ad70');
    leaf(c, 40, 23, 22, -.8, '#a1b780');
  });
}
