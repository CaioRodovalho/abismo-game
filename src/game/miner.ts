import { DIG_FRAMES, WALK_FRAMES, digSwing } from './minerMotion.ts';
import { prefersReducedMotion } from './visualMotion.ts';
import type { PickColors, SkinColors } from './legacyArt.ts';

/**
 * Explorador do Abismo (v7): desenho paramétrico em traço cartoon com sombreado em duas cores.
 * Desenha num espaço de 64×64 unidades com os pés em (32, 59). O mesmo desenho gera os quadros
 * da caverna (Phaser) e o boneco animado ao vivo dos menus.
 */

export type View = 'front' | 'side' | 'back';
export type Mood = 'calm' | 'happy' | 'effort' | 'hurt' | 'cheer';

export interface Pose {
  view: View;
  /** Fase do ciclo de caminhada (0..1). */
  walk?: number;
  /** Amplitude da passada (0 = parado). */
  stride?: number;
  /** Golpe de picareta: -1 = levantada para trás, 0 = repouso, 1 = golpe. */
  swing?: number;
  /** Respiração (0..1). */
  breath?: number;
  /** Pálpebras (0 = abertas, 1 = fechadas). */
  blink?: number;
  mood?: Mood;
  /** Inclinação do tronco para a frente (empurrando). */
  lean?: number;
  /** Desenha a sombra no chão (menus). */
  shadow?: boolean;
}

const OUT = '#1d1322';
const LW = 1.6;
const SKIN = '#ffd9b5';
const BLUSH = '#ff8f8a';
const EYE = '#24182c';
const IRIS = '#3d6e9e';
const BEDROLL = '#d8c39a';

let c!: CanvasRenderingContext2D;

/** Mistura simples de cor hex com branco (t>0) ou preto (t<0). */
export function tone(hex: string, t: number) {
  const n = parseInt(hex.slice(1, 7), 16);
  const ch = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((v) => Math.round(t >= 0 ? v + (255 - v) * t : v * (1 + t)));
  return `#${ch.map((v) => v.toString(16).padStart(2, '0')).join('')}`;
}

const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

function outline(lw = LW) {
  c.lineWidth = lw;
  c.strokeStyle = OUT;
  c.lineJoin = 'round';
  c.lineCap = 'round';
  c.stroke();
}

/**
 * Preenche a forma com sombreado de desenho animado: a cor base deslocada para cima/esquerda
 * deixa uma meia-lua de sombra embaixo/direita. Depois contorna.
 */
function cel(build: () => void, base: string, opts: { shade?: number; dx?: number; dy?: number; lw?: number; hi?: [number, number, number, number] } = {}) {
  const { shade = -0.24, dx = -1.7, dy = -1.9, lw = LW, hi } = opts;
  c.beginPath();
  build();
  c.fillStyle = tone(base, shade);
  c.fill();
  c.save();
  c.clip();
  c.translate(dx, dy);
  c.beginPath();
  build();
  c.fillStyle = base;
  c.fill();
  c.translate(-dx, -dy);
  if (hi) {
    c.beginPath();
    c.ellipse(hi[0], hi[1], hi[2], hi[3], -0.4, 0, Math.PI * 2);
    c.fillStyle = 'rgba(255,255,255,.32)';
    c.fill();
  }
  c.restore();
  if (lw) {
    c.beginPath();
    build();
    outline(lw);
  }
}

/** Traço grosso com ponta redonda e contorno (pernas, braços, cabo). */
function limb(x1: number, y1: number, x2: number, y2: number, r: number, fill: string, lw = LW) {
  c.lineCap = 'round';
  c.beginPath();
  c.moveTo(x1, y1);
  c.lineTo(x2, y2);
  if (lw) {
    c.strokeStyle = OUT;
    c.lineWidth = r * 2 + lw * 2;
    c.stroke();
  }
  c.strokeStyle = fill;
  c.lineWidth = r * 2;
  c.stroke();
}

function dot(x: number, y: number, rx: number, ry: number, fill: string) {
  c.beginPath();
  c.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2);
  c.fillStyle = fill;
  c.fill();
}

function glow(x: number, y: number, r: number, color: string) {
  const g = c.createRadialGradient(x, y, 0, x, y, r);
  g.addColorStop(0, color);
  g.addColorStop(1, 'rgba(255,220,140,0)');
  c.fillStyle = g;
  c.fillRect(x - r, y - r, r * 2, r * 2);
}

// ---------- Picareta ----------

/**
 * Picareta com a pegada em (0,0) e o cabo apontando para cima (−y); `rot` gira tudo.
 * A cabeça é uma meia-lua de metal com duas pontas e um rebite da cor da picareta.
 */
export function drawPick(ctx: CanvasRenderingContext2D, pick: PickColors, x: number, y: number, rot: number, s = 1) {
  c = ctx;
  c.save();
  c.translate(x, y);
  c.rotate(rot);
  c.scale(s, s);
  // Cabo de madeira com faixas de couro perto da mão.
  limb(0, 4.5, 0, -16, 1.75, pick.handle, 1.3);
  c.lineCap = 'butt';
  c.strokeStyle = tone(pick.handle, 0.28);
  c.lineWidth = 0.9;
  c.beginPath();
  c.moveTo(-0.7, 3);
  c.lineTo(-0.7, -14);
  c.stroke();
  for (const by of [1.6, -1.4]) {
    c.beginPath();
    c.roundRect(-2.1, by, 4.2, 1.6, 0.6);
    c.fillStyle = pick.kit === 'magma' ? '#ff8a3c' : pick.kit === 'guardian' ? '#ffd76a' : pick.kit === 'master' ? '#7fffd8' : '#4a2f22';
    c.fill();
  }
  // Cabeça: própria do modelo, ou a meia-lua comum.
  if (pickHead(pick)) {
    c.restore();
    return;
  }
  const head = () => {
    c.moveTo(-11.5, -12.2);
    c.quadraticCurveTo(-1, -22.8, 11.8, -13.6);
    c.quadraticCurveTo(12.6, -12.4, 11.4, -12);
    c.quadraticCurveTo(0, -17.6, -10.6, -10.6);
    c.quadraticCurveTo(-12, -10.8, -11.5, -12.2);
  };
  cel(head, pick.metal, { shade: -0.38, dx: 0, dy: -1.3, lw: 1.3 });
  c.strokeStyle = 'rgba(255,255,255,.85)';
  c.lineWidth = 0.9;
  c.lineCap = 'round';
  c.beginPath();
  c.moveTo(-8.2, -13.8);
  c.quadraticCurveTo(-0.6, -20.2, 7.6, -15.8);
  c.stroke();
  // Encaixe e rebite.
  cel(() => c.roundRect(-2.9, -19.4, 5.8, 5.6, 1.6), '#8b8f9c', { shade: -0.35, lw: 1.2 });
  dot(0, -16.6, 1.25, 1.25, tone(pick.metal, 0.15));
  dot(-0.4, -17, 0.45, 0.45, '#fff');
  c.restore();
}

// ---------- Explorador ----------

interface Arm {
  /** Ângulo do braço: 0 = para baixo, π/2 = para a frente, π = para cima. */
  a: number;
  /** Rotação da picareta. */
  p: number;
}

/** Braço da picareta para cada vista: repouso, levantada e golpe. */
const PICK_ARM: Record<View, { rest: Arm; up: Arm; hit: Arm }> = {
  side: { rest: { a: 0.32, p: 0.55 }, up: { a: 3.45, p: -1.05 }, hit: { a: 1.35, p: 2.35 } },
  front: { rest: { a: 0.42, p: 0.42 }, up: { a: 2.75, p: -0.45 }, hit: { a: 0.95, p: 2.7 } },
  back: { rest: { a: 0.42, p: 0.3 }, up: { a: 2.8, p: -0.3 }, hit: { a: 1.6, p: 0.1 } },
};

function pickArm(view: View, swing: number): Arm {
  const { rest, up, hit } = PICK_ARM[view];
  const to = swing < 0 ? up : hit;
  const t = Math.min(1, Math.abs(swing));
  return { a: lerp(rest.a, to.a, t), p: lerp(rest.p, to.p, t) };
}

