import type { RegionId } from '../core/types.ts';
import { pickById, skinById } from './cosmetics.ts';
import * as A from './legacyArt.ts';
import { drawLanternMiner } from './lanternMiner.ts';
import { drawMiner, drawPick, minerFrames, type Pose } from './miner.ts';

/**
 * Texturas desenhadas com Canvas 2D em alta resolução (T px por célula) e registradas no Phaser.
 * O terreno usa o traço da versão 5 (legacyArt.ts).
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

/** Gruta dos Cogumelos: cogumelo-mola (chapéu fofo com pintas e um anel de brilho). */
function mushroom() {
  A.artFloor(5);
  A.artGlow(32, 40, 30, '#7dffd455');
  A.ellipse(32, 54, 20, 5, '#0006');
  // Caule.
  A.rr(25, 34, 14, 20, 6, A.artGrad(25, 0, 39, 0, [
    [0, '#fff3e0'],
    [1, '#d8c2a8'],
  ]), '#2a1a24');
  A.line([[29, 40], [29, 50]], '#ffffffaa', 2);
  // Chapéu.
  ctxFill(() => {
    const c = A.ctx_();
    c.beginPath();
    c.moveTo(8, 38);
    c.quadraticCurveTo(10, 12, 32, 11);
    c.quadraticCurveTo(54, 12, 56, 38);
    c.quadraticCurveTo(32, 44, 8, 38);
    c.closePath();
  }, A.artGrad(0, 11, 0, 42, [
    [0, '#ff9ad8'],
    [0.6, '#d6479e'],
    [1, '#8a1f6a'],
  ]));
  for (const [x, y, r] of [
    [22, 22, 4.5],
    [38, 19, 3.6],
    [46, 30, 3],
    [16, 32, 2.6],
    [31, 31, 2.8],
  ] as const)
    A.ellipse(x, y, r, r * 0.85, '#fff4fb');
  A.line([[14, 26], [22, 16]], '#ffffffaa', 2.5);
  // Setinhas nos 4 lados: o cogumelo joga para qualquer lado (na direção em que você pisou nele).
  for (const [x, y, dx, dy] of [
    [32, 4, 0, -1],
    [32, 61, 0, 1],
    [3, 32, -1, 0],
    [61, 32, 1, 0],
  ] as const) {
    const px = -dy * 3.5;
    const py = dx * 3.5;
    A.line([[x - dx * 3 + px, y - dy * 3 + py], [x, y], [x - dx * 3 - px, y - dy * 3 - py]], '#7dffd4', 2);
  }
}

function ctxFill(path: () => void, fill: string | CanvasGradient) {
  const c = A.ctx_();
  path();
  c.fillStyle = fill;
  c.fill();
  c.lineWidth = 2.2;
  c.strokeStyle = '#2a1a24';
  c.stroke();
}

/** Caixote de madeira com tábuas, travessas em X e pregos. */
function crate() {
  A.ellipse(32, 58, 26, 5, '#0006');
  A.rr(5, 5, 54, 54, 6, A.artGrad(0, 5, 0, 59, [
    [0, '#d79a5a'],
    [0.5, '#b3743c'],
    [1, '#7a4a24'],
  ]), '#3a2010');
  for (const y of [21, 37]) A.line([[8, y], [56, y]], '#5a3418', 2);
  A.rr(8, 8, 48, 48, 4, '#0000', '#5a3418');
  A.line([[11, 11], [53, 53]], '#8a5428', 7);
  A.line([[11, 11], [53, 53]], '#e0a868', 3);
  A.line([[53, 11], [11, 53]], '#8a5428', 7);
  A.line([[53, 11], [11, 53]], '#e0a868', 3);
  for (const [x, y] of [
    [11, 11],
    [53, 11],
    [11, 53],
    [53, 53],
  ] as const)
    A.ellipse(x, y, 2.6, 2.6, '#c9c4bc');
  A.line([[9, 7], [40, 7]], '#ffe0b0aa', 2);
}

/** "Fungo duro" (as raízes desta região): cachos de orelhas-de-pau sobre a pedra. */
function hardFungus(cracked: boolean) {
  return () => {
    A.artWall(2);
    const shelf = (x: number, y: number, w: number, col: string) => {
      ctxFill(() => {
        const c = A.ctx_();
        c.beginPath();
        c.moveTo(x - w, y);
        c.quadraticCurveTo(x, y - w * 0.8, x + w, y);
        c.quadraticCurveTo(x, y + w * 0.3, x - w, y);
        c.closePath();
      }, col);
    };
    shelf(22, 22, 14, '#d66fb0');
    shelf(42, 36, 13, '#b0508e');
    shelf(24, 50, 11, '#e88cc4');
    A.artGlow(32, 34, 24, '#ff9ad855');
    if (cracked) A.line([[12, 10], [30, 30], [22, 42], [42, 58]], '#1a0f16', 4);
  };
}

