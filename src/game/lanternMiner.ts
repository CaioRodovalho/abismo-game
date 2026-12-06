import type { PickColors } from './legacyArt.ts';
import { drawPick, type Pose } from './miner.ts';

/** Lanterna Viva: projeção 2D em 3/4 alto, nas mesmas poses de 64×64 do explorador. */
export function drawLanternMiner(c: CanvasRenderingContext2D, pick: PickColors, pose: Pose) {
  const side = pose.view === 'side';
  const back = pose.view === 'back';
  const front = pose.view === 'front';
  const step = (pose.walk ?? 0) * Math.PI * 2;
  const stride = pose.stride ?? 0;
  const swing = pose.swing ?? 0;
  const reach = pose.lean ?? 0;
  const sway = Math.sin(step) * stride;
  const bob = -Math.abs(Math.sin(step)) * stride * 1.3 - (pose.breath ?? 0) * .45;
  // Cabeça e tronco compartilham o eixo da sola. Projeção não é rotação:
  // o ângulo vem dos planos de cima e do deslocamento interno do rosto.
  const cy = -33.4 + bob;
  const shoulder = -23.5 + bob;
  const clay = '#824032', clayLight = '#ae664a';
  const fabric = '#36535b', hem = '#24343d';
  const leather = '#524239', sole = '#29242a';
  const lamp = '#f9bc63';

  const ellipse = (x: number, y: number, rx: number, ry: number, col: string) => {
    c.beginPath(); c.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2); c.fillStyle = col; c.fill();
  };
  const stroke = (width: number, color: string, path: () => void) => {
    c.beginPath(); path(); c.strokeStyle = color; c.lineWidth = width; c.stroke();
  };
  const link = (x: number, y: number, u: number, v: number, w: number, color: string) =>
    stroke(w, color, () => { c.moveTo(x, y); c.lineTo(u, v); });
  const paint = (y0: number, y1: number, light: string, mid: string, dark: string, path: () => void, edge?: string) => {
    const g = c.createLinearGradient(-6, y0, 6, y1);
    g.addColorStop(0, light); g.addColorStop(.48, mid); g.addColorStop(1, dark);
    c.beginPath(); path(); c.fillStyle = g; c.fill();
    if (edge) { c.strokeStyle = edge; c.lineWidth = .76; c.stroke(); }
  };

  const facet = (color: string, points: readonly (readonly [number, number])[], x = 0, y = 0) => {
    c.beginPath();
    c.moveTo(points[0][0] + x, points[0][1] + y);
    for (let i = 1; i < points.length; i++) c.lineTo(points[i][0] + x, points[i][1] + y);
    c.closePath();
    c.fillStyle = color;
    c.fill();
  };

  c.save();
  c.translate(32, 59);
  c.lineCap = c.lineJoin = 'round';
  // Pernas alternadas com contato de cada sola independente.
  for (const k of [-1, 1]) {
    const t = step + (k < 0 ? Math.PI : 0);
    const footX = (side ? k * 1.9 + Math.sin(t) * stride * 4.6 : k * 5.25);
    const raised = Math.max(0, Math.cos(t)) * stride * 3;
    const footY = -raised - .7;
    const far = side && k < 0;
    link(k * (side ? 2.2 : 4.1), shoulder + 13, footX, footY - 4, 6.3, far ? '#2d4148' : fabric);
    paint(footY - 7, footY, far ? '#58483f' : '#795d48', far ? '#3f3331' : leather, sole,
      () => c.roundRect(footX - 4.5, footY - 6.9, side ? 10.4 : 9, 7.6, [3.1, 4, 2, 2]), '#352631');
    link(footX - 3, footY - .4, footX + (side ? 4.6 : 3), footY - .4, 1.1, sole);
    if (!far) facet('#a4896d62', [[-3.5,-4.5],[-1.9,-6.35],[1.8,-6.6],[3.7,-5.35],[2.5,-3.85],[-1.5,-3.7]], footX, footY);
  }

  // Mochila pequena, camisa em cinza-pedra e macacão azul-petróleo.
  const tx = 0;
  if (back || side) paint(shoulder, shoulder + 16, '#795e4b', leather, '#372e35',
    () => c.roundRect(tx - (side ? 12.2 : 8.7), shoulder - .5, side ? 10.5 : 17.4, 16.2, 3.8), '#4b363d');
  const drawArm = (x: number, y: number, u: number, v: number, near: boolean) => {
    const ex = x + (u - x) * .62, ey = y + (v - y) * .62;
    link(x, y, ex, ey, near ? 6.8 : 6.1, near ? '#8c9690' : '#526264');
    link(ex, ey, u, v, near ? 4.5 : 4, near ? '#d29b74' : '#bc795d');
    ellipse(u, v, near ? 2.9 : 2.5, near ? 3 : 2.7, near ? '#e6ab7c' : '#c48560');
    if (near) ellipse(u - .6, v - .6, 1.45, 1.3, '#f2c793');
  };
  const freeX = tx - (side ? 3.8 : 10.1);
  const freeEndX = freeX + (side ? -2.4 - sway * 3.9 : -2.4 - sway * 1.2);
  drawArm(freeX, shoulder + 1.7, freeEndX, shoulder + (pose.mood === 'cheer' ? -6 : 9.5 - Math.abs(sway) * 1.5), !side);
  paint(shoulder, shoulder + 14, '#8b9894', '#5f7779', '#3c4f54',
    () => c.roundRect(tx - (side ? 8 : 10), shoulder - 1, side ? 16 : 20, 15.1, [5, 5.3, 3, 3]), '#654a41');
  const shoulderWidth = side ? 8 : 10;
  facet('#a5af9f72', [[-shoulderWidth+.4,3],[-shoulderWidth+2.1,-.7],[-4.4,-1],[-3.2,1.8],[-5.9,4.9]], 0, shoulder);
  facet('#4b64675e', [[4.1,-1],[shoulderWidth-1.6,0],[shoulderWidth,3.9],[6.9,5.9],[4.6,3.7]], 0, shoulder);
  paint(shoulder + 4, shoulder + 15, '#617c7e', fabric, hem,
    () => {
      c.moveTo(tx - 5.2, shoulder + 3.8); c.lineTo(tx + 5.2, shoulder + 3.8);
      c.quadraticCurveTo(tx + 5.8, shoulder + 8, tx + 8.8, shoulder + 9);
      c.lineTo(tx + 8.2, shoulder + 14.3); c.quadraticCurveTo(tx, shoulder + 17.2, tx - 8.2, shoulder + 14.3);
      c.lineTo(tx - 8.8, shoulder + 9); c.quadraticCurveTo(tx - 5.4, shoulder + 8, tx - 5.2, shoulder + 3.8); c.closePath();
    });
  for (const k of (side ? [-1] : [-1, 1])) {
    link(tx + 6.6 * k, shoulder - .4, tx + 4.5 * k, shoulder + 6.1, 2, '#67584b');
    ellipse(tx + 4.4 * k, shoulder + 6, .86, .86, '#c69e69');
  }
  if (!back) stroke(.8, '#253841', () => {
    c.moveTo(tx - 2.8, shoulder + 9); c.quadraticCurveTo(tx - 2, shoulder + 13, tx + 2, shoulder + 12);
    c.lineTo(tx + 3, shoulder + 9);
  });
  if (back) paint(shoulder, shoulder + 15, '#7d604d', leather, '#4f3941',
    () => c.roundRect(tx - 7.6, shoulder - 1, 15.2, 15, 4), '#533940');

  const tail = sway * 1.6 + swing * .65;
  paint(shoulder - 5, shoulder + 8, clayLight, clay, '#642c35',
    () => {
      c.moveTo(tx - 7.2, shoulder - 3.2);
      c.quadraticCurveTo(tx - 1, shoulder - 5, tx + 8, shoulder - 3.5);
      c.quadraticCurveTo(tx + 10, shoulder + 1, tx + 3.8, shoulder + 2);
      c.quadraticCurveTo(tx + 3.6 + tail, shoulder + 5.8, tx + 1.6 + tail, shoulder + 8);
      c.lineTo(tx - .8 + tail, shoulder + 3.2);
      c.quadraticCurveTo(tx - 11, shoulder + 2, tx - 7.2, shoulder - 3.2); c.closePath();
    }, '#743a36');
  if (!back) ellipse(tx + (side ? 3.2 : -.2), shoulder + .35, 2.7, 1.65, '#945035');

  // Cabeça grande e macia, com reflexo quente e faixa de sombra sob a aba.
  const fx = side ? 2.7 : 0;
  if (!back) {
    for (const x of (front ? [-12.35, 12.35] : [-11.9])) {
      ellipse(x, cy + 1.75, front ? 3.0 : 3.75, front ? 3.55 : 4, '#bf8864');
      ellipse(x, cy + 2.05, 1.45, 1.8, '#995d50');
    }
  }
  paint(cy - 11, cy + 13, back ? '#86624f' : '#f6d49f', back ? '#5c3f39' : '#e5ad7f',
    back ? '#463139' : '#ad6c5c',
    () => {
      c.moveTo(fx - 13.7, cy - 3.8);
      c.bezierCurveTo(fx - 14.2, cy - 16, fx + 12.7, cy - 18, fx + (side ? 13.4 : 13.7), cy - (side ? 2.25 : 3.8));
      c.bezierCurveTo(fx + 14.35, cy + 7.5, fx + 8.5, cy + 11.7, fx, cy + 12.1);
      c.quadraticCurveTo(fx - 13, cy + 10.1, fx - 13.7, cy - 3.8); c.closePath();
    }, back ? '#49333b' : '#a96050');
  if (!back) {
    ellipse(fx - 8.9, cy + 5.6, 3.6, 1.6, '#e6896da0');
    if (front) ellipse(fx + 8.9, cy + 5.6, 3.6, 1.6, '#e6896da0');
    const blink = (pose.blink ?? 0) > .4;
    const eyes = side ? [[fx + 6.75, 1.45, 1]] : [[-5.7, 2.8, 1], [5.7, 2.8, 1]];
    for (const [x, dy, k] of eyes) {
      const ey = cy + dy;
      stroke(1.3, '#7a4a38', () => { c.moveTo(x - 2.35, ey - 4.15); c.quadraticCurveTo(x, ey - 5.45, x + 2.25, ey - 4.35); });
      if (blink) {
        stroke(1.32, '#50333b', () => { c.moveTo(x - 1.9 * k, ey); c.quadraticCurveTo(x, ey + 1.4, x + 1.9 * k, ey - .15); });
      } else {
        ellipse(x, ey, 2.55 * k, 3.32, '#fff0c9');
        ellipse(x + (side ? .56 * k : 0), ey - .07, 1.84 * k, 2.75, '#482d30');
        ellipse(x + .16, ey - 1.22, .69 * k, .83, '#fff4d7');
      }
    }
    ellipse(fx + (side ? 10.3 : 0), cy + 5.1, 1.95, 1.16, '#c77e5c');
    ellipse(fx + (side ? 10.4 : 0), cy + 4.73, 1.02, .5, '#f5bd8e');
    const mx = fx + (side ? 8.5 : 0), my = cy + 8.6;
    if (pose.mood === 'cheer' || pose.mood === 'hurt') ellipse(mx, my + .6, 2.5, 1.65, '#803f39');
    else stroke(1.1, '#803f39', () => { c.moveTo(mx - 2.55, my); c.quadraticCurveTo(mx, my + 2.5, mx + 2.55, my - (side ? .35 : 0)); });
    paint(cy - 9, cy - 1, '#976d55', '#644237', '#483139', () => {
      c.moveTo(fx - 14.1, cy - 9.2); c.quadraticCurveTo(fx - 4.3, cy - 14, fx + 12.8, cy - 9.3);
      c.quadraticCurveTo(fx + 11.3, cy - 4, fx + 7.8, cy - 5.6);
      c.quadraticCurveTo(fx + 4, cy - 3.3, fx + 1.6, cy - 5.6);
      c.quadraticCurveTo(fx - .5, cy - 2.2, fx - 3.3, cy - 3.8);
      c.quadraticCurveTo(fx - 5.1, cy - 2.6, fx - 6.3, cy - 5);
      c.quadraticCurveTo(fx - 9, cy + .7, fx - 13.2, cy + 1.1); c.closePath();
    });
  }

  // O topo do casco ocupa mais área; a aba é uma superfície, não uma linha.
  const shell = () => {
    if (front) {
      c.moveTo(-16.35, cy - 6);
      c.bezierCurveTo(-18, cy - 29.3, 18, cy - 29.3, 16.35, cy - 6);
      c.quadraticCurveTo(0, cy - 2.25, -16.35, cy - 6);
      c.closePath();
      return;
    }
    c.moveTo(-16.35, cy - 5.1);
    c.lineTo(-17.05, cy - 12.2);
    c.quadraticCurveTo(-15.6, cy - 19.7, -8.1, cy - 23.3);
    c.quadraticCurveTo(-2.1, cy - 25.3, 5.5, cy - 23.65);
    c.quadraticCurveTo(14.4, cy - 20.8, 16.6, cy - 12.05);
    c.lineTo(16.55, cy - 6.45);
    c.quadraticCurveTo(.8, cy - 1.8, -16.35, cy - 5.1);
    c.closePath();
  };
  paint(cy - 24, cy - 4, '#626c78', '#35414e', '#242c38', shell, '#394451');
  c.save(); c.beginPath(); shell(); c.clip();
  facet('#78818c86', [[-15.9,-16.2],[-8.1,-22.6],[1,-24],[6.3,-18.8],[-1.7,-13.5],[-9.9,-12.65]], 0, cy);
  facet('#56616ecb', [[-1.7,-13.5],[6.3,-18.8],[13.4,-18.5],[17,-12.25],[13.1,-8.8],[5.05,-7.2]], 0, cy);
  facet('#232b376e', [[-17.45,-14],[-9.9,-12.65],[-1.7,-13.5],[5.05,-7.2],[1.3,-3.95],[-14.3,-3.4]], 0, cy);
  c.restore();
  paint(cy - 10, cy - 1, '#886e59', '#65544e', '#443d46', () => {
    if (front) {
      c.moveTo(-16.3, cy - 8.4);
      c.quadraticCurveTo(0, cy - 4.3, 16.3, cy - 8.4);
      c.quadraticCurveTo(20.3, cy - 7, 18.05, cy - 4.8);
      c.quadraticCurveTo(0, cy + .15, -18.05, cy - 4.8);
      c.quadraticCurveTo(-20.3, cy - 7, -16.3, cy - 8.4);
      c.closePath();
      return;
    }
    c.moveTo(-16.6, cy - 8.1);
    c.quadraticCurveTo(-18.8, cy - 7.5, -18.9, cy - 5.6);
    c.quadraticCurveTo(-14.8, cy - 1.15, -5.25, cy - 1.9);
    c.quadraticCurveTo(6.9, cy - 2.4, side ? 20 : 18.3, cy - 5.25);
    c.quadraticCurveTo(side ? 21.5 : 19.8, cy - 7.9, 16.6, cy - 9.4);
    c.quadraticCurveTo(4, cy - 5.15, -7, cy - 5.35);
    c.quadraticCurveTo(-13.1, cy - 5.55, -16.6, cy - 8.1);
    c.closePath();
  }, '#4d4148');
  facet('#9a806576', front
    ? [[-17,-6.85],[-12.65,-5.6],[-6.25,-4.9],[-5.1,-3.25],[-12.7,-4.05],[-17.5,-5.55]]
    : [[-18.2,-5.7],[-12.9,-3.4],[-5.2,-3.2],[-4,-5.75],[-10.6,-6.35],[-16,-7.65]], 0, cy);
  if (!back) {
    const lx = side ? 12.3 : 0, ly = cy - 13.9;
    ellipse(lx, ly, side ? 4.5 : 5.9, 6.5, '#624236');
    paint(ly - 6, ly + 6, '#f9cd8c', '#c59150', '#9d653c',
      () => c.ellipse(lx + .3, ly - .15, side ? 3.84 : 5.25, 5.65, side ? .14 : 0, 0, Math.PI * 2));
    const g = c.createRadialGradient(lx + .25, ly - 1, .35, lx, ly, 4.25);
    g.addColorStop(0, '#fff2bb'); g.addColorStop(.55, '#ffd78a'); g.addColorStop(1, '#e9994d');
    c.beginPath(); c.ellipse(lx + .38, ly - .2, side ? 2.9 : 4.1, 4.46, side ? .14 : 0, 0, Math.PI * 2); c.fillStyle = g; c.fill();
    ellipse(lx - .1, ly - 1.35, 1.2, 1.45, '#fff9da');
    link(lx - 2.2, cy - 6.45, lx + 1.75, cy - 6.8, .92, '#d6aa72');
    ellipse(-10.4, cy - 10.95, 1.24, 1.35, '#b1845d');
    if (front) ellipse(10.4, cy - 10.95, 1.24, 1.35, '#99734f');
  } else {
    link(-7, cy - 9.7, 6, cy - 9.7, 1.3, '#ba8862');
    ellipse(0, cy - 12.65, 2.5, 1.9, lamp);
  }

  // A pose do braço reutiliza a fase do golpe do jogo; a picareta equipada não muda.
  const px = tx + (side ? 2.8 : 9.4);
  const py = shoulder + 1.4;
  const armA = swing < 0 ? .43 - swing * 2.7 : .43 + swing * 1.04;
  const a = pose.mood === 'cheer' ? 2.68 : armA + (swing ? 0 : sway * .24);
  const ux = px + Math.sin(a) * (side ? 8.2 : 6.45) + reach * .55;
  const uy = py + Math.cos(a) * 8.1;
  const angle = swing < 0 ? .49 + swing * 1.46 : .49 + swing * 1.92;
  if (back) {
    drawPick(c, pick, ux, uy, angle, .75);
    drawArm(px, py, ux, uy, true);
  } else {
    drawArm(px, py, ux, uy, true);
    drawPick(c, pick, ux, uy, angle, .79);
    ellipse(ux - .22, uy - .15, 2.55, 2.7, '#e6ab7d');
    ellipse(ux - .6, uy - .9, 1.32, 1.24, '#efc195');
  }
  c.restore();
}