export function drawMiner(ctx: CanvasRenderingContext2D, v: SkinColors, pick: PickColors, pose: Pose) {
  c = ctx;
  const view = pose.view;
  const stride = pose.stride ?? 0;
  const swing = pose.swing ?? 0;
  const breath = pose.breath ?? 0;
  const blink = pose.blink ?? 0;
  const mood = pose.mood ?? 'calm';
  const lean = pose.lean ?? 0;
  const ph = (pose.walk ?? 0) * Math.PI * 2;
  const side = view === 'side';
  const back = view === 'back';
  const glove = tone(v.pack, 0.12);

  c.save();
  c.translate(32, 59);
  // Um pouco menor que o quadro: sobra espaço para coroas, chifres e auréolas no alto.
  c.scale(0.9, 0.9);
  if (pose.shadow) dot(0, 0.5, 13, 3.2, 'rgba(0,0,0,.32)');

  // Corpo sobe e desce na passada; respiração ergue ombros e cabeça.
  const bob = -Math.abs(Math.sin(ph)) * 1.08 * stride;
  const sway = Math.sin(ph) * stride;
  const hipY = -12.5 + bob;
  const sh = -25.5 + bob - breath * 0.7;
  const hem = -10.2 + bob;
  const hx = side ? 1.6 + lean * 1.2 + sway * .45 : sway * .34;
  const hy = -38 + bob - breath * 0.45 + lean * 0.8;
  const kit: KitCtx | null = v.kit && v.kit !== 'classic' ? { kit: v.kit, view, sh, hem, hx, hy, ph, stride, lean, v } : null;
  if (kit) kitBehind(kit);
  c = ctx;

  // ----- Atrás do corpo -----
  if (side) {
    // Ponta do cachecol esvoaçando para trás.
    const fl = Math.sin(ph * 2 - .65) * 1.6 * stride + swing * .64;
    cel(() => {
      c.moveTo(-3, sh - 1.5);
      c.quadraticCurveTo(-9, sh - 2 + fl, -14.5, sh + 0.6 + fl * 1.6);
      c.lineTo(-13.4, sh + 4 + fl);
      c.quadraticCurveTo(-8.5, sh + 2.6, -3, sh + 2.2);
      c.closePath();
    }, tone(v.scarf, -0.08), { lw: 1.3 });
    // Mochila com saco de dormir enrolado.
    cel(() => c.roundRect(-15.5 + lean, sh + 1.2, 10, 14, [3.5, 2, 2, 4]), v.packLight, { hi: [-12.5, sh + 4, 2, 1.2] });
    limb(-15 + lean, sh + 9, -6 + lean, sh + 9, 0.9, v.strap, 0);
    cel(() => c.ellipse(-11 + lean, sh - 0.6, 4.6, 3.6, 0, 0, Math.PI * 2), BEDROLL, { lw: 1.3 });
    c.strokeStyle = tone(BEDROLL, -0.35);
    c.lineWidth = 0.8;
    c.beginPath();
    c.arc(-11 + lean, sh - 0.6, 1.8, 0.3, Math.PI * 1.7);
    c.stroke();
  } else if (!back) {
    // Laterais da mochila aparecendo atrás dos ombros.
    cel(() => c.roundRect(-14.6, sh + 1.5, 29.2, 12, 4.5), v.pack, { lw: 1.4 });
  }

  // Braço livre (de trás no perfil).
  const freeArm = (sx: number, sy: number, k: -1 | 1, dark: boolean) => {
    let hxA: number;
    let hyA: number;
    if (mood === 'cheer') {
      hxA = sx + k * 4.5;
      hyA = sy - 9;
    } else if (mood === 'hurt') {
      hxA = sx + k * 6;
      hyA = sy + 3;
    } else if (side) {
      const a = -Math.sin(ph) * 0.75 * stride + 0.12 + lean * 0.6;
      hxA = sx + Math.sin(a) * 8;
      hyA = sy + Math.cos(a) * 8;
    } else {
      hxA = sx + k * (2.4 + breath * 0.3);
      hyA = sy + 7.8 - Math.max(0, Math.sin(ph + (k > 0 ? 0 : Math.PI))) * 1.2 * stride;
    }
    const sleeve = dark ? tone(v.coat, -0.22) : v.coat;
    limb(sx, sy, hxA, hyA, 3, sleeve);
    cel(() => c.arc(hxA, hyA, 3.2, 0, Math.PI * 2), dark ? tone(glove, -0.2) : glove, { lw: 1.3, dx: -0.8, dy: -0.9 });
  };
  if (side) freeArm(-1.5 + lean, sh + 2.6, -1, true);

  // ----- Pernas e botas -----
  const boot = (x: number, y: number, dark: boolean) => {
    const col = dark ? tone(v.boot, -0.2) : v.boot;
    if (side) cel(() => c.roundRect(x - 3.6, y - 3.4, 9.2, 6, [3, 3.6, 1.8, 1.8]), col, { hi: [x + 2, y - 1.8, 1.6, 0.8] });
    else cel(() => c.roundRect(x - 4.4, y - 3.4, 8.8, 6.2, [3.4, 3.4, 2, 2]), col, { hi: [x - 1.4, y - 1.6, 1.6, 0.8] });
    c.beginPath();
    c.moveTo(x - (side ? 3 : 3.8), y + 1.9);
    c.lineTo(x + (side ? 5 : 3.8), y + 1.9);
    c.strokeStyle = tone(col, -0.45);
    c.lineWidth = 1.1;
    c.stroke();
  };
  if (side) {
    for (const k of [-1, 1] as const) {
      const p = ph + (k > 0 ? 0 : Math.PI);
      const fx = Math.sin(p) * 4.4 * stride + k * 0.6 + lean * 0.8;
      const lift = Math.max(0, Math.cos(p)) ** 1.25 * 2.7 * stride;
      const dark = k < 0;
      limb(k * 0.8, hipY, fx, -4.6 - lift, 2.8, dark ? tone(v.pants, -0.25) : v.pants);
      boot(fx, -2.8 - lift, dark);
    }
  } else {
    for (const k of [-1, 1] as const) {
      const lift = Math.max(0, Math.sin(ph + (k > 0 ? 0 : Math.PI))) * 2.4 * stride;
      const fx = k * 4.6;
      limb(fx * 0.85, hipY, fx, -4.6 - lift, 2.8, v.pants);
      boot(fx, -2.8 - lift, false);
    }
  }

  // ----- Tronco (casaco) -----
  c.save();
  c.translate(0, hipY);
  c.rotate(lean * 0.16);
  c.translate(0, -hipY);
  const jacket = side
    ? () => c.roundRect(-8.4, sh, 16.8, hem - sh + 0.8, [7, 7.5, 3.6, 3.6])
    : () => {
        c.moveTo(-8.6, sh);
        c.quadraticCurveTo(-12.6, sh + 0.6, -12.2, sh + 7);
        c.lineTo(-12.4, hem - 2.4);
        c.quadraticCurveTo(-12.4, hem + 0.8, -9, hem + 0.8);
        c.lineTo(9, hem + 0.8);
        c.quadraticCurveTo(12.4, hem + 0.8, 12.4, hem - 2.4);
        c.lineTo(12.2, sh + 7);
        c.quadraticCurveTo(12.6, sh + 0.6, 8.6, sh);
        c.closePath();
      };
  cel(jacket, v.coat, { shade: -0.2, hi: side ? [-3, sh + 4, 2.6, 1.6] : [-6.5, sh + 4, 3, 1.8] });
  c.save();
  c.beginPath();
  jacket();
  c.clip();
  const belt = hem - 4.2;
  if (back) {
    // Costas: mochila grande com aba, fivela e saco de dormir por cima.
    cel(() => c.roundRect(-10.2, sh + 0.6, 20.4, 15.5, 4), v.packLight, { lw: 1.3 });
  } else {
    // Gola aberta, zíper, bolsos, alças da mochila e cinto.
    c.fillStyle = tone(v.coat, -0.3);
    c.beginPath();
    if (side) {
      c.moveTo(3, sh);
      c.lineTo(7.5, sh + 4.5);
      c.lineTo(8.6, sh);
    } else {
      c.moveTo(-3.6, sh);
      c.lineTo(0, sh + 5.2);
      c.lineTo(3.6, sh);
    }
    c.fill();
    c.strokeStyle = tone(v.coat, -0.42);
    c.lineWidth = 0.9;
    c.beginPath();
    c.moveTo(side ? 6.6 : 0, sh + 5);
    c.lineTo(side ? 6.6 : 0, hem);
    c.stroke();
    if (side) limb(-1.8, sh, -0.6, belt, 1.35, v.strap, 0);
    else for (const k of [-1, 1]) limb(k * 6.4, sh, k * 5.6, belt, 1.35, v.strap, 0);
    c.fillStyle = v.strap;
    c.fillRect(-14, belt, 28, 3.2);
    for (const px of side ? [2.4] : [-7.6, 4.2]) {
      c.beginPath();
      c.roundRect(px, belt - 5.6, 3.6, 2.4, 0.8);
      c.fillStyle = tone(v.coat, -0.32);
      c.fill();
    }
  }
  c.restore();
  c.beginPath();
  jacket();
  outline();
  if (back) {
    cel(() => c.roundRect(-10.2, sh + 0.6, 20.4, 6.4, [4, 4, 1.6, 1.6]), tone(v.pack, -0.05), { lw: 1.3 });
    cel(() => c.roundRect(-2.4, sh + 5, 4.8, 4, 1.2), v.trim, { lw: 1.1, dx: -0.6, dy: -0.8 });
    cel(() => {
      c.moveTo(-9.5, sh - 3.6);
      c.lineTo(9.5, sh - 3.6);
      c.arc(9.5, sh - 0.4, 3.2, -Math.PI / 2, Math.PI / 2);
      c.lineTo(-9.5, sh + 2.8);
      c.arc(-9.5, sh - 0.4, 3.2, Math.PI / 2, Math.PI * 1.5);
    }, BEDROLL, { lw: 1.3 });
    for (const k of [-5, 5]) limb(k, sh - 3.4, k, sh + 2.6, 0.9, v.strap, 0);
  } else {
    // Fivela do cinto.
    cel(() => c.roundRect(side ? 3 : -2.6, belt - 0.6, 5.2, 4.4, 1.2), v.trim, { lw: 1.1, dx: -0.6, dy: -0.8 });
  }
  if (!kit && !back) {
    // Linha de costura curta e um rebite, mantendo o colete claro e as tiras originais.
    c.beginPath();
    const seam = side ? -4.9 : -9.2;
    c.moveTo(seam, sh + 7.1);
    c.quadraticCurveTo(seam - .44, sh + 10, seam + .16, hem - 3.8);
    c.strokeStyle = tone(v.coat, -.28) + 'aa';
    c.lineWidth = .67;
    c.stroke();
    dot(side ? 4.8 : 5, belt + .42, .55, .55, tone(v.trim, .31));
  }
  if (kit) kitChest(kit);
  c.restore();

  // ----- Cachecol -----
  const nx = side ? 1 : 0;
  cel(() => c.ellipse(nx, sh - 0.4, side ? 8 : 9.6, 3.3, 0, 0, Math.PI * 2), v.scarf, { lw: 1.4, shade: -0.3 });
  if (!side && !back) {
    const fl = Math.sin(ph * 2 - .46) * stride + swing * .55;
    cel(() => {
      c.moveTo(3, sh + 1.4);
      c.quadraticCurveTo(7.6 + fl, sh + 4.5, 6.6 + fl, sh + 9.2);
      c.lineTo(3.4 + fl * 0.5, sh + 8.2);
      c.quadraticCurveTo(4.2, sh + 4.8, 0.8, sh + 2.4);
      c.closePath();
    }, tone(v.scarf, -0.06), { lw: 1.3 });
  }

  if (kit) kitCollar(kit);

  // Braço livre na frente/costas.
  if (!side) {
    freeArm(-10.4, sh + 2.4, -1, false);
    if (back) freeArmBackPick();
  }

  // ----- Cabeça -----
  const ear = (x: number, r = 2.7) => {
    cel(() => c.arc(x, hy + 1.6, r, 0, Math.PI * 2), SKIN, { lw: 1.3, dx: -0.7, dy: -0.7 });
    c.beginPath();
    c.arc(x + 0.2, hy + 1.6, r * 0.45, Math.PI * 0.6, Math.PI * 1.6);
    c.strokeStyle = tone(SKIN, -0.3);
    c.lineWidth = 0.8;
    c.stroke();
  };
  if (!side) {
    ear(hx - 13.3);
    ear(hx + 13.3);
  }
  const headShape = () => c.ellipse(hx, hy, 13.6, 12.7, 0, 0, Math.PI * 2);
  if (back) cel(headShape, v.hair[0], { shade: -0.3 });
  else cel(headShape, SKIN, { shade: -0.14, dx: -1.6, dy: -1.2 });

  if (back) {
    // Nuca: mechas e um pouco de pescoço.
    c.save();
    c.beginPath();
    headShape();
    c.clip();
    c.strokeStyle = tone(v.hair[0], -0.32);
    c.lineWidth = 0.9;
    for (const k of [-4, 3]) {
      c.beginPath();
      c.moveTo(hx + k * 1.4, hy - 2);
      c.quadraticCurveTo(hx + k * 1.8, hy + 4, hx + k * 1.3, hy + 9);
      c.stroke();
    }
    c.beginPath();
    c.ellipse(hx - 4.5, hy - 1.5, 5, 2.2, -0.5, 0, Math.PI * 2);
    c.fillStyle = 'rgba(255,255,255,.18)';
    c.fill();
    // Pontas do cabelo na nuca.
    c.fillStyle = tone(v.hair[0], -0.18);
    c.beginPath();
    c.moveTo(hx - 9, hy + 13);
    for (let k = 0; k <= 6; k++) c.lineTo(hx - 9 + k * 3, hy + (k % 2 ? 8.5 : 12.5));
    c.lineTo(hx + 9, hy + 13);
    c.fill();
    c.restore();
  } else {
    // Cabelo: mechas sob o capacete e franja.
    c.save();
    c.beginPath();
    headShape();
    c.clip();
    c.fillStyle = v.hair[0];
    c.beginPath();
    if (side) {
      c.moveTo(hx - 14, hy - 8);
      c.lineTo(hx + 10, hy - 8);
      c.quadraticCurveTo(hx + 8.5, hy - 3.5, hx + 6.2, hy - 4.2);
      c.quadraticCurveTo(hx + 4.4, hy - 2, hx + 1.4, hy - 3.6);
      c.quadraticCurveTo(hx - 1, hy + 1, hx - 4.6, hy + 2);
      c.quadraticCurveTo(hx - 6.6, hy + 7.5, hx - 10, hy + 8.4);
      c.lineTo(hx - 15, hy + 9);
    } else {
      c.moveTo(hx - 15, hy - 8);
      c.lineTo(hx + 15, hy - 8);
      c.lineTo(hx + 14, hy + 3);
      c.quadraticCurveTo(hx + 11.5, hy - 1, hx + 10.6, hy - 3.6);
      c.quadraticCurveTo(hx + 8, hy - 1.6, hx + 5.6, hy - 3.8);
      c.quadraticCurveTo(hx + 2.6, hy - 1.4, hx - 0.4, hy - 3.6);
      c.quadraticCurveTo(hx - 3.6, hy - 1.2, hx - 6, hy - 3.4);
      c.quadraticCurveTo(hx - 9, hy - 1.4, hx - 10.8, hy - 3.4);
      c.quadraticCurveTo(hx - 11.8, hy - 0.6, hx - 14, hy + 3);
    }
    c.closePath();
    c.fill();
    c.strokeStyle = OUT;
    c.lineWidth = 1.1;
    c.stroke();
    c.restore();
    c.beginPath();
    headShape();
    outline();
    if (side) ear(hx - 2.2, 2.3);
    drawFace(hx, hy, side, blink, mood);
  }

  // ----- Capacete -----
  const dome = () => {
    c.ellipse(hx, hy - 5.2, 14.8, 12.6, 0, Math.PI, Math.PI * 2);
    c.closePath();
  };
  cel(dome, v.top, { shade: -0.26, hi: [hx - 6, hy - 13.4, 3.8, 1.8] });
  c.save();
  c.beginPath();
  dome();
  c.clip();
  c.fillStyle = tone(v.top, -0.14);
  c.fillRect(hx + (side ? 3.6 : -2), hy - 19, 4, 14);
  c.restore();
  const brim = side ? () => c.roundRect(hx - 14.6, hy - 7.2, 33.4, 3.9, 1.9) : () => c.roundRect(hx - 16.2, hy - 7.2, 32.4, 4.2, 2.1);
  cel(brim, v.bottom, { shade: -0.3, dx: 0, dy: -1.1, lw: 1.4 });
  c.strokeStyle = v.rim;
  c.lineWidth = 0.9;
  c.beginPath();
  c.moveTo(hx - (side ? 12.6 : 14.4), hy - 6.4);
  c.lineTo(hx + (side ? 16.6 : 14.4), hy - 6.4);
  c.stroke();

  // Lanterna.
  if (back) {
    cel(() => c.roundRect(hx - 3.6, hy - 12.6, 7.2, 4.4, 1.4), v.trim, { lw: 1.1, dx: -0.6, dy: -0.7 });
  } else {
    const lx = side ? hx + 10.4 : hx;
    const ly = hy - 12.2;
    cel(() => c.roundRect(lx - (side ? 2.6 : 4), ly - 4, side ? 5.4 : 8, 7.8, 2), '#4b3a30', { lw: 1.2, dx: -0.6, dy: -0.6 });
    const lens = side ? () => c.ellipse(lx + 1.3, ly, 2.2, 3, 0, 0, Math.PI * 2) : () => c.arc(lx, ly, 3.1, 0, Math.PI * 2);
    c.beginPath();
    lens();
    const g = c.createRadialGradient(lx - 0.8, ly - 0.9, 0, lx, ly, 3.4);
    g.addColorStop(0, '#fffdf0');
    g.addColorStop(0.45, '#ffe27a');
    g.addColorStop(1, '#f0951f');
    c.fillStyle = g;
    c.fill();
    outline(1.1);
    dot(lx - 0.9 + (side ? 1.3 : 0), ly - 1.2, 0.9, 0.7, '#fff');
    glow(lx + (side ? 3 : 0), ly, side ? 11 : 9.5, 'rgba(255,232,160,.39)');
    // Dois brilhos finos dão material à borda da mesma lanterna, sem mudar as cores do traje.
    dot(lx - (side ? 2.0 : 2.7), ly + 1.8, .43, .6, '#fff0b99e');
    dot(lx + (side ? 1.4 : 2.6), ly - 2.4, .47, .44, '#fcdb8d9e');
  }

  if (kit) kitHelmet(kit);
  c = ctx;

  // ----- Braço da picareta (por cima de tudo) -----
  if (!back) {
    const arm = mood === 'cheer' ? { a: 2.85, p: 0.15 } : mood === 'hurt' ? { a: 1.2, p: 1.6 } : pickArm(view, swing);
    if (!swing && stride && mood === 'calm') {
      arm.a += (side ? .48 : .27) * sway;
      arm.p += .16 * sway;
    }
    const sx = side ? 0.6 + lean : 10.4;
    const sy = sh + 2.5;
    const out = side ? 1 : 0.78;
    const hxA = sx + Math.sin(arm.a) * 8 * out;
    const hyA = sy + Math.cos(arm.a) * 8;
    limb(sx, sy, hxA, hyA, 3, v.coat);
    drawPick(c, pick, hxA, hyA, arm.p, 0.82);
    c = ctx;
    cel(() => c.arc(hxA, hyA, 3.3, 0, Math.PI * 2), glove, { lw: 1.3, dx: -0.8, dy: -0.9 });
  }
  if (kit) kitFront(kit);
  c = ctx;
  c.restore();

  /** De costas, a picareta fica na mão direita, na lateral. */
  function freeArmBackPick() {
    const arm = pickArm('back', swing);
    if (!swing) { arm.a -= .29 * sway; arm.p += .13 * sway; }
    const sx = 10.4;
    const sy = sh + 2.4;
    const hxA = sx + Math.sin(arm.a) * 8 * 0.78;
    const hyA = sy + Math.cos(arm.a) * 8;
    drawPick(c, pick, hxA, hyA, arm.p, 0.82);
    c = ctx;
    limb(sx, sy, hxA, hyA, 3, v.coat);
    cel(() => c.arc(hxA, hyA, 3.3, 0, Math.PI * 2), glove, { lw: 1.3, dx: -0.8, dy: -0.9 });
  }
}