// ---------- Covil das Sombras ----------

/** Tocha de pé: haste de ferro com cesto de lenha (apagada) ou chama viva (acesa). */
function torch(lit: boolean) {
  return () => {
    if (lit) {
      const c = A.ctx_();
      const glow = c.createRadialGradient(32, 20, 2, 32, 20, 30);
      glow.addColorStop(0, '#ffcf6a77');
      glow.addColorStop(1, '#ffcf6a00');
      A.ellipse(32, 22, 30, 30, glow);
    }
    A.ellipse(32, 58, 14, 4, '#0007');
    A.rr(29, 30, 6, 28, 2, '#4a4458', '#16121e');
    A.rr(22, 54, 20, 5, 2, '#3a3448', '#16121e');
    A.path([[18, 22], [46, 22], [41, 34], [23, 34]], A.artGrad(0, 22, 0, 34, [
      [0, '#6e6880'],
      [1, '#2e2a3a'],
    ]));
    A.line([[18, 22], [46, 22], [41, 34], [23, 34], [18, 22]], '#0e0b14', 2);
    for (const [x1, y1, x2, y2] of [
      [24, 21, 40, 15],
      [26, 15, 39, 21],
    ] as const)
      A.line([[x1, y1], [x2, y2]], '#6b4a2e', 4);
    if (lit) {
      A.path([[22, 20], [27, 8], [31, 14], [33, 1], [38, 12], [41, 7], [43, 20]], A.artGrad(0, 0, 0, 22, [
        [0, '#fff6c8'],
        [0.4, '#ffc24a'],
        [1, '#ff6a1a'],
      ]));
      A.path([[28, 20], [31, 11], [34, 15], [36, 20]], '#fffbe6');
      A.artSpark(44, 6, 2.2);
    } else {
      A.ellipse(32, 18, 7, 2.5, '#2a1f18');
      A.line([[30, 14], [28, 8]], '#8a849a55', 1.5);
    }
  };
}

/** Vulto: fantasma de fumaça roxa com olhos brilhando. */
function shade() {
  A.ellipse(32, 58, 16, 3.5, '#0006');
  A.path(
    [
      [12, 56],
      [10, 30],
      [16, 14],
      [32, 6],
      [48, 14],
      [54, 30],
      [52, 56],
      [45, 50],
      [38, 57],
      [32, 50],
      [26, 57],
      [19, 50],
    ],
    A.artGrad(0, 6, 0, 58, [
      [0, '#6e52b8'],
      [0.6, '#3a2a70'],
      [1, '#1a1238cc'],
    ]),
  );
  A.line([[16, 16], [28, 9]], '#b8a0ff88', 2);
  A.ellipse(24, 28, 5, 6.5, '#0b0716');
  A.ellipse(40, 28, 5, 6.5, '#0b0716');
  A.ellipse(24, 28, 2.6, 3.2, '#e6f4ff');
  A.ellipse(40, 28, 2.6, 3.2, '#e6f4ff');
  A.ellipse(24, 28, 6, 7, '#9ad8ff33');
  A.ellipse(40, 28, 6, 7, '#9ad8ff33');
  A.path([[26, 40], [32, 44], [38, 40], [32, 42]], '#0b0716');
}

/** "Teia" (as raízes desta região): teia grossa de aranha presa na pedra. */
function web(cracked: boolean) {
  return () => {
    A.artWall(6);
    const c = A.ctx_();
    c.save();
    c.strokeStyle = '#e6e0f6';
    c.lineWidth = 1.6;
    c.globalAlpha = 0.9;
    for (let k = 0; k < 8; k++) {
      if (cracked && k % 3 === 0) continue;
      const a = (k * Math.PI) / 4 + 0.2;
      c.beginPath();
      c.moveTo(32, 32);
      c.lineTo(32 + Math.cos(a) * 30, 32 + Math.sin(a) * 30);
      c.stroke();
    }
    for (let r = 8; r <= 26; r += 6) {
      c.beginPath();
      for (let k = 0; k <= 8; k++) {
        const a = (k * Math.PI) / 4 + 0.2;
        const x = 32 + Math.cos(a) * r;
        const y = 32 + Math.sin(a) * r;
        if (k === 0) c.moveTo(x, y);
        else c.quadraticCurveTo(32 + Math.cos(a - 0.4) * (r - 2.5), 32 + Math.sin(a - 0.4) * (r - 2.5), x, y);
      }
      c.stroke();
    }
    c.restore();
    if (!cracked) A.ellipse(40, 40, 4, 3.4, '#1a1426');
  };
}

// ---------- Ruínas Invertidas ----------

