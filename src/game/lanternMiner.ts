import type { PickColors } from './legacyArt.ts';
import { drawPick, type Pose } from './miner.ts';

/** Lanterna Viva: adaptação 2D do conceito, nas mesmas poses de 64×64 do explorador. */
export function drawLanternMiner(c: CanvasRenderingContext2D, pick: PickColors, pose: Pose) {
  const side = pose.view === 'side';
  const back = pose.view === 'back';
  const step = (pose.walk ?? 0) * Math.PI * 2;
  const stride = pose.stride ?? 0;
  const swing = pose.swing ?? 0;
  const lean = pose.lean ?? 0;
  const sway = Math.sin(step) * stride;
  const bob = -Math.abs(Math.sin(step)) * stride * 1.3 - (pose.breath ?? 0) * .45;
  const cx = (side ? 2 : 0) + sway * .5 + lean * 1.7;
  const cy = -34 + bob;
  const shoulder = -23 + bob;
  const clay = '#a94c2f', clayLight = '#d1784c';
  const fabric = '#c6a171', hem = '#724b37';
  const leather = '#664a3e', sole = '#342731';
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

  c.save();
  c.translate(32, 59);
  c.lineCap = c.lineJoin = 'round';
  // Luz baixa refletida pela pedra. Não ocupa as casas vizinhas.
  const pool = c.createRadialGradient(0, 0, 0, 0, 0, 1);
  pool.addColorStop(0, back ? '#de9f4926' : '#e2a35b65');
  pool.addColorStop(.52, '#b6723b36');
  pool.addColorStop(1, '#a65e2700');
  c.save(); c.translate(1, .2); c.scale(15.5, 3.7);
  c.fillStyle = pool; c.fillRect(-1, -1, 2, 2); c.restore();
  ellipse(0, -.05, 9.8, 1.85, '#160f17a0');

  // Pernas alternadas com contato de cada sola independente.
  for (const k of [-1, 1]) {
    const t = step + (k < 0 ? Math.PI : 0);
    const footX = (side ? k * 1.9 + Math.sin(t) * stride * 4.6 : k * 5.3 + sway * .3);
    const raised = Math.max(0, Math.cos(t)) * stride * 3;
    const footY = -raised - .7;
    const far = side && k < 0;
    link(k * (side ? 2.2 : 4.1), shoulder + 13, footX, footY - 4, 6.3, far ? '#846450' : fabric);
    paint(footY - 7, footY, far ? '#76574a' : '#9a7357', far ? '#584036' : leather, sole,
      () => c.roundRect(footX - 4.5, footY - 6.9, side ? 10.4 : 9, 7.6, [3.1, 4, 2, 2]), '#352631');
    link(footX - 3, footY - .4, footX + (side ? 4.6 : 3), footY - .4, 1.1, sole);
    if (!far) link(footX - 2.4, footY - 4.5, footX + 2, footY - 4.8, .75, '#bd8d64');
  }

  // Mochila pequena, camisa creme e macacão de lona.
  const tx = side ? .8 + lean : sway * .22;
  if (back || side) paint(shoulder, shoulder + 16, '#9f7558', leather, '#493643',
    () => c.roundRect(tx - (side ? 12.2 : 8.7), shoulder - .5, side ? 10.5 : 17.4, 16.2, 3.8), '#4b363d');
  const drawArm = (x: number, y: number, u: number, v: number, near: boolean) => {
    const ex = x + (u - x) * .62, ey = y + (v - y) * .62;
    link(x, y, ex, ey, near ? 6.8 : 6.1, near ? '#e8cba1' : '#b49470');
    link(ex, ey, u, v, near ? 4.5 : 4, near ? '#e8aa77' : '#bc795d');
    ellipse(u, v, near ? 2.9 : 2.5, near ? 3 : 2.7, near ? '#f5bb83' : '#c48560');
    if (near) ellipse(u - .6, v - .6, 1.45, 1.3, '#ffda9b');
  };
  const freeX = tx - (side ? 3.8 : 10.1);
  const freeEndX = freeX + (side ? -2.4 - sway * 3.9 : -2.4 - sway * 1.2);
  drawArm(freeX, shoulder + 1.7, freeEndX, shoulder + (pose.mood === 'cheer' ? -6 : 9.5 - Math.abs(sway) * 1.5), !side);
  paint(shoulder, shoulder + 14, '#f2d8ae', '#d9bb8d', '#8b654c',
    () => c.roundRect(tx - (side ? 8 : 10), shoulder - 1, side ? 16 : 20, 15.1, [5, 5.3, 3, 3]), '#654a41');
  paint(shoulder + 4, shoulder + 15, '#d2ad75', fabric, hem,
    () => {
      c.moveTo(tx - 5.2, shoulder + 3.8); c.lineTo(tx + 5.2, shoulder + 3.8);
      c.quadraticCurveTo(tx + 5.8, shoulder + 8, tx + 8.8, shoulder + 9);
      c.lineTo(tx + 8.2, shoulder + 14.3); c.quadraticCurveTo(tx, shoulder + 17.2, tx - 8.2, shoulder + 14.3);
      c.lineTo(tx - 8.8, shoulder + 9); c.quadraticCurveTo(tx - 5.4, shoulder + 8, tx - 5.2, shoulder + 3.8); c.closePath();
    });
  for (const k of (side ? [-1] : [-1, 1])) {
    link(tx + 6.6 * k, shoulder - .4, tx + 4.5 * k, shoulder + 6.1, 2, '#a27854');
    ellipse(tx + 4.4 * k, shoulder + 6, .86, .86, '#f0be78');
  }
  if (!back) stroke(.8, '#79523f', () => {
    c.moveTo(tx - 2.8, shoulder + 9); c.quadraticCurveTo(tx - 2, shoulder + 13, tx + 2, shoulder + 12);
    c.lineTo(tx + 3, shoulder + 9);
  });
  if (back) paint(shoulder, shoulder + 15, '#a57a58', leather, '#4f3941',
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
  if (!back) ellipse(tx + (side ? 3.2 : -.2), shoulder + .35, 2.7, 1.65, '#c86443');

  // Cabeça grande e macia, com reflexo quente e faixa de sombra sob a aba.
  const fx = cx + (side ? 2 : .7);
  if (!back) {
    ellipse(cx - 11.9, cy + .3, 4.2, 4.75, '#cf946d');
    ellipse(cx - 12.3, cy + .5, 2.1, 2.65, '#a85d52');
  }
  paint(cy - 11, cy + 13, back ? '#86624f' : '#ffdea5', back ? '#5c3f39' : '#f0b785',
    back ? '#463139' : '#c77e66',
    () => {
      c.moveTo(fx - 13.7, cy - 3.8);
      c.bezierCurveTo(fx - 14.2, cy - 16, fx + 12.7, cy - 18, fx + (side ? 14.4 : 13.1), cy - 3.1);
      c.bezierCurveTo(fx + 16.1, cy + 6.6, fx + 8.8, cy + 12.2, fx - .6, cy + 12.1);
      c.quadraticCurveTo(fx - 13, cy + 10.1, fx - 13.7, cy - 3.8); c.closePath();
    }, back ? '#49333b' : '#a96050');
  if (!back) {
    ellipse(fx - 8.9, cy + 5.6, 3.6, 1.6, '#e6896da0');
    if (!side) ellipse(fx + 9.4, cy + 5.6, 2.65, 1.55, '#e98b70a0');
    const blink = (pose.blink ?? 0) > .4;
    const eyes = side ? [fx + 5.7] : [fx - 5.2, fx + 6.7];
    for (const x of eyes) {
      stroke(1.3, '#7a4a38', () => { c.moveTo(x - 2.35, cy - 3.45); c.quadraticCurveTo(x, cy - 5.2, x + 2.25, cy - 3.65); });
      if (blink) {
        stroke(1.32, '#50333b', () => { c.moveTo(x - 2, cy + 1); c.quadraticCurveTo(x, cy + 2.4, x + 2, cy + .85); });
      } else {
        ellipse(x, cy + 1, 2.55, 3.65, '#fff0c9');
        ellipse(x + .53, cy + .93, 1.93, 2.98, '#482d30');
        ellipse(x, cy - .42, .76, .91, '#fff4d7');
      }
    }
    ellipse(fx + (side ? 10.1 : 2.7), cy + 4.15, 2.15, 1.35, '#db845e');
    ellipse(fx + (side ? 10.2 : 2.7), cy + 3.64, 1.18, .57, '#ffd29b');
    const mx = fx + (side ? 8.5 : 2.4), my = cy + 7.65;
    if (pose.mood === 'cheer' || pose.mood === 'hurt') ellipse(mx, my + .6, 2.5, 1.65, '#803f39');
    else stroke(1.1, '#803f39', () => { c.moveTo(mx - 2.6, my); c.quadraticCurveTo(mx, my + 2.5, mx + 2.7, my - .35); });
    paint(cy - 11, cy - 2, '#976d55', '#644237', '#483139', () => {
      c.moveTo(fx - 14.1, cy - 9.2); c.quadraticCurveTo(fx - 4.3, cy - 14, fx + 12.8, cy - 9.3);
      c.quadraticCurveTo(fx + 11.3, cy - 4, fx + 7.8, cy - 5.6);
      c.quadraticCurveTo(fx + 4, cy - 3.3, fx + 1.6, cy - 5.6);
      c.quadraticCurveTo(fx - .5, cy - 2.2, fx - 3.3, cy - 3.8);
      c.quadraticCurveTo(fx - 5.1, cy - 2.6, fx - 6.3, cy - 5);
      c.quadraticCurveTo(fx - 9, cy + .7, fx - 13.2, cy + 1.1); c.closePath();
    });
  }

  // Casco fosco em berinjela, aba em couro e latão, lâmpada de lente redonda.
  paint(cy - 24.6, cy - 4.9, '#827786', '#514552', '#382e3d', () => {
    c.moveTo(cx - 15.75, cy - 6); c.bezierCurveTo(cx - 16.6, cy - 29, cx + 15.6, cy - 31, cx + 16.4, cy - 6.5);
    c.quadraticCurveTo(cx + 1, cy - 3, cx - 15.75, cy - 6); c.closePath();
  }, '#4c3b4a');
  stroke(.94, '#ada0aa91', () => {
    c.moveTo(cx - 13.5, cy - 13.3); c.quadraticCurveTo(cx - 11.1, cy - 20.4, cx - 4.4, cy - 22.7);
  });
  paint(cy - 9.4, cy - 3, '#b18a63', '#735748', '#493641', () => {
    c.moveTo(cx - 16.4, cy - 8.9); c.quadraticCurveTo(cx + .15, cy - 10.6, cx + (side ? 20.5 : 17.8), cy - 8.2);
    c.quadraticCurveTo(cx + (side ? 22 : 20.3), cy - 4.8, cx + 14.2, cy - 4.9);
    c.quadraticCurveTo(cx - 1, cy - 3.6, cx - 17.2, cy - 4.2);
    c.quadraticCurveTo(cx - 20.2, cy - 6.2, cx - 16.4, cy - 8.9); c.closePath();
  }, '#583e40');
  if (!back) {
    const lx = cx + (side ? 11.5 : 4), ly = cy - 14.7;
    ellipse(lx, ly, side ? 4.5 : 5.9, 6.5, '#624236');
    paint(ly - 6, ly + 6, '#f9cd8c', '#c59150', '#9d653c',
      () => c.ellipse(lx + .3, ly - .15, side ? 3.84 : 5.25, 5.65, side ? .14 : 0, 0, Math.PI * 2));
    const g = c.createRadialGradient(lx + .25, ly - 1, .35, lx, ly, 4.25);
    g.addColorStop(0, '#fff2bb'); g.addColorStop(.55, '#ffd78a'); g.addColorStop(1, '#e9994d');
    c.beginPath(); c.ellipse(lx + .38, ly - .2, side ? 2.9 : 4.1, 4.46, side ? .14 : 0, 0, Math.PI * 2); c.fillStyle = g; c.fill();
    ellipse(lx - .1, ly - 1.35, 1.2, 1.45, '#fff9da');
    link(lx - 2.9, cy - 7.25, lx + 2.2, cy - 7.45, 1.1, '#f9c878');
    ellipse(cx - 10.6, cy - 11.8, 1.24, 1.45, '#b1845d');
  } else {
    link(cx - 7, cy - 10, cx + 6, cy - 10, 1.3, '#ba8862');
    ellipse(cx, cy - 12.65, 2.5, 1.9, lamp);
  }

  // A pose do braço reutiliza a fase do golpe do jogo; a picareta equipada não muda.
  const px = tx + (side ? 2.8 : 9.4);
  const py = shoulder + 1.4;
  const armA = swing < 0 ? .43 - swing * 2.7 : .43 + swing * 1.04;
  const a = pose.mood === 'cheer' ? 2.68 : armA + (swing ? 0 : sway * .24);
  const ux = px + Math.sin(a) * (side ? 8.2 : 6.45);
  const uy = py + Math.cos(a) * 8.1;
  const angle = swing < 0 ? .4 + swing * 1.46 : .4 + swing * 1.92;
  if (back) {
    drawPick(c, pick, ux, uy, angle, .75);
    drawArm(px, py, ux, uy, true);
  } else {
    drawArm(px, py, ux, uy, true);
    drawPick(c, pick, ux, uy, angle, .79);
    ellipse(ux - .22, uy - .15, 2.55, 2.7, '#f1b482');
    ellipse(ux - .6, uy - .9, 1.32, 1.24, '#ffd295');
  }
  c.restore();
}