function drawFace(hx: number, hy: number, side: boolean, blink: number, mood: Mood) {
  const eyes: [number, number][] = side ? [[hx + 6.8, 0.86]] : [[hx - 4.9, 1], [hx + 4.9, 1]];
  const ey = hy + 0.6;
  const closedHappy = mood === 'happy' || mood === 'cheer';
  c.lineCap = 'round';
  for (const [ex, s] of eyes) {
    // Sobrancelhas.
    const tilt = mood === 'effort' ? 1 : mood === 'hurt' ? -1 : 0;
    const inner = side ? -1 : ex < hx ? 1 : -1;
    c.strokeStyle = tone('#5a3524', -0.2);
    c.lineWidth = 1.1;
    c.beginPath();
    c.moveTo(ex - 2 * s, hy - 4.6 - (inner < 0 ? tilt : -tilt) * 0.7);
    c.lineTo(ex + 2 * s, hy - 4.6 - (inner > 0 ? tilt : -tilt) * 0.7);
    c.stroke();
    c.strokeStyle = EYE;
    c.lineWidth = 1.3;
    if (mood === 'hurt') {
      c.beginPath();
      c.moveTo(ex - 1.8, ey - 1.8);
      c.lineTo(ex + 1.8, ey + 1.8);
      c.moveTo(ex + 1.8, ey - 1.8);
      c.lineTo(ex - 1.8, ey + 1.8);
      c.stroke();
    } else if (closedHappy) {
      c.beginPath();
      c.arc(ex, ey + 1, 2.2 * s, Math.PI * 1.1, Math.PI * 1.9);
      c.stroke();
    } else if (mood === 'effort') {
      c.beginPath();
      c.moveTo(ex - 2 * s, ey - 1.2);
      c.lineTo(ex + 0.6 * s * inner, ey);
      c.lineTo(ex - 2 * s, ey + 1.2);
      if (inner < 0) {
        c.moveTo(ex + 2 * s, ey - 1.2);
        c.lineTo(ex - 0.6 * s, ey);
        c.lineTo(ex + 2 * s, ey + 1.2);
      }
      c.stroke();
    } else if (blink > 0.5) {
      c.beginPath();
      c.arc(ex, ey - 0.4, 2.3 * s, Math.PI * 0.15, Math.PI * 0.85);
      c.stroke();
    } else {
      const open = 1 - blink * 0.8;
      dot(ex, ey, 2.4 * s, 3.2 * open, EYE);
      dot(ex, ey + 1 * open, 1.7 * s, 1.9 * open, IRIS);
      dot(ex - 0.8 * s, ey - 1.2 * open, 1.05, 1.05 * open, '#fff');
      dot(ex + 0.8 * s, ey + 1.3 * open, 0.45, 0.45, 'rgba(255,255,255,.85)');
    }
  }
  // Bochechas, nariz e boca.
  for (const cx of side ? [hx + 8.8] : [hx - 8.6, hx + 8.6]) dot(cx, hy + 4.4, 2.4, 1.3, 'rgba(255,128,120,.5)');
  if (side) {
    c.beginPath();
    c.arc(hx + 13.1, hy + 2.4, 1.5, -Math.PI / 2, Math.PI / 2);
    c.fillStyle = SKIN;
    c.fill();
    c.strokeStyle = OUT;
    c.lineWidth = 1;
    c.stroke();
  } else dot(hx, hy + 2.9, 0.9, 0.7, tone(SKIN, -0.28));
  const mx = side ? hx + 9.6 : hx;
  const my = hy + 5.6;
  c.strokeStyle = '#6e2b2a';
  c.lineWidth = 1.1;
  if (mood === 'cheer' || mood === 'happy') {
    c.beginPath();
    c.moveTo(mx - 2.4, my - 0.6);
    c.quadraticCurveTo(mx, my + (mood === 'cheer' ? 4.2 : 2.6), mx + 2.4, my - 0.6);
    c.closePath();
    c.fillStyle = '#7a2632';
    c.fill();
    c.stroke();
    if (mood === 'cheer') dot(mx, my + 1.9, 1.2, 0.7, BLUSH);
  } else if (mood === 'effort') {
    c.beginPath();
    c.roundRect(mx - 2.2, my - 1.1, 4.4, 2.3, 1);
    c.fillStyle = '#fff';
    c.fill();
    c.stroke();
  } else if (mood === 'hurt') {
    c.beginPath();
    c.moveTo(mx - 2.4, my + 0.6);
    c.quadraticCurveTo(mx - 1.2, my - 0.8, mx, my + 0.6);
    c.quadraticCurveTo(mx + 1.2, my + 1.8, mx + 2.4, my + 0.4);
    c.stroke();
  } else {
    c.beginPath();
    c.arc(mx, my - 0.6, 1.9, 0.18 * Math.PI, 0.82 * Math.PI);
    c.stroke();
  }
}