/**
 * Runa da gravidade: disco de pedra entalhado no chão com uma seta brilhando.
 * up = gravidade invertida (seta para cima, brilho âmbar); senão seta para baixo, brilho verde-água.
 */
function rune(up: boolean) {
  return () => {
    A.artFloor(5);
    const glow = up ? '#ffc24a' : '#6fe3cf';
    const deep = up ? '#7a4a10' : '#1e6a5e';
    A.artGlow(32, 32, 30, glow + '44');
    A.ellipse(32, 33, 25, 25, '#0b1416');
    A.ellipse(32, 32, 24, 24, A.artGrad(0, 8, 0, 56, [
      [0, '#6a827a'],
      [1, '#26332f'],
    ]));
    const c = A.ctx_();
    c.save();
    c.strokeStyle = glow;
    c.lineWidth = 2.4;
    c.shadowColor = glow;
    c.shadowBlur = 6;
    c.beginPath();
    c.arc(32, 32, 18, 0, Math.PI * 2);
    c.stroke();
    // Marcas da runa em volta do anel.
    c.lineWidth = 1.6;
    for (let k = 0; k < 8; k++) {
      const a = (k * Math.PI) / 4 + Math.PI / 8;
      c.beginPath();
      c.moveTo(32 + Math.cos(a) * 19.5, 32 + Math.sin(a) * 19.5);
      c.lineTo(32 + Math.cos(a) * 23, 32 + Math.sin(a) * 23);
      c.stroke();
    }
    c.restore();
    // Seta: aponta para onde as rochas caem agora.
    c.save();
    c.translate(32, 32);
    if (up) c.rotate(Math.PI);
    A.path([[-8, -9], [8, -9], [8, 1], [13, 1], [0, 13], [-13, 1], [-8, 1]], deep);
    A.path([[-6, -11], [6, -11], [6, -1], [11, -1], [0, 11], [-11, -1], [-6, -1]], A.artGrad(0, -11, 0, 11, [
      [0, '#ffffff'],
      [1, glow],
    ]));
    c.restore();
    A.artSpark(46, 15, 2, up ? '#fff0c8' : '#e8fffa');
  };
}

/** Pedra-pluma: pedra clara e lisa com uma pena entalhada que brilha, sempre "querendo" subir. */
function floater() {
  A.artGlow(32, 30, 30, '#7fffe633');
  // Rastro de partículas embaixo (ela sobe).
  for (const [x, y, r] of [[22, 58, 1.6], [32, 61, 2], [42, 57, 1.4]] as const) A.ellipse(x, y, r, r, '#bffff288');
  A.path([[9, 30], [16, 12], [32, 6], [48, 12], [55, 30], [49, 48], [32, 54], [15, 48]], '#13201e');
  A.path(
    [[11, 30], [18, 13], [32, 8], [46, 13], [53, 30], [47, 46], [32, 52], [17, 46]],
    A.artGrad(10, 8, 50, 52, [
      [0, '#f6f2e2'],
      [0.5, '#c9c0a2'],
      [1, '#7e7660'],
    ]),
  );
  A.path([[11, 30], [18, 13], [32, 8], [40, 18], [26, 28]], '#ffffff55');
  // Pena entalhada.
  const c = A.ctx_();
  c.save();
  c.translate(32, 31);
  c.rotate(-0.5);
  c.shadowColor = '#6fe3cf';
  c.shadowBlur = 5;
  c.beginPath();
  c.moveTo(0, 15);
  c.quadraticCurveTo(-9, 2, 0, -15);
  c.quadraticCurveTo(9, 2, 0, 15);
  c.fillStyle = '#4fd8c0';
  c.fill();
  c.strokeStyle = '#e8fffa';
  c.lineWidth = 1.3;
  c.beginPath();
  c.moveTo(0, 17);
  c.lineTo(0, -12);
  c.stroke();
  for (let k = -8; k <= 8; k += 4) {
    c.beginPath();
    c.moveTo(0, k);
    c.lineTo(-5, k - 4);
    c.moveTo(0, k);
    c.lineTo(5, k - 4);
    c.stroke();
  }
  c.restore();
  A.artSpark(48, 12, 2.4, '#e8fffa');
}