// ---------- Quadros prontos para a caverna ----------

export interface FrameDef {
  key: string;
  pose: Pose;
}

/** Todos os quadros usados na caverna (texturas `miner:<view>:<nome>`). */
export function minerFrames(): FrameDef[] {
  const out: FrameDef[] = [];
  for (const view of ['front', 'side', 'back'] as View[]) {
    out.push({ key: `miner:${view}:idle0`, pose: { view, breath: 0 } });
    out.push({ key: `miner:${view}:idle1`, pose: { view, breath: 1 } });
    out.push({ key: `miner:${view}:blink`, pose: { view, breath: 0.5, blink: 1 } });
    for (let i = 0; i < WALK_FRAMES; i++) {
      out.push({ key: `miner:${view}:walk${i}`, pose: { view, walk: i / WALK_FRAMES, stride: 1 } });
    }
    for (let i = 0; i < DIG_FRAMES; i++) {
      const swing = digSwing(i / (DIG_FRAMES - 1));
      out.push({ key: `miner:${view}:dig${i}`, pose: { view, swing, lean: .48 * Math.max(0, swing), mood: i > 0 && i < 7 ? 'effort' : 'calm' } });
    }
    out.push({ key: `miner:${view}:push`, pose: { view, walk: 0.375, stride: 0.7, lean: 1, mood: 'effort' } });
  }
  out.push({ key: 'miner:hurt', pose: { view: 'front', mood: 'hurt' } });
  out.push({ key: 'miner:cheer', pose: { view: 'front', mood: 'cheer', breath: 1 } });
  return out;
}

// ---------- Boneco animado dos menus ----------

export type PuppetMode = 'idle' | 'walk' | 'dig';

/**
 * Explorador vivo num <canvas>: respira, pisca, olha para os lados e cava quando tocado.
 * Para sozinho quando o canvas sai da tela.
 */
export class MinerPuppet {
  mode: PuppetMode = 'idle';
  view: View = 'front';
  private ctx: CanvasRenderingContext2D;
  private t0 = performance.now();
  private nextBlink = 1200;
  private blinkAt = -1;
  private digAt = -1;
  private cheerAt = -1;
  private raf = 0;
  private lastDraw = 0;
  private lastReducedOutfit = false;
  readonly canvas: HTMLCanvasElement;
  private skin: SkinColors;
  private pick: PickColors;
  /** Área (em unidades de 64) a mostrar: [x, y, tamanho]. */
  private frame: [number, number, number];

  constructor(canvas: HTMLCanvasElement, skin: SkinColors, pick: PickColors, frame: [number, number, number] = [-4, -3, 72]) {
    this.canvas = canvas;
    this.skin = skin;
    this.pick = pick;
    this.frame = frame;
    this.ctx = canvas.getContext('2d')!;
    this.loop = this.loop.bind(this);
    this.raf = requestAnimationFrame(this.loop);
  }

  setOutfit(skin: SkinColors, pick: PickColors) {
    this.skin = skin;
    this.pick = pick;
    this.lastReducedOutfit = false;
  }

  /** Golpe de picareta (toque). */
  dig() {
    this.digAt = performance.now();
  }

  cheer() {
    this.cheerAt = performance.now();
  }

  stop() {
    cancelAnimationFrame(this.raf);
  }

  private loop(now: number) {
    if (!this.canvas.isConnected) return;
    this.raf = requestAnimationFrame(this.loop);
    if (document.hidden || !this.canvas.getClientRects().length) return;
    const reduced = prefersReducedMotion();
    if (reduced && this.lastReducedOutfit) return;
    if (!reduced && now - this.lastDraw < 13) return;
    this.lastDraw = now;
    this.lastReducedOutfit = reduced;
    const t = (now - this.t0) / 1000;
    const pose: Pose = { view: this.view, breath: (Math.sin(t * 2.6) + 1) / 2, shadow: true };
    // Piscar de vez em quando.
    if (now - this.t0 > this.nextBlink) {
      this.blinkAt = now;
      this.nextBlink = now - this.t0 + 2200 + Math.random() * 2800;
    }
    if (this.blinkAt > 0 && now - this.blinkAt < 140) pose.blink = 1;
    let hop = 0;
    if (this.mode === 'walk') {
      pose.view = 'side';
      pose.walk = (t * 1.6) % 1;
      pose.stride = 1;
    } else if (this.mode === 'dig') {
      const k = (t * 1.25) % 1;
      pose.view = 'side';
      pose.swing = digSwing(k);
      pose.mood = 'effort';
    }
    const dt = this.digAt > 0 ? now - this.digAt : 1e9;
    if (dt < 520) {
      pose.view = this.mode === 'idle' ? 'front' : 'side';
      pose.mood = 'effort';
      pose.swing = digSwing(dt / 520);
      pose.lean = dt > 180 && dt < 360 ? 0.5 : 0;
    }
    const ct = this.cheerAt > 0 ? now - this.cheerAt : 1e9;
    if (ct < 900) {
      pose.mood = 'cheer';
      pose.view = 'front';
      hop = Math.abs(Math.sin((ct / 900) * Math.PI * 2)) * 4;
    }
    const { width: w, height: h } = this.canvas;
    const [fx, fy, fs] = this.frame;
    const ctx = this.ctx;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, w, h);
    const s = Math.min(w, h) / fs;
    ctx.setTransform(s, 0, 0, s, (w - fs * s) / 2 - fx * s, h - fs * s - fy * s);
    if (hop && !reduced) ctx.translate(0, -hop);
    drawMiner(ctx, this.skin, this.pick, reduced ? { view: this.mode === 'idle' ? this.view : 'side', shadow: true } : pose);
  }
}

// =====================================================================
// Peças de cada traje e de cada picareta (o que torna cada uma única)
// =====================================================================

interface KitCtx {
  kit: string;
  view: View;
  sh: number;
  hem: number;
  hx: number;
  hy: number;
  ph: number;
  stride: number;
  lean: number;
  v: SkinColors;
}