/** "Corrente" (as raízes desta região): correntes antigas presas na pedra. */
/** Colmeia de Âmbar: poça de mel no chão (favo com brilho). */
function honey() {
  A.artFloor(6);
  const c = A.ctx_();
  c.save();
  A.artGlow(32, 34, 30, '#ffc94a33');
  // Favo: hexágono de mel com borda de cera.
  const hex = (r: number) => {
    c.beginPath();
    for (let k = 0; k < 6; k++) {
      const a = (Math.PI / 3) * k + Math.PI / 6;
      const x = 32 + Math.cos(a) * r;
      const y = 33 + Math.sin(a) * r * 0.92;
      if (k) c.lineTo(x, y);
      else c.moveTo(x, y);
    }
    c.closePath();
  };
  hex(27);
  c.fillStyle = '#7a4a0c';
  c.fill();
  hex(24);
  const g = c.createLinearGradient(0, 10, 0, 58);
  g.addColorStop(0, '#ffe08a');
  g.addColorStop(0.45, '#ffb22e');
  g.addColorStop(1, '#c8700e');
  c.fillStyle = g;
  c.fill();
  // Gotas e brilho do mel.
  c.fillStyle = 'rgba(255,250,220,.75)';
  c.beginPath();
  c.ellipse(24, 22, 7, 3.2, -0.4, 0, Math.PI * 2);
  c.fill();
  c.fillStyle = 'rgba(255,255,255,.9)';
  c.beginPath();
  c.arc(40, 40, 2, 0, Math.PI * 2);
  c.fill();
  c.fillStyle = 'rgba(160,80,8,.45)';
  c.beginPath();
  c.ellipse(36, 46, 9, 3, 0.2, 0, Math.PI * 2);
  c.fill();
  c.restore();
}

/** Colmeia: favo de cera (precisa de dois golpes, como as raízes). */
function waxComb(cracked: boolean) {
  return () => {
    A.artFloor(3);
    const c = A.ctx_();
    c.save();
    const cell = (cx: number, cy: number, r: number, fill: string) => {
      c.beginPath();
      for (let k = 0; k < 6; k++) {
        const a = (Math.PI / 3) * k + Math.PI / 6;
        const x = cx + Math.cos(a) * r;
        const y = cy + Math.sin(a) * r;
        if (k) c.lineTo(x, y);
        else c.moveTo(x, y);
      }
      c.closePath();
      c.fillStyle = fill;
      c.fill();
      c.lineWidth = 2.2;
      c.strokeStyle = '#8a5a12';
      c.stroke();
    };
    const r = 10.5;
    const w = Math.sqrt(3) * r;
    for (let row = -1; row < 5; row++)
      for (let col = -1; col < 5; col++) {
        const cx = col * w + (row % 2 ? w / 2 : 0) + 4;
        const cy = row * r * 1.5 + 6;
        const full = (row * 7 + col * 3) % 4 !== 0;
        cell(cx, cy, r - 0.8, full ? '#f2c45a' : '#a8701e');
        if (full) {
          c.fillStyle = 'rgba(255,248,210,.55)';
          c.beginPath();
          c.ellipse(cx - 3, cy - 3, 3, 1.6, -0.5, 0, Math.PI * 2);
          c.fill();
        }
      }
    if (cracked) {
      A.line([[10, 6], [28, 26], [22, 40], [40, 58]], '#3e2006', 4);
      A.line([[28, 26], [46, 18]], '#3e2006', 3);
    }
    c.restore();
  };
}

/** Vespa de reserva para quando a imagem da Colmeia não puder ser carregada. */
function wasp(frame: number): Painter {
  return (c) => {
    const cx = T / 2;
    const cy = T / 2 + 4;
    c.fillStyle = 'rgba(0,0,0,.35)';
    c.beginPath();
    c.ellipse(cx, T * 0.9, T * 0.2, T * 0.05, 0, 0, Math.PI * 2);
    c.fill();
    // Asas.
    const wing = frame ? 0.55 : 1;
    c.fillStyle = 'rgba(225,245,255,.7)';
    c.strokeStyle = 'rgba(120,160,190,.8)';
    c.lineWidth = 2;
    for (const sd of [-1, 1]) {
      c.beginPath();
      c.ellipse(cx + sd * 24, cy - 10, 22 * wing, 12, sd * (frame ? 0.9 : 0.5), 0, Math.PI * 2);
      c.fill();
      c.stroke();
    }
    // Ferrão (embaixo).
    c.fillStyle = '#20140a';
    c.beginPath();
    c.moveTo(cx - 6, cy + 30);
    c.lineTo(cx + 6, cy + 30);
    c.lineTo(cx, cy + 46);
    c.closePath();
    c.fill();
    // Abdômen listrado.
    c.save();
    c.beginPath();
    c.ellipse(cx, cy + 14, 19, 22, 0, 0, Math.PI * 2);
    c.clip();
    c.fillStyle = rad(c, cx - 6, cy + 6, 30, [
      [0, '#fff3a0'],
      [0.4, '#ffc21a'],
      [1, '#b86e00'],
    ]);
    c.fillRect(cx - 24, cy - 10, 48, 50);
    c.fillStyle = '#20140a';
    for (const y of [cy + 4, cy + 16, cy + 28]) c.fillRect(cx - 24, y, 48, 6);
    c.restore();
    c.strokeStyle = 'rgba(40,20,5,.8)';
    c.lineWidth = 3;
    c.beginPath();
    c.ellipse(cx, cy + 14, 19, 22, 0, 0, Math.PI * 2);
    c.stroke();
    // Cabeça com olhos bravos.
    c.fillStyle = '#2a1a0a';
    c.beginPath();
    c.arc(cx, cy - 16, 15, 0, Math.PI * 2);
    c.fill();
    c.fillStyle = '#ff5a3c';
    for (const sd of [-1, 1]) {
      c.beginPath();
      c.ellipse(cx + sd * 7, cy - 18, 5, 6, 0, 0, Math.PI * 2);
      c.fill();
    }
    c.fillStyle = '#fff';
    for (const sd of [-1, 1]) {
      c.beginPath();
      c.arc(cx + sd * 6, cy - 20, 1.8, 0, Math.PI * 2);
      c.fill();
    }
    // Antenas.
    c.strokeStyle = '#2a1a0a';
    c.lineWidth = 3;
    c.lineCap = 'round';
    for (const sd of [-1, 1]) {
      c.beginPath();
      c.moveTo(cx + sd * 5, cy - 29);
      c.quadraticCurveTo(cx + sd * 10, cy - 42, cx + sd * 18, cy - 44);
      c.stroke();
    }
  };
}