/** Estrela de 4 pontas (brilhos). */
function sparkle(x: number, y: number, r: number, color: string) {
  glow(x, y, r * 2.4, 'rgba(255,255,255,.35)');
  c.beginPath();
  c.moveTo(x, y - r);
  c.quadraticCurveTo(x + r * 0.18, y - r * 0.18, x + r, y);
  c.quadraticCurveTo(x + r * 0.18, y + r * 0.18, x, y + r);
  c.quadraticCurveTo(x - r * 0.18, y + r * 0.18, x - r, y);
  c.quadraticCurveTo(x - r * 0.18, y - r * 0.18, x, y - r);
  c.fillStyle = color;
  c.fill();
}

/** Cristal facetado (losango alongado com face clara). */
function shard(x: number, y: number, w: number, h: number, color: string, tilt = 0) {
  c.save();
  c.translate(x, y);
  c.rotate(tilt);
  cel(
    () => {
      c.moveTo(0, -h);
      c.lineTo(w, -h * 0.25);
      c.lineTo(w * 0.6, h * 0.35);
      c.lineTo(-w * 0.6, h * 0.35);
      c.lineTo(-w, -h * 0.25);
      c.closePath();
    },
    color,
    { shade: -0.35, dx: -w * 0.35, dy: 0, lw: 1.1 },
  );
  c.beginPath();
  c.moveTo(0, -h);
  c.lineTo(-w * 0.25, h * 0.3);
  c.strokeStyle = 'rgba(255,255,255,.7)';
  c.lineWidth = 0.7;
  c.stroke();
  c.restore();
}

/** Capa: atrás do corpo (frente e perfil) ou sobre as costas (vista de costas). */
function cape(k: KitCtx, col: string, trim: string, stars = false, leaves = false) {
  const { view, sh, hem, ph, stride } = k;
  const fl = Math.sin(ph * 2) * 1.2 * stride;
  const shape =
    view === 'side'
      ? () => {
          c.moveTo(-2, sh - 1);
          c.quadraticCurveTo(-10 + fl, sh + 6, -15 + fl * 1.5, hem + 7);
          c.quadraticCurveTo(-9 + fl, hem + 4.5, -3, hem + 6);
          c.lineTo(2, sh + 2);
          c.closePath();
        }
      : () => {
          c.moveTo(-9.5, sh - 0.5);
          c.quadraticCurveTo(-15.5, sh + 10, -15.5 + fl, hem + 7);
          c.quadraticCurveTo(-10, hem + 4.5, -5, hem + 7.2);
          c.quadraticCurveTo(0, hem + 5, 5, hem + 7.2);
          c.quadraticCurveTo(10, hem + 4.5, 15.5 - fl, hem + 7);
          c.quadraticCurveTo(15.5, sh + 10, 9.5, sh - 0.5);
          c.closePath();
        };
  cel(shape, col, { shade: -0.3, dx: 1.4, dy: -1, lw: 1.4 });
  c.save();
  c.beginPath();
  shape();
  c.clip();
  if (stars) {
    for (const [x, y, r] of [
      [-10, sh + 8, 0.9],
      [8, sh + 12, 0.7],
      [-4, hem + 2, 0.8],
      [11, hem, 1],
      [-12, hem - 2, 0.6],
      [3, sh + 6, 0.6],
    ] as const)
      sparkle(x, y, r * 1.6, '#fff6c8');
  }
  // Barra da capa.
  c.strokeStyle = trim;
  c.lineWidth = 1.6;
  c.beginPath();
  shape();
  c.stroke();
  c.restore();
  if (leaves) {
    for (const [x, y, a] of view === 'side'
      ? ([
          [-13, hem + 5, 0.5],
          [-7, hem + 4.6, -0.3],
        ] as const)
      : ([
          [-13, hem + 5, 0.6],
          [-5, hem + 6, -0.2],
          [5, hem + 6, 0.2],
          [13, hem + 5, -0.6],
        ] as const))
      leaf(x, y, 3.2, a, '#7cc24e');
  }
}

function leaf(x: number, y: number, s: number, a: number, col: string) {
  c.save();
  c.translate(x, y);
  c.rotate(a);
  cel(
    () => {
      c.moveTo(0, -s);
      c.quadraticCurveTo(s * 0.9, 0, 0, s);
      c.quadraticCurveTo(-s * 0.9, 0, 0, -s);
    },
    col,
    { shade: -0.3, dx: 0.6, dy: 0, lw: 0.9 },
  );
  c.beginPath();
  c.moveTo(0, -s * 0.8);
  c.lineTo(0, s * 0.8);
  c.strokeStyle = tone(col, -0.4);
  c.lineWidth = 0.5;
  c.stroke();
  c.restore();
}

/** Antes de tudo: brilhos de fundo e capas (frente/perfil). */
function kitBehind(k: KitCtx) {
  const { kit, view, hx, hy, sh } = k;
  if (kit === 'magma') glow(0, sh + 4, 26, 'rgba(255,120,40,.28)');
  if (kit === 'legend') glow(hx, hy - 6, 30, 'rgba(120,200,255,.22)');
  if (kit === 'crystal') glow(hx, hy - 10, 24, 'rgba(190,140,255,.28)');
  if (kit === 'frost') glow(hx, hy - 6, 24, 'rgba(170,230,255,.3)');
  if (view === 'back') return;
  if (kit === 'crystal') cape(k, '#4a2590', '#ffd76a');
  if (kit === 'legend') cape(k, '#16102e', '#ffd76a', true);
  if (kit === 'ranger') cape(k, '#3e6a2c', '#a9d46a', false, true);
}

/** Sobre o tronco: emblemas, placas e veios. */
function kitChest(k: KitCtx) {
  const { kit, view, sh, hem } = k;
  const side = view === 'side';
  if (view === 'back') {
    if (kit === 'crystal') cape(k, '#4a2590', '#ffd76a');
    if (kit === 'legend') cape(k, '#16102e', '#ffd76a', true);
    if (kit === 'ranger') cape(k, '#3e6a2c', '#a9d46a', false, true);
    return;
  }
  const cx = side ? 4 : -6;
  if (kit === 'ranger') {
    // Distintivo de estrela no peito.
    c.save();
    c.translate(cx, sh + 6.5);
    c.beginPath();
    for (let i = 0; i < 10; i++) {
      const r = i % 2 ? 1.2 : 2.6;
      const a = -Math.PI / 2 + (i * Math.PI) / 5;
      c.lineTo(Math.cos(a) * r, Math.sin(a) * r);
    }
    c.closePath();
    c.fillStyle = '#ffd76a';
    c.fill();
    outline(0.8);
    c.restore();
  }
  if (kit === 'frost') {
    // Placa de gelo facetada no peito.
    const px = side ? 3 : 0;
    cel(
      () => {
        c.moveTo(px - 6, sh + 3);
        c.lineTo(px + 6, sh + 3);
        c.lineTo(px + 4.5, sh + 11);
        c.lineTo(px, sh + 14);
        c.lineTo(px - 4.5, sh + 11);
        c.closePath();
      },
      '#bfeeff',
      { shade: -0.28, dx: -1.2, dy: -1, lw: 1.1, hi: [px - 2, sh + 5.5, 1.6, 0.9] },
    );
    c.strokeStyle = 'rgba(80,150,200,.6)';
    c.lineWidth = 0.6;
    c.beginPath();
    c.moveTo(px, sh + 3);
    c.lineTo(px, sh + 14);
    c.moveTo(px - 6, sh + 3);
    c.lineTo(px, sh + 8);
    c.lineTo(px + 6, sh + 3);
    c.stroke();
  }
  if (kit === 'magma') {
    // Veios de lava viva atravessando a armadura.
    c.save();
    c.lineCap = 'round';
    c.lineJoin = 'round';
    for (const [w, col] of [
      [2.2, 'rgba(255,120,30,.45)'],
      [0.9, '#ffd36a'],
    ] as const) {
      c.strokeStyle = col;
      c.lineWidth = w;
      c.beginPath();
      c.moveTo(side ? -5 : -9, sh + 4);
      c.lineTo(side ? -1 : -5, sh + 7.5);
      c.lineTo(side ? -3 : -7.5, sh + 11);
      c.lineTo(side ? 1 : -3, hem - 2);
      if (!side) {
        c.moveTo(9, sh + 5);
        c.lineTo(5.5, sh + 9);
        c.lineTo(8, hem - 3);
      }
      c.stroke();
    }
    c.restore();
  }
  if (kit === 'crystal') {
    // Broche arcano com gema.
    const bx = side ? 3.5 : 0;
    c.beginPath();
    c.arc(bx, sh + 7, 3.4, 0, Math.PI * 2);
    c.strokeStyle = '#ffd76a';
    c.lineWidth = 1.2;
    c.stroke();
    shard(bx, sh + 7.4, 1.8, 2.6, '#7fe6ff');
  }
  if (kit === 'legend') {
    // Fecho dourado do manto com uma estrela.
    const bx = side ? 3.5 : 0;
    cel(() => c.arc(bx, sh + 3.2, 2.8, 0, Math.PI * 2), '#ffd76a', { lw: 1, dx: -0.6, dy: -0.7 });
    sparkle(bx, sh + 3.2, 1.6, '#fff');
  }
}