function chain(cracked: boolean) {
  return () => {
    A.artWall(4);
    const c = A.ctx_();
    c.save();
    c.lineWidth = 3.4;
    for (const [x0, tilt] of [[20, -0.25], [44, 0.25]] as const) {
      for (let k = 0; k < 5; k++) {
        if (cracked && x0 === 44 && k === 2) continue;
        const cy = 4 + k * 14;
        const cx = x0 + Math.sin(tilt) * (cy - 32);
        c.save();
        c.translate(cx, cy);
        c.rotate(tilt + (k % 2 ? 0 : 0));
        c.strokeStyle = '#1a1712';
        c.beginPath();
        c.ellipse(0, 0, k % 2 ? 3 : 5.5, 8, 0, 0, Math.PI * 2);
        c.stroke();
        c.strokeStyle = k % 2 ? '#8a7e5a' : '#c9b98a';
        c.lineWidth = 2;
        c.beginPath();
        c.ellipse(0, 0, k % 2 ? 3 : 5.5, 8, 0, 0, Math.PI * 2);
        c.stroke();
        c.lineWidth = 3.4;
        c.restore();
      }
    }
    c.restore();
    if (cracked) {
      A.line([[40, 30], [36, 34]], '#c9b98a', 2);
      A.line([[48, 34], [52, 38]], '#c9b98a', 2);
      A.artSpark(44, 32, 2.5, '#fff6d6');
    }
  };
}

// ---------- Mina Abandonada ----------

const RAIL_UP = 1;
const RAIL_RIGHT = 2;
const RAIL_DOWN = 4;
const RAIL_LEFT = 8;

/** Trilho: dormentes de madeira e dois trilhos de aço, ligados aos trilhos vizinhos (máscara de 4 bits). */
function railTile(mask: number) {
  return () => {
    A.artFloor(11);
    const m = mask || RAIL_LEFT | RAIL_RIGHT;
    const horiz = (x0: number, x1: number) => {
      for (let x = x0 + 3; x < x1 - 2; x += 10) A.rr(x, 18, 6, 28, 1.5, '#5e3c22', '#2a190c');
      for (const y of [24, 40]) {
        A.line([[x0, y + 1.5], [x1, y + 1.5]], '#1a1410', 4);
        A.line([[x0, y], [x1, y]], '#8f949c', 3.2);
        A.line([[x0, y - 1], [x1, y - 1]], '#d8dde4', 1);
      }
    };
    const vert = (y0: number, y1: number) => {
      for (let y = y0 + 3; y < y1 - 2; y += 10) A.rr(18, y, 28, 6, 1.5, '#5e3c22', '#2a190c');
      for (const x of [24, 40]) {
        A.line([[x + 1.5, y0], [x + 1.5, y1]], '#1a1410', 4);
        A.line([[x, y0], [x, y1]], '#8f949c', 3.2);
        A.line([[x - 1, y0], [x - 1, y1]], '#d8dde4', 1);
      }
    };
    const both = !!(m & (RAIL_LEFT | RAIL_RIGHT)) && !!(m & (RAIL_UP | RAIL_DOWN));
    if (m & RAIL_LEFT) horiz(0, both || !(m & RAIL_RIGHT) ? 44 : 64);
    if (m & RAIL_RIGHT) horiz(both || !(m & RAIL_LEFT) ? 20 : 0, 64);
    if (m & RAIL_UP) vert(0, both || !(m & RAIL_DOWN) ? 44 : 64);
    if (m & RAIL_DOWN) vert(both || !(m & RAIL_UP) ? 20 : 0, 64);
    // Ponta do trilho: para-choque de madeira.
    const single = [RAIL_UP, RAIL_RIGHT, RAIL_DOWN, RAIL_LEFT].includes(m);
    if (single) {
      if (m === RAIL_LEFT || m === RAIL_RIGHT) A.rr(m === RAIL_LEFT ? 40 : 16, 16, 8, 32, 2, '#a5452c', '#3a160c');
      else A.rr(16, m === RAIL_UP ? 40 : 16, 32, 8, 2, '#a5452c', '#3a160c');
    }
  };
}

/** Agulha: prato giratório de ferro com a seta da direção (0 direita, 1 baixo, 2 esquerda, 3 cima). */
function junctionTile(d: number) {
  return () => {
    A.artFloor(13);
    for (const [x, y, w, h] of [
      [0, 22, 14, 20],
      [50, 22, 14, 20],
      [22, 0, 20, 14],
      [22, 50, 20, 14],
    ] as const)
      A.rr(x, y, w, h, 2, '#3a2a1c');
    A.ellipse(32, 34, 25, 25, '#0007');
    A.ellipse(32, 32, 24, 24, A.artGrad(10, 10, 54, 54, [
      [0, '#8a8f98'],
      [0.6, '#50555e'],
      [1, '#2c2f36'],
    ]));
    A.ellipse(32, 32, 19, 19, '#3a3e46');
    for (let k = 0; k < 8; k++) {
      const a = (k * Math.PI) / 4;
      A.ellipse(32 + Math.cos(a) * 21.5, 32 + Math.sin(a) * 21.5, 1.6, 1.6, '#c9ced6');
    }
    const c = A.ctx_();
    c.save();
    c.translate(32, 32);
    c.rotate((d * Math.PI) / 2);
    c.beginPath();
    c.moveTo(17, 0);
    c.lineTo(3, -12);
    c.lineTo(3, -5);
    c.lineTo(-14, -5);
    c.lineTo(-14, 5);
    c.lineTo(3, 5);
    c.lineTo(3, 12);
    c.closePath();
    c.fillStyle = '#ffc24a';
    c.fill();
    c.lineWidth = 2.4;
    c.strokeStyle = '#5a3400';
    c.stroke();
    c.restore();
    A.line([[18, 18], [26, 13]], '#ffffff66', 2);
  };
}

/** Vagonete de mina: caçamba de ferro com rebites, rodas e um monte de pepitas de ouro. */
function cart() {
  A.ellipse(32, 58, 25, 4.5, '#0007');
  for (const x of [17, 47]) {
    A.ellipse(x, 52, 7, 7, '#1c1c22');
    A.ellipse(x, 52, 3.2, 3.2, '#8a8f98');
  }
  // Pepitas e carvão.
  for (const [x, y, r, col] of [
    [20, 21, 7, '#3a3430'],
    [44, 21, 7, '#3a3430'],
    [26, 18, 7, '#ffcf4a'],
    [36, 16, 8, '#ffd96a'],
    [46, 20, 5.5, '#e6a92a'],
    [17, 22, 5, '#e6a92a'],
  ] as const)
    A.ellipse(x, y, r, r * 0.85, col);
  A.artSpark(36, 13, 3);
  A.path([[6, 22], [58, 22], [52, 50], [12, 50]], A.artGrad(0, 22, 0, 50, [
    [0, '#b8603a'],
    [0.5, '#8a3f22'],
    [1, '#5a2614'],
  ]));
  A.line([[6, 22], [58, 22], [52, 50], [12, 50], [6, 22]], '#2a120a', 2.4);
  A.rr(4, 19, 56, 6, 2, '#6e737c', '#22242a');
  A.line([[9, 36], [55, 36]], '#5e2a16', 3);
  for (const [x, y] of [
    [12, 29],
    [52, 29],
    [15, 44],
    [49, 44],
    [32, 29],
    [32, 44],
  ] as const)
    A.ellipse(x, y, 1.8, 1.8, '#d9b48a');
  A.line([[8, 20], [30, 20]], '#ffffff88', 1.6);
}

/** Barricada de tábuas pregadas entre dois postes (só o vagonete arrebenta). */
function planks() {
  A.ellipse(32, 58, 26, 4.5, '#0006');
  for (const x of [6, 50]) A.rr(x, 4, 8, 56, 2, A.artGrad(x, 0, x + 8, 0, [
    [0, '#7a4e2a'],
    [1, '#4a2c14'],
  ]), '#24140a');
  const board = (y: number, tilt: number, col: string) => {
    A.path([[3, y + tilt], [61, y - tilt], [61, y - tilt + 11], [3, y + tilt + 11]], col);
    A.line([[3, y + tilt], [61, y - tilt], [61, y - tilt + 11], [3, y + tilt + 11], [3, y + tilt]], '#2a170a', 2);
    A.line([[8, y + tilt + 4], [26, y + tilt + 2]], '#00000033', 1.5);
    for (const x of [10, 54]) A.ellipse(x, y + 5.5 + (x > 32 ? -tilt : tilt), 1.8, 1.8, '#c9c4bc');
  };
  board(9, 2, '#c08a52');
  board(26, -2, '#a8723e');
  board(43, 1.5, '#b98448');
  A.line([[22, 31], [30, 35], [27, 41]], '#2a170a', 1.6);
}