/** Gola de pele do polar (por cima do cachecol). */
function kitCollar(k: KitCtx) {
  if (k.kit !== 'polar') return;
  const { view, sh } = k;
  const n = view === 'side' ? 6 : 8;
  const w = view === 'side' ? 15 : 20;
  const x0 = view === 'side' ? -6.5 : -w / 2;
  for (let i = 0; i < n; i++) {
    const x = x0 + (i / (n - 1)) * w;
    const y = sh - 0.6 + Math.sin(i * 1.7) * 0.6;
    cel(() => c.arc(x, y, 2.6, 0, Math.PI * 2), '#fbfdff', { shade: -0.16, lw: 1, dx: -0.6, dy: -0.8 });
  }
}

/** Sobre o capacete: coroas, chifres, óculos, auréola... */
function kitHelmet(k: KitCtx) {
  const { kit, view, hx, hy } = k;
  const side = view === 'side';
  const back = view === 'back';
  if (kit === 'polar') {
    // Borda de pele na aba e óculos de neve.
    for (let i = 0; i < 7; i++) {
      const x = hx - (side ? 12 : 14) + i * (side ? 4.4 : 4.7);
      cel(() => c.arc(x, hy - 5.6, 2.2, 0, Math.PI * 2), '#fbfdff', { shade: -0.15, lw: 0.9, dx: -0.5, dy: -0.6 });
    }
    if (!back) {
      for (const gx of side ? [hx + 4] : [hx - 7.2, hx + 7.2]) {
        cel(() => c.arc(gx, hy - 10.4, 3, 0, Math.PI * 2), '#3a4a60', { lw: 1, dx: -0.5, dy: -0.6 });
        c.beginPath();
        c.arc(gx, hy - 10.4, 2, 0, Math.PI * 2);
        const g = c.createLinearGradient(gx - 2, hy - 12, gx + 2, hy - 8.5);
        g.addColorStop(0, '#bfeaff');
        g.addColorStop(1, '#4f93cf');
        c.fillStyle = g;
        c.fill();
        dot(gx - 0.7, hy - 11.2, 0.7, 0.5, '#fff');
      }
    }
  }
  if (kit === 'ranger') {
    // Ramo de folhas e pena presos na lateral do capacete.
    const sx = side ? hx - 11 : hx + 11.5;
    leaf(sx, hy - 13, 3.4, side ? -0.9 : 0.7, '#7cc24e');
    leaf(sx + (side ? -2.5 : 2.5), hy - 10.5, 2.8, side ? -1.6 : 1.4, '#5ea53a');
    limb(sx, hy - 9, sx + (side ? -3 : 3), hy - 19, 0.7, '#e6c07a', 0.8);
  }
  if (kit === 'frost') {
    // Coroa de espinhos de gelo.
    const xs = side ? [-8, -3, 2, 7] : [-10, -5, 0, 5, 10];
    xs.forEach((dxs, i) => {
      const tall = side ? (i === 1 || i === 2 ? 7 : 5) : i === 2 ? 8.5 : i % 2 ? 6.4 : 4.8;
      const bx = hx + dxs;
      const by = hy - 14.6 + Math.abs(dxs) * 0.32;
      cel(
        () => {
          c.moveTo(bx - 1.9, by + 1);
          c.lineTo(bx, by - tall);
          c.lineTo(bx + 1.9, by + 1);
          c.closePath();
        },
        '#d8f6ff',
        { shade: -0.3, dx: -0.8, dy: 0, lw: 0.9 },
      );
    });
  }
  if (kit === 'crystal') {
    // Coroa de três cristais.
    const set: [number, number, number, string][] = side
      ? [
          [-5, -16.4, -0.35, '#b98cf0'],
          [1, -19, 0, '#7fe6ff'],
          [6.5, -16, 0.35, '#b98cf0'],
        ]
      : [
          [-7, -16.2, -0.3, '#b98cf0'],
          [0, -19.4, 0, '#7fe6ff'],
          [7, -16.2, 0.3, '#b98cf0'],
        ];
    for (const [dx, dy, t, col] of set) shard(hx + dx, hy + dy, 2.4, dy < -18 ? 5.6 : 4.2, col, t);
  }
  if (kit === 'magma') {
    // Chifres curvos com pontas em brasa e veio de lava no capacete.
    for (const k2 of side ? [1] : [-1, 1]) {
      const bx = side ? hx - 2 : hx + k2 * 11;
      const by = hy - 12;
      cel(
        () => {
          c.moveTo(bx - 2.4 * k2, by + 1.5);
          c.quadraticCurveTo(bx + 6 * k2, by - 1, bx + 7.5 * k2, by - 10);
          c.quadraticCurveTo(bx + 3 * k2, by - 4, bx + 1.6 * k2, by - 1.2);
          c.closePath();
        },
        '#2b1d1d',
        { shade: -0.3, dx: 0, dy: -0.8, lw: 1.1 },
      );
      glow(bx + 7.5 * k2, by - 9.5, 3.4, 'rgba(255,150,50,.85)');
      dot(bx + 7.2 * k2, by - 9, 0.9, 0.9, '#ffd36a');
    }
    c.strokeStyle = '#ffb347';
    c.lineWidth = 0.9;
    c.beginPath();
    c.moveTo(hx - 5, hy - 16);
    c.lineTo(hx - 2, hy - 12.5);
    c.lineTo(hx - 4, hy - 9.5);
    c.stroke();
  }
  if (kit === 'legend') {
    // Auréola dourada flutuando e gema-estrela no capacete.
    glow(hx, hy - 23, 12, 'rgba(255,215,106,.5)');
    c.beginPath();
    c.ellipse(hx + (side ? 1 : 0), hy - 22.5, side ? 7.5 : 10, 2.6, side ? -0.15 : 0, 0, Math.PI * 2);
    c.strokeStyle = '#8a5a10';
    c.lineWidth = 3.4;
    c.stroke();
    c.strokeStyle = '#ffd76a';
    c.lineWidth = 2;
    c.stroke();
    c.strokeStyle = '#fff6c8';
    c.lineWidth = 0.6;
    c.stroke();
    if (!back) sparkle(side ? hx + 4 : hx - 7, hy - 13, 1.8, '#9ff0ff');
  }
}

/** Por último: ombreiras e partículas no ar. */
function kitFront(k: KitCtx) {
  const { kit, view, sh, hx, hy } = k;
  const side = view === 'side';
  const shoulders = side ? [0.6 + k.lean] : [-10.6, 10.6];
  const pauldron = (fill: string, rim: string, spikes = 0) => {
    for (const x of shoulders) {
      const s = side ? 1 : Math.sign(x);
      cel(() => c.ellipse(x, sh + 1.6, 5.4, 3.8, side ? 0 : s * 0.35, Math.PI, Math.PI * 2.02), fill, { shade: -0.3, dx: 0, dy: -1, lw: 1.2 });
      c.strokeStyle = rim;
      c.lineWidth = 1.1;
      c.beginPath();
      c.ellipse(x, sh + 1.6, 5.4, 3.8, side ? 0 : s * 0.35, Math.PI * 1.02, Math.PI * 1.98);
      c.stroke();
      for (let i = 0; i < spikes; i++) {
        const sx = x + (i - (spikes - 1) / 2) * 3.2;
        cel(
          () => {
            c.moveTo(sx - 1.3, sh - 0.8);
            c.lineTo(sx + s * 0.6, sh - 5.6);
            c.lineTo(sx + 1.3, sh - 0.8);
            c.closePath();
          },
          '#d8f6ff',
          { shade: -0.3, dx: -0.6, dy: 0, lw: 0.8 },
        );
      }
    }
  };
  if (kit === 'frost') pauldron('#a8def4', '#effcff', 2);
  if (kit === 'magma') pauldron('#2b1d1d', '#ff9b3d');
  if (kit === 'legend') pauldron('#ffd76a', '#fff6c8');
  if (kit === 'magma') {
    for (const [x, y, r] of [
      [-15, sh - 6, 1.1],
      [14, sh - 12, 0.9],
      [-12, hy - 18, 0.8],
    ] as const) {
      glow(x, y, r * 4, 'rgba(255,140,40,.7)');
      dot(x, y, r, r, '#ffd36a');
    }
  }
  if (kit === 'crystal') {
    shard(hx - 17, hy - 2, 1.8, 3, '#7fe6ff', -0.3);
    shard(hx + 17, hy + 4, 1.6, 2.6, '#c9a6ff', 0.3);
  }
  if (kit === 'frost') {
    sparkle(hx - 17, hy - 8, 1.6, '#e8fbff');
    sparkle(hx + 16, hy + 2, 1.3, '#e8fbff');
  }
  if (kit === 'legend') {
    sparkle(hx - 18, hy - 12, 2, '#fff6c8');
    sparkle(hx + 18, hy - 4, 1.6, '#9ff0ff');
    sparkle(-15, sh + 14, 1.3, '#fff6c8');
  }
}

/** Cabeça da picareta própria de cada modelo (no lugar da meia-lua comum). Devolve true se desenhou. */
function pickHead(pick: PickColors): boolean {
  const kit = pick.kit;
  if (kit === 'crystal') {
    // Lâminas de cristal facetado dos dois lados.
    for (const k of [-1, 1]) {
      cel(
        () => {
          c.moveTo(k * 2, -19);
          c.lineTo(k * 12.5, -14.5);
          c.lineTo(k * 9, -11.6);
          c.lineTo(k * 2, -14);
          c.closePath();
        },
        k < 0 ? '#9ff0ff' : '#c9a6ff',
        { shade: -0.35, dx: 0, dy: -1, lw: 1.2 },
      );
      c.beginPath();
      c.moveTo(k * 2.5, -17.4);
      c.lineTo(k * 10.5, -14.2);
      c.strokeStyle = 'rgba(255,255,255,.8)';
      c.lineWidth = 0.7;
      c.stroke();
    }
    cel(() => c.roundRect(-2.9, -19.4, 5.8, 5.6, 1.6), '#6a5a9a', { shade: -0.35, lw: 1.2 });
    sparkle(-10, -17.5, 2.2, '#fff');
    return true;
  }
  if (kit === 'magma') {
    // Obsidiana com fio de lava incandescente.
    const head = () => {
      c.moveTo(-12, -12.6);
      c.quadraticCurveTo(-1, -24, 12.2, -14);
      c.quadraticCurveTo(13, -12.4, 11.6, -11.8);
      c.quadraticCurveTo(0, -17.2, -10.8, -10.4);
      c.quadraticCurveTo(-12.6, -10.8, -12, -12.6);
    };
    glow(0, -15, 14, 'rgba(255,120,30,.45)');
    cel(head, '#2b1d1d', { shade: -0.3, dx: 0, dy: -1.3, lw: 1.3 });
    c.strokeStyle = '#ff8a3c';
    c.lineWidth = 1.6;
    c.beginPath();
    c.moveTo(-10.6, -11);
    c.quadraticCurveTo(0, -17.4, 11.4, -12.2);
    c.stroke();
    c.strokeStyle = '#ffe08a';
    c.lineWidth = 0.6;
    c.stroke();
    cel(() => c.roundRect(-2.9, -19.6, 5.8, 5.8, 1.6), '#3a2a2a', { shade: -0.35, lw: 1.2 });
    dot(0, -16.7, 1.4, 1.4, '#ff9b3d');
    glow(0, -16.7, 3.6, 'rgba(255,170,60,.9)');
    return true;
  }
  if (kit === 'master') {
    // Picareta de um lado, lâmina de machado do outro, com runas.
    cel(
      () => {
        c.moveTo(-2, -17.6);
        c.quadraticCurveTo(-8, -20, -12.4, -13.4);
        c.lineTo(-10.6, -12.4);
        c.quadraticCurveTo(-7, -15.6, -2, -14.6);
        c.closePath();
      },
      pick.metal,
      { shade: -0.36, dx: 0, dy: -1, lw: 1.2 },
    );
    cel(
      () => {
        c.moveTo(2, -19);
        c.quadraticCurveTo(8, -24, 12.6, -21.6);
        c.quadraticCurveTo(14.4, -15.4, 12.6, -9.2);
        c.quadraticCurveTo(8, -7.2, 2, -12.6);
        c.closePath();
      },
      pick.metal,
      { shade: -0.36, dx: 1, dy: -1, lw: 1.3, hi: [7, -17, 2.4, 1.2] },
    );
    c.strokeStyle = '#3a8a7a';
    c.lineWidth = 0.7;
    c.beginPath();
    c.moveTo(6, -19);
    c.lineTo(8, -15.6);
    c.lineTo(6.2, -12.6);
    c.moveTo(9.6, -18.4);
    c.lineTo(10.6, -14);
    c.stroke();
    cel(() => c.roundRect(-2.9, -19.6, 5.8, 6, 1.6), '#4a3a5a', { shade: -0.35, lw: 1.2 });
    dot(0, -16.6, 1.25, 1.25, '#7fffd8');
    return true;
  }
  if (kit === 'guardian') {
    // Ouro trabalhado, joia vermelha e asinhas no encaixe.
    glow(0, -16, 15, 'rgba(255,215,106,.45)');
    for (const k of [-1, 1]) {
      cel(
        () => {
          c.moveTo(k * 2.6, -19.8);
          c.quadraticCurveTo(k * 8, -22.4, k * 10.6, -19.4);
          c.quadraticCurveTo(k * 8.6, -19.8, k * 7.8, -17.6);
          c.quadraticCurveTo(k * 6, -18.8, k * 2.6, -17);
          c.closePath();
        },
        '#fff4c8',
        { shade: -0.25, dx: 0, dy: -0.6, lw: 0.9 },
      );
    }
    const head = () => {
      c.moveTo(-12, -12);
      c.quadraticCurveTo(-1, -23.4, 12.4, -13.4);
      c.quadraticCurveTo(14.6, -11, 12.6, -9.8);
      c.quadraticCurveTo(12, -11.6, 11, -11.8);
      c.quadraticCurveTo(0, -17, -10.6, -10.2);
      c.quadraticCurveTo(-11.6, -9.4, -13, -10.6);
      c.closePath();
    };
    cel(head, '#ffd76a', { shade: -0.32, dx: 0, dy: -1.3, lw: 1.3 });
    c.strokeStyle = '#fff6c8';
    c.lineWidth = 0.8;
    c.beginPath();
    c.moveTo(-8.2, -13.6);
    c.quadraticCurveTo(-0.6, -20, 7.6, -15.6);
    c.stroke();
    cel(() => c.arc(0, -16.4, 3.4, 0, Math.PI * 2), '#c9a24a', { shade: -0.3, lw: 1.1 });
    cel(() => c.arc(0, -16.4, 2.1, 0, Math.PI * 2), '#ff3b5c', { shade: -0.35, lw: 0.8, dx: -0.6, dy: -0.6 });
    dot(-0.7, -17.1, 0.6, 0.5, '#fff');
    return true;
  }
  return false;
}