/** "Viga podre" (as raízes desta região): escora de madeira rachada atravessada na pedra. */
function rottenBeam(cracked: boolean) {
  return () => {
    A.artWall(4);
    A.path([[4, 46], [46, 4], [60, 18], [18, 60]], A.artGrad(0, 0, 64, 64, [
      [0, '#9a6a3a'],
      [1, '#5e3c1e'],
    ]));
    A.line([[4, 46], [46, 4], [60, 18], [18, 60], [4, 46]], '#2a170a', 2.4);
    A.line([[14, 44], [44, 14]], '#3a220e88', 2);
    A.line([[20, 50], [50, 20]], '#3a220e88', 1.5);
    for (const [x, y] of [
      [26, 26],
      [40, 38],
    ] as const)
      A.ellipse(x, y, 2.4, 2.4, '#8a8f98');
    if (cracked) {
      A.line([[22, 30], [32, 34], [30, 42], [40, 44]], '#120a04', 4);
      A.line([[22, 30], [32, 34], [30, 42], [40, 44]], '#d9a46a55', 1.2);
    }
  };
}

/** Escora de madeira por cima da parede (algumas paredes da mina). */
function mineProp() {
  A.rr(26, 0, 12, 64, 2, A.artGrad(26, 0, 38, 0, [
    [0, '#8a5a30'],
    [1, '#4e2e14'],
  ]), '#24140a');
  A.line([[28, 2], [28, 62]], '#c4945a66', 1.5);
  A.ellipse(32, 14, 2, 2, '#8a8f98');
  A.ellipse(32, 50, 2, 2, '#8a8f98');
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
  const body = region === 'ice' ? '#e8f4ff' : region === 'fire' ? '#ff8a3c' : region === 'crystal' ? '#c48cff' : region === 'mine' ? '#d9b26a' : region === 'shadow' ? '#b8a8d8' : region === 'ruins' ? '#9ff0dc' : region === 'hive' ? '#ffd36a' : '#9bd46a';
  const dark = region === 'ice' ? '#7a9cc0' : region === 'fire' ? '#a3401a' : region === 'crystal' ? '#6a3cb0' : region === 'mine' ? '#7a5424' : region === 'shadow' ? '#4e4270' : region === 'ruins' ? '#2a7a6a' : region === 'hive' ? '#8a5a10' : '#4f7d2c';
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

const vignette =
  (w: number, h: number): Painter =>
  (c) => {
    c.fillStyle = rad(c, w / 2, h / 2, Math.max(w, h) * 0.7, [
      [0.5, 'rgba(0,0,0,0)'],
      [1, 'rgba(0,0,0,.55)'],
    ]);
    c.fillRect(0, 0, w, h);
  };

const REGION_IDS: RegionId[] = ['forest', 'ice', 'fire', 'crystal', 'fungi', 'mine', 'shadow', 'ruins', 'hive'];

/** Gera todas as texturas do tabuleiro (menos o explorador, que depende da skin). */
export function buildTextures(sink: TextureSink) {
  for (const r of REGION_IDS) {
    for (let v = 0; v < 3; v++) {
      classic(sink, `${r}:floor${v}`, r, () => A.artFloor(v * 7 + 3));
      classic(sink, `${r}:dirt${v}`, r, () => A.artEarth(v * 5 + 2));
      classic(sink, `${r}:wall${v}`, r, () => {
        A.artWall(v * 3);
        if (r === 'mine' && v === 1) mineProp();
      });
    }
    classic(sink, `${r}:rock`, r, () => A.artRock());
    const root = (cracked: boolean) => () => {
      if (r === 'forest') {
        A.artRoots(4);
        if (cracked) A.line([[10, 8], [30, 30], [22, 44], [40, 58]], '#1b120c', 4);
      } else if (r === 'ice') A.artIce(cracked ? 'crack' : 'thick', 2);
      else if (r === 'fire') A.artMagmaCrust(5, cracked);
      else if (r === 'fungi') hardFungus(cracked)();
      else if (r === 'mine') rottenBeam(cracked)();
      else if (r === 'shadow') web(cracked)();
      else if (r === 'ruins') chain(cracked)();
      else if (r === 'hive') waxComb(cracked)();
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
  classic(sink, 'mushroom', 'fungi', mushroom);
  classic(sink, 'crate', 'fungi', crate);
  classic(sink, 'cart', 'mine', cart);
  classic(sink, 'torch', 'shadow', torch(false));
  classic(sink, 'torchLit', 'shadow', torch(true));
  classic(sink, 'shade', 'shadow', shade);
  classic(sink, 'rune0', 'ruins', rune(false));
  classic(sink, 'rune1', 'ruins', rune(true));
  classic(sink, 'floater', 'ruins', floater);
  classic(sink, 'honey', 'hive', honey);
  paint(sink, 'wasp0', wasp(0));
  paint(sink, 'wasp1', wasp(1));
  classic(sink, 'planks', 'mine', planks);
  for (let m = 0; m < 16; m++) classic(sink, `rail${m}`, 'mine', railTile(m));
  for (let d = 0; d < 4; d++) classic(sink, `junc${d}`, 'mine', junctionTile(d));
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
  paint(sink, 'vignette', vignette(512, 512), 512, 512);
}

/** Gera todos os quadros do explorador com a skin e a picareta equipadas. */
/** Texturas do explorador. `prefix` separa o segundo explorador do Modo Juntos (`mate:`). */
export function buildMiner(sink: TextureSink, skinId: string, pickId: string, prefix = 'miner', lantern = false) {
  const skin = skinById(skinId).colors;
  const pick = pickById(pickId).colors;
  for (const f of minerFrames()) {
    paint(sink, f.key.replace(/^miner/, prefix), (c) => {
      c.scale(T / 64, T / 64);
      if (lantern) drawLanternMiner(c, pick, f.pose);
      else drawMiner(c, skin, pick, f.pose);
    });
  }
}

/** Sombra oval do explorador (fica no chão quando ele pula). */
export function buildShadow(sink: TextureSink) {
  paint(sink, 'shadow', (c) => {
    c.fillStyle = rad(c, T / 2, T / 2, T / 2, [
      [0, 'rgba(0,0,0,.55)'],
      [0.7, 'rgba(0,0,0,.35)'],
      [1, 'rgba(0,0,0,0)'],
    ]);
    c.fillRect(0, 0, T, T);
  });
}

/** Reflexo e oclusão de chão da Lanterna Viva, separados do sprite animado. */
export function buildLanternGround(sink: TextureSink) {
  paint(sink, 'lantern:spill', (c) => {
    c.fillStyle = rad(c, T * .5, T * .5, T * .49, [
      [0, '#f6bd766b'],
      [.32, '#edac5752'],
      [.66, '#ce793528'],
      [1, '#b15b2700'],
    ]);
    c.fillRect(0, 0, T, T);
  });
  paint(sink, 'lantern:contact', (c) => {
    c.fillStyle = rad(c, T * .5, T * .5, T * .49, [
      [0, '#100c14e6'],
      [.54, '#110e16ae'],
      [.81, '#16101939'],
      [1, '#18101a00'],
    ]);
    c.fillRect(0, 0, T, T);
  });
}

export type PreviewPose = 'front' | 'dig' | 'side' | 'back' | 'face';
const PREVIEW_POSES: Record<PreviewPose, Pose> = {
  front: { view: 'front', breath: 0.4, shadow: true },
  dig: { view: 'side', swing: 1, mood: 'effort', lean: 0.4, shadow: true },
  side: { view: 'side', walk: 0.125, stride: 1, shadow: true },
  back: { view: 'back', shadow: true },
  face: { view: 'front', breath: 0.4 },
};
const previewCache = new Map<string, string>();

/** O explorador de verdade (mesmo desenho da caverna) como imagem para os menus. Fica em cache. */
export function minerPreview(skinId: string, pickId: string, size = 256, pose: PreviewPose = 'front'): string {
  const key = `${skinId}|${pickId}|${size}|${pose}`;
  const hit = previewCache.get(key);
  if (hit) return hit;
  const [cv, c] = canvas(size, size);
  if (pose === 'face') {
    // Só a cabeça, para avatares redondos.
    c.scale(size / 34, size / 34);
    c.translate(-15, -6.5);
  } else {
    // Margem para a ponta da picareta não encostar na borda.
    c.scale(size / 72, size / 72);
    c.translate(4, 2);
  }
  drawMiner(c, skinById(skinId).colors, pickById(pickId).colors, PREVIEW_POSES[pose]);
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
  drawPick(c, col, 27, 47, 0.62, 2.1);
  const url = cv.toDataURL('image/png');
  previewCache.set(key, url);
  return url;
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
        case 'U':
          rune(false)();
          break;
        case 'o':
          floater();
          break;
        case '@':
          drawMiner(c, classicSkin, basicPick, { view: 'front' });
          break;
      }
      c.restore();
    }
  }
  return cv.toDataURL('image/png');
}
