import { parseLevel } from './legend.ts';
import { Rng } from './rng.ts';
import { clone, settle, step, type Recorder } from './rules.ts';
import { encodePath, parOf, solve } from './solver.ts';
import type { Dir, GameEvent, Level, RegionId, State } from './types.ts';

/**
 * Gerador de cavernas-puzzle.
 *
 * A caverna é dividida em zonas horizontais separadas por paredes. Cada parede tem uma "trava"
 * (portão, porta com placa, ponte de lava, obsidiana, barreira, portal...) cuja solução fica
 * na zona de cima. Dentro das zonas entram rochas, bolsões vazios, diamentes e as mecânicas
 * da região. Cada candidata é validada pelo solver e pontuada; fica a mais interessante.
 */

export type Lock = 'open' | 'gate' | 'door' | 'lava' | 'obsidian' | 'barrier' | 'portal' | 'oneway' | 'root' | 'geyser' | 'bounce' | 'crate' | 'cart' | 'switchTrack' | 'torch' | 'gravity' | 'float' | 'honey' | 'wasp';
export type Extra =
  | 'roots'
  | 'walls'
  | 'ice'
  | 'fragile'
  | 'crawler'
  | 'lavaPool'
  | 'spikes'
  | 'geysers'
  | 'bombVault'
  | 'blueVault'
  | 'arrows'
  | 'rockDrop'
  | 'mushrooms'
  | 'crates'
  | 'carts'
  | 'torches'
  | 'shades'
  | 'floaters'
  | 'runes'
  | 'honeyPatches'
  | 'honeyShelf'
  | 'wasps';

export interface GenParams {
  region: RegionId;
  w: number;
  h: number;
  zones: number;
  locks: Lock[];
  extras: Extra[];
  rocks: number;
  gems: number;
  pockets: number;
  minLen: number;
}

/** Evento que comprova o uso de cada trava na solução. */
const LOCK_PROOF: Partial<Record<Lock, GameEvent['t']>> = {
  gate: 'gate',
  door: 'door',
  lava: 'sink',
  obsidian: 'boom',
  barrier: 'switch',
  portal: 'teleport',
  bounce: 'bounce',
  crate: 'door',
  cart: 'smash',
  switchTrack: 'rotate',
  torch: 'dissolve',
  gravity: 'gravity',
  float: 'rise',
  honey: 'unstick',
};

type Grid = string[][];

interface Zone {
  top: number;
  bottom: number;
}

function cellsIn(g: Grid, z: Zone, w: number, ok: (c: string, x: number, y: number) => boolean) {
  const out: [number, number][] = [];
  for (let y = z.top; y <= z.bottom; y++) for (let x = 1; x < w - 1; x++) if (ok(g[y][x], x, y)) out.push([x, y]);
  return out;
}

function build(p: GenParams, rng: Rng): { rows: string[]; locks: Lock[] } | null {
  const { w, h } = p;
  const g: Grid = Array.from({ length: h }, (_, y) =>
    Array.from({ length: w }, (_, x) => (x === 0 || y === 0 || x === w - 1 || y === h - 1 ? '#' : '.')),
  );
  const reserved = new Set<string>();
  const res = (x: number, y: number) => reserved.add(x + ',' + y);
  const isRes = (x: number, y: number) => reserved.has(x + ',' + y);

  // Linhas separadoras.
  const inner = h - 2;
  const zonesCount = Math.max(1, Math.min(p.zones, Math.floor((inner + 1) / 3)));
  const seps: number[] = [];
  for (let k = 1; k < zonesCount; k++) {
    const base = Math.round(1 + (inner * k) / zonesCount) - 1 + rng.int(0, 1);
    const y = Math.max(3, Math.min(h - 3, base));
    if (!seps.includes(y) && seps.every((s) => Math.abs(s - y) >= 3)) seps.push(y);
  }
  seps.sort((a, b) => a - b);
  const zones: Zone[] = [];
  let top = 1;
  for (const y of seps) {
    zones.push({ top, bottom: y - 1 });
    top = y + 1;
  }
  zones.push({ top, bottom: h - 2 });

  // Início e saída.
  const sx = rng.int(1, w - 2);
  g[1][sx] = '@';
  res(sx, 1);
  const ex = rng.int(1, w - 2);
  g[h - 1][ex] = 'E';
  g[h - 2][ex] = '.';
  res(ex, h - 2);

  const used: Lock[] = [];
  let portalUsed = false;
  const free = (z: Zone, pred: (c: string, x: number, y: number) => boolean = (c) => c === '.') =>
    rng.shuffle(cellsIn(g, z, w, (c, x, y) => !isRes(x, y) && pred(c, x, y)));

  for (let k = 0; k < seps.length; k++) {
    const y = seps[k];
    const above = zones[k];
    const below = zones[k + 1];
    for (let x = 1; x < w - 1; x++) g[y][x] = '#';
    let lock = p.locks[k % p.locks.length] ?? 'open';
    if (lock === 'portal' && portalUsed) lock = 'gate';
    const gx = rng.int(1, w - 2);
    const zh = above.bottom - above.top + 1;
    res(gx, y);
    switch (lock) {
      case 'open':
        g[y][gx] = '.';
        break;
      case 'root':
        g[y][gx] = 'R';
        break;
      case 'oneway':
        g[y][gx] = 'v';
        break;
      case 'geyser':
        g[y][gx] = rng.pick(['g', 'h']);
        break;
      case 'gate': {
        g[y][gx] = 'G';
        const c = free(above)[0];
        if (!c) return null;
        g[c[1]][c[0]] = 'K';
        res(c[0], c[1]);
        break;
      }
      case 'barrier': {
        g[y][gx] = 'r';
        const c = free(above)[0];
        if (!c) return null;
        g[c[1]][c[0]] = 'S';
        res(c[0], c[1]);
        break;
      }
      case 'portal': {
        portalUsed = true;
        const a = free(above)[0];
        const b = free(below)[0];
        if (!a || !b) return null;
        g[a[1]][a[0]] = 'P';
        g[b[1]][b[0]] = 'P';
        res(a[0], a[1]);
        res(b[0], b[1]);
        break;
      }
      case 'door': {
        g[y][gx] = '|';
        const ry = y - 1;
        const opts: [number, number][] = [];
        for (let px = 1; px < w - 1; px++) {
          for (const s of [1, -1]) {
            const rx = px - s;
            const ux = px - 2 * s;
            if (px === gx || rx === gx || ux < 1 || ux > w - 2 || rx < 1 || rx > w - 2) continue;
            if (isRes(px, ry) || isRes(rx, ry) || isRes(ux, ry)) continue;
            opts.push([px, s]);
          }
        }
        if (!opts.length) return null;
        const [px, s] = rng.pick(opts);
        g[ry][px] = 'p';
        g[ry][px - s] = 'O';
        g[ry][px - 2 * s] = rng.chance(0.5) ? ' ' : '.';
        res(px, ry);
        res(px - s, ry);
        res(px - 2 * s, ry);
        break;
      }
      case 'lava': {
        g[y][gx] = 'L';
        const ry = y - 1;
        const variants: (() => boolean)[] = [
          () => {
            const s = rng.pick([1, -1]);
            const rx = gx - s;
            const ux = gx - 2 * s;
            if (ux < 1 || ux > w - 2 || isRes(rx, ry) || isRes(ux, ry) || isRes(gx, ry)) return false;
            g[ry][gx] = ' ';
            g[ry][rx] = 'O';
            g[ry][ux] = '.';
            res(gx, ry);
            res(rx, ry);
            res(ux, ry);
            return true;
          },
          () => {
            if (zh < 2 || isRes(gx, ry) || isRes(gx, ry - 1)) return false;
            g[ry][gx] = '.';
            g[ry - 1][gx] = 'O';
            res(gx, ry);
            res(gx, ry - 1);
            return true;
          },
        ];
        const order = rng.shuffle([0, 1]);
        if (!variants[order[0]]() && !variants[order[1]]()) return null;
        break;
      }
      case 'bounce': {
        // Espinho na passagem; um cogumelo logo acima lança o explorador por cima dele.
        if (zh < 2 || isRes(gx, y - 1) || isRes(gx, y - 2) || isRes(gx, y + 1)) return null;
        g[y][gx] = '^';
        g[y - 1][gx] = 'm';
        g[y - 2][gx] = rng.chance(0.5) ? '.' : ' ';
        g[y + 1][gx] = '.';
        res(gx, y - 1);
        res(gx, y - 2);
        res(gx, y + 1);
        break;
      }
      case 'crate': {
        // Porta que só abre com um caixote empurrado até a placa.
        g[y][gx] = '|';
        const plates = free(above, (ch, x) => ch === '.' && x !== gx);
        let placed = false;
        for (const [px, py] of plates) {
          const dirs = rng.shuffle([
            [1, 0],
            [-1, 0],
            [0, 1],
            [0, -1],
          ]);
          for (const [dx, dy] of dirs) {
            const k = rng.int(1, 2);
            const cx = px + dx * k;
            const cy = py + dy * k;
            const bx = cx + dx;
            const by = cy + dy;
            const inside = (x: number, yy: number) => x >= 1 && x <= w - 2 && yy >= above.top && yy <= above.bottom;
            if (!inside(cx, cy) || !inside(bx, by) || isRes(cx, cy) || isRes(bx, by)) continue;
            g[py][px] = 'p';
            res(px, py);
            for (let j = 1; j < k; j++) {
              g[py + dy * j][px + dx * j] = ' ';
              res(px + dx * j, py + dy * j);
            }
            g[cy][cx] = 'C';
            res(cx, cy);
            if (g[by][bx] === '#') g[by][bx] = '.';
            res(bx, by);
            placed = true;
            break;
          }
          if (placed) break;
        }
        if (!placed) return null;
        break;
      }
      case 'torch': {
        // Um vulto vigia a passagem; a tocha ao lado (na parede) desfaz ele quando acesa.
        const side = rng.pick([1, -1].filter((sd) => gx + sd >= 1 && gx + sd <= w - 2 && !isRes(gx + sd, y)));
        if (side === undefined) return null;
        g[y][gx] = 'w';
        g[y][gx + side] = 'T';
        res(gx + side, y);
        break;
      }
      case 'gravity': {
        // Rocha entalada na passagem, apoiada na terra de baixo: só sai se cair para cima.
        // A runa fica na zona de cima.
        if (isRes(gx, y - 1) || isRes(gx, y + 1)) return null;
        g[y][gx] = 'O';
        g[y - 1][gx] = ' ';
        g[y + 1][gx] = '.';
        res(gx, y - 1);
        res(gx, y + 1);
        const c = free(above, (ch, x) => ch === '.' && x !== gx)[0];
        if (!c) return null;
        g[c[1]][c[0]] = 'U';
        res(c[0], c[1]);
        break;
      }
      case 'float': {
        // Porta cuja placa fica no teto da zona: a pedra-pluma, presa embaixo de um pouco de terra,
        // sobe até ela quando o explorador cava o caminho.
        if (zh < 3) return null;
        g[y][gx] = '|';
        const cols = rng.shuffle([...Array(w - 2).keys()].map((k) => k + 1)).filter((x) => x !== gx);
        let placed = false;
        for (const px of cols) {
          const t = above.top;
          const k = zh >= 4 && rng.chance(0.5) ? 2 : 1;
          if ([0, 1, 2, 3].slice(0, k + 2).some((j) => isRes(px, t + j))) continue;
          if (t + k + 1 > above.bottom) continue;
          g[t][px] = 'p';
          for (let j = 1; j <= k; j++) g[t + j][px] = '.';
          g[t + k + 1][px] = 'o';
          for (let j = 0; j <= k + 1; j++) res(px, t + j);
          placed = true;
          break;
        }
        if (!placed) return null;
        break;
      }
      case 'honey': {
        // Passagem coberta de mel: atravessar gasta um gesto preso (com vespa por perto, perigoso).
        g[y][gx] = 'H';
        if (!isRes(gx, y + 1) && y + 1 <= below.bottom) {
          g[y + 1][gx] = '.';
          res(gx, y + 1);
        }
        break;
      }
      case 'wasp': {
        // Uma vespa patrulha a coluna da passagem (de cima a baixo). Passe no tempo certo
        // ou derrube a rocha guardada em cima da coluna para esmagá-la.
        const col = [y - 2, y - 1, y, y + 1, y + 2].filter((yy) => yy >= above.top && yy <= below.bottom);
        if (col.some((yy) => yy !== y && isRes(gx, yy))) return null;
        for (const yy of col) {
          g[yy][gx] = ' ';
          res(gx, yy);
        }
        const wy = rng.pick(col.filter((yy) => yy !== y));
        g[wy][gx] = rng.pick(['W', 'M']);
        const top = col[0];
        if (top - 2 >= above.top && !isRes(gx, top - 1) && !isRes(gx, top - 2) && rng.chance(0.6)) {
          g[top - 1][gx] = '.';
          g[top - 2][gx] = 'O';
          res(gx, top - 1);
          res(gx, top - 2);
        }
        break;
      }
      case 'cart':
      case 'switchTrack': {
        // Tábuas na passagem: só o vagonete arrebenta. Ele vem pelo trilho da linha de cima
        // e vira para baixo numa agulha. Na 'switchTrack' a agulha começa apontando errado
        // (e uma parede em cima impede empurrar o vagonete direto para baixo).
        const ry = y - 1;
        const turnLock = lock === 'switchTrack';
        const fits = (x: number, yy: number) => x >= 1 && x <= w - 2 && yy >= above.top && yy <= above.bottom && !isRes(x, yy);
        const below2 = (x: number) => {
          for (let j = 1; j <= 2; j++) {
            const yy = y + j;
            if (yy > below.bottom || isRes(x, yy)) break;
            g[yy][x] = '=';
            res(x, yy);
          }
        };
        // Variante vertical (só 'cart'): vagonete em cima, trilho descendo até as tábuas.
        if (!turnLock && zh >= 3 && rng.chance(0.35) && fits(gx, ry) && fits(gx, ry - 1) && fits(gx, ry - 2)) {
          g[y][gx] = 'Z';
          g[ry][gx] = '=';
          g[ry - 1][gx] = 'V';
          if (g[ry - 2][gx] === '#') g[ry - 2][gx] = '.';
          res(gx, ry);
          res(gx, ry - 1);
          res(gx, ry - 2);
          below2(gx);
          break;
        }
        const opts: [number, number][] = [];
        for (const sd of [1, -1])
          for (const k of [2, 3]) {
            const cx = gx + sd * k;
            const px = gx + sd * (k + 1);
            const ex2 = gx - sd;
            if (!fits(gx, ry) || px < 1 || px > w - 2 || isRes(px, ry) || ex2 < 1 || ex2 > w - 2 || isRes(ex2, ry)) continue;
            let ok = true;
            for (let j = 1; j <= k; j++) if (!fits(gx + sd * j, ry)) ok = false;
            if (turnLock && ry - 1 >= above.top && isRes(gx, ry - 1)) ok = false;
            if (ok && cx >= 1 && cx <= w - 2) opts.push([sd, k]);
          }
        if (!opts.length) return null;
        const [sd, k] = rng.pick(opts);
        g[y][gx] = 'Z';
        const away = -sd > 0 ? '}' : '{';
        g[ry][gx] = turnLock ? rng.pick(['Y', away]) : 'y';
        res(gx, ry);
        for (let j = 1; j < k; j++) {
          g[ry][gx + sd * j] = '=';
          res(gx + sd * j, ry);
        }
        g[ry][gx + sd * k] = 'V';
        res(gx + sd * k, ry);
        const px = gx + sd * (k + 1);
        if (g[ry][px] === '#') g[ry][px] = '.';
        res(px, ry);
        // Trilho de escape do outro lado, para tirar o vagonete de cima da agulha.
        g[ry][gx - sd] = '=';
        res(gx - sd, ry);
        if (turnLock && ry - 1 >= above.top) {
          g[ry - 1][gx] = '#';
          res(gx, ry - 1);
        }
        below2(gx);
        break;
      }
      case 'obsidian': {
        g[y][gx] = 'X';
        if (gx - 1 >= 1 && rng.chance(0.5)) g[y][gx - 1] = 'X';
        if (gx + 1 <= w - 2 && rng.chance(0.5)) g[y][gx + 1] = 'X';
        const bx = Math.max(1, Math.min(w - 2, gx + rng.int(-1, 1)));
        if (isRes(bx, y - 1)) return null;
        g[y - 1][bx] = 'B';
        res(bx, y - 1);
        break;
      }
    }
    used.push(lock);
  }

  // Conteúdo das zonas.
  const gemsPerZone = zones.map(() => 0);
  for (let i = 0; i < p.gems; i++) gemsPerZone[i < zones.length ? zones.length - 1 - i : rng.int(0, zones.length - 1)]++;

  const extraZone = new Map(p.extras.map((e) => [e, rng.int(0, zones.length - 1)] as const));
  zones.forEach((z, zi) => {
    // Bolsões vazios (espaço para rochas caírem).
    for (let k = 0; k < p.pockets; k++) {
      const c = free(z)[0];
      if (!c) break;
      let [x, y] = c;
      const len = rng.int(1, 4);
      for (let j = 0; j < len; j++) {
        if (g[y][x] === '.' && !isRes(x, y)) g[y][x] = ' ';
        const d = rng.int(0, 3);
        x = Math.max(1, Math.min(w - 2, x + [0, 1, 0, -1][d]));
        y = Math.max(z.top, Math.min(z.bottom, y + [-1, 0, 1, 0][d]));
      }
    }
    for (const extra of p.extras) {
      if (extra === 'rockDrop' ? rng.chance(0.6) : extraZone.get(extra) === zi) applyExtra(extra, z, zi);
    }
    for (let k = 0; k < Math.ceil(p.rocks / zones.length); k++) {
      const c = free(z, (ch, _x, y) => (ch === '.' || ch === ' ') && y < z.bottom + (zi === zones.length - 1 ? 0 : 1))[0];
      if (c) g[c[1]][c[0]] = 'O';
    }
    for (let k = 0; k < gemsPerZone[zi]; k++) {
      const c = free(z, (ch) => ch === '.' || ch === ' ')[0];
      if (c) {
        g[c[1]][c[0]] = 'D';
        res(c[0], c[1]);
      }
    }
  });

  function applyExtra(extra: Extra, z: Zone, zi: number) {
    const zh = z.bottom - z.top + 1;
    switch (extra) {
      case 'roots':
        for (const c of free(z).slice(0, rng.int(1, 2))) g[c[1]][c[0]] = 'R';
        break;
      case 'walls':
        for (const c of free(z).slice(0, rng.int(1, 2))) g[c[1]][c[0]] = '#';
        break;
      case 'rockDrop': {
        // Rocha (ou pilha de rochas) sobre um diamante.
        const c = free(z, (ch, x, y) => ch === '.' && y + 1 <= z.bottom && !isRes(x, y + 1) && g[y + 1][x] === '.')[0];
        if (c) {
          g[c[1]][c[0]] = 'O';
          g[c[1] + 1][c[0]] = 'D';
          res(c[0], c[1]);
          res(c[0], c[1] + 1);
          // Pilha de duas rochas: pegar o diamante por baixo dela é fatal.
          const up = c[1] - 1;
          if (up >= z.top && !isRes(c[0], up) && '. '.includes(g[up][c[0]]) && rng.chance(0.65)) {
            g[up][c[0]] = 'O';
            res(c[0], up);
          }
        }
        break;
      }
      case 'ice': {
        const y = rng.int(z.top, z.bottom);
        const len = rng.int(3, w - 2);
        const x0 = rng.int(1, w - 1 - len);
        for (let x = x0; x < x0 + len; x++) if (!isRes(x, y) && '. '.includes(g[y][x])) g[y][x] = '~';
        if (zh >= 2 && rng.chance(0.6)) {
          const y2 = y === z.bottom ? y - 1 : y + 1;
          for (let x = x0; x < x0 + len; x++) if (!isRes(x, y2) && '. '.includes(g[y2][x])) g[y2][x] = '~';
        }
        const ice = free(z, (ch) => ch === '~');
        if (ice[0]) {
          g[ice[0][1]][ice[0][0]] = '$';
          res(ice[0][0], ice[0][1]);
        }
        if (ice[1] && rng.chance(0.5)) g[ice[1][1]][ice[1][0]] = '%';
        break;
      }
      case 'fragile': {
        const y = rng.int(z.top, z.bottom);
        const len = rng.int(2, 4);
        const x0 = rng.int(1, Math.max(1, w - 1 - len));
        for (let x = x0; x < x0 + len && x < w - 1; x++) if (!isRes(x, y) && '. '.includes(g[y][x])) g[y][x] = 'f';
        break;
      }
      case 'crawler': {
        if (zh < 2) break;
        const y = rng.int(z.top + 1, z.bottom);
        const len = rng.int(3, w - 2);
        const x0 = rng.int(1, w - 1 - len);
        for (let x = x0; x < x0 + len; x++) if (!isRes(x, y)) g[y][x] = ' ';
        const cx = rng.int(x0, x0 + len - 1);
        g[y][cx] = rng.pick(['c', 'q']);
        res(cx, y);
        // Uma rocha acima do corredor permite esmagar o rastejador (vira diamante).
        const rx = rng.int(x0, x0 + len - 1);
        if (y - 1 >= z.top && !isRes(rx, y - 1)) {
          g[y - 1][rx] = 'O';
          res(rx, y - 1);
        }
        break;
      }
      case 'lavaPool': {
        const c = free(z, (ch, x, y) => ch === '.' && y === z.bottom && x !== ex)[0];
        if (c) {
          g[c[1]][c[0]] = 'L';
          res(c[0], c[1]);
          if (c[1] - 1 >= z.top && !isRes(c[0], c[1] - 1)) g[c[1] - 1][c[0]] = rng.chance(0.5) ? 'O' : '.';
        }
        break;
      }
      case 'spikes':
        for (const c of free(z).slice(0, rng.int(1, 2))) g[c[1]][c[0]] = '^';
        break;
      case 'geysers': {
        const y = rng.int(z.top, z.bottom);
        const x0 = rng.int(1, Math.max(1, w - 4));
        for (let x = x0; x < Math.min(w - 1, x0 + 3); x++) if (!isRes(x, y)) g[y][x] = (x + y) % 2 ? 'g' : 'h';
        break;
      }
      case 'bombVault': {
        // Diamante cercado de obsidiana com uma bomba ao lado.
        const c = free(z, (ch, x, y) => ch === '.' && x > 1 && x < w - 2 && y > z.top - 1)[0];
        if (!c) break;
        const [x, y] = c;
        g[y][x] = 'D';
        res(x, y);
        for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
          const nx = x + dx;
          const ny = y + dy;
          if (ny >= z.top && ny <= z.bottom && !isRes(nx, ny)) {
            g[ny][nx] = 'X';
            res(nx, ny);
          }
        }
        const b = free(z, (ch, bx, by) => ch === '.' && Math.abs(bx - x) <= 1 && Math.abs(by - y) <= 1)[0];
        if (b) {
          g[b[1]][b[0]] = 'B';
          res(b[0], b[1]);
        }
        gemsPerZone[zi] = Math.max(0, gemsPerZone[zi] - 1);
        break;
      }
      case 'blueVault': {
        const c = free(z, (ch, x) => ch === '.' && x > 1 && x < w - 2)[0];
        if (!c) break;
        const [x, y] = c;
        g[y][x] = 'D';
        res(x, y);
        for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
          const nx = x + dx;
          const ny = y + dy;
          if (ny >= z.top && ny <= z.bottom && !isRes(nx, ny) && g[ny][nx] !== '#') {
            g[ny][nx] = 'b';
            res(nx, ny);
          }
        }
        const s = free(z)[0];
        if (s) {
          g[s[1]][s[0]] = 'S';
          res(s[0], s[1]);
        }
        gemsPerZone[zi] = Math.max(0, gemsPerZone[zi] - 1);
        break;
      }
      case 'arrows': {
        const c = free(z)[0];
        if (c) g[c[1]][c[0]] = rng.pick(['>', '<', 'v']);
        break;
      }
      case 'mushrooms': {
        // Cogumelo diante de um obstáculo, com o pouso livre: m ^ .  (ou com lava/rocha no meio).
        for (let n = 0; n < rng.int(1, 2); n++) {
          const opts = free(z, (ch, x, y) => {
            if (ch !== '.' && ch !== ' ') return false;
            for (const dx of [1, -1]) {
              const mx = x + dx;
              const lx = x + 2 * dx;
              if (lx < 1 || lx > w - 2 || isRes(mx, y) || isRes(lx, y)) continue;
              return true;
            }
            return false;
          });
          const c = opts[0];
          if (!c) break;
          const [x, y] = c;
          const dx = x + 2 <= w - 2 && !isRes(x + 1, y) && !isRes(x + 2, y) ? 1 : -1;
          g[y][x] = 'm';
          g[y][x + dx] = rng.pick(['^', '^', 'O', zi === 0 ? '^' : 'L']);
          if (g[y][x + 2 * dx] === '#') g[y][x + 2 * dx] = '.';
          res(x, y);
          res(x + dx, y);
          res(x + 2 * dx, y);
        }
        break;
      }
      case 'crates':
        for (const c of free(z).slice(0, rng.int(1, 2))) {
          g[c[1]][c[0]] = 'C';
          res(c[0], c[1]);
        }
        break;
      case 'torches':
        // Tochas apagadas espalhadas: luz para enxergar no escuro e abrigo contra vultos.
        for (const c of free(z).slice(0, rng.int(1, 2))) {
          g[c[1]][c[0]] = 'T';
          res(c[0], c[1]);
        }
        break;
      case 'shades': {
        // Um vulto preso na terra (só sai quando o explorador abrir caminho até ele),
        // às vezes com uma tocha perto para desfazê-lo.
        const c = free(z)[0];
        if (!c) break;
        g[c[1]][c[0]] = 'w';
        res(c[0], c[1]);
        if (rng.chance(0.6)) {
          const near = free(z).find(([x, yy]) => Math.abs(x - c[0]) + Math.abs(yy - c[1]) === 2);
          if (near) {
            g[near[1]][near[0]] = 'T';
            res(near[0], near[1]);
          }
        }
        break;
      }
      case 'floaters': {
        // Pedra-pluma embaixo de um diamante (o espelho da 'rockDrop'). Com duas empilhadas,
        // pegar o diamante descendo por cima delas é fatal.
        const c = free(z, (ch, x, y) => ch === '.' && y - 1 >= z.top && !isRes(x, y - 1) && g[y - 1][x] === '.')[0];
        if (c) {
          g[c[1]][c[0]] = 'o';
          g[c[1] - 1][c[0]] = 'D';
          res(c[0], c[1]);
          res(c[0], c[1] - 1);
          const dn = c[1] + 1;
          if (dn <= z.bottom && !isRes(c[0], dn) && '. '.includes(g[dn][c[0]]) && rng.chance(0.5)) {
            g[dn][c[0]] = 'o';
            res(c[0], dn);
          }
        }
        break;
      }
      case 'runes': {
        const c = free(z)[0];
        if (c) {
          g[c[1]][c[0]] = 'U';
          res(c[0], c[1]);
        }
        break;
      }
      case 'honeyPatches':
        // Manchas de mel no caminho: cada uma prende o explorador por um gesto.
        for (const c of free(z, (ch) => ch === '.' || ch === ' ').slice(0, rng.int(1, 3))) {
          g[c[1]][c[0]] = 'H';
          res(c[0], c[1]);
        }
        break;
      case 'honeyShelf': {
        // Rocha grudada num favo de mel, no ar, sobre um diamante: dá para pegar por baixo.
        // Empurrada para fora do mel, ela despenca.
        const c = free(z, (ch, x, y) => ch === '.' && y + 2 <= z.bottom && !isRes(x, y + 1) && !isRes(x, y + 2))[0];
        if (c) {
          const [x, y] = c;
          g[y][x] = 'Q';
          g[y + 1][x] = ' ';
          g[y + 2][x] = 'D';
          res(x, y);
          res(x, y + 1);
          res(x, y + 2);
        }
        break;
      }
      case 'wasps': {
        // Coluna aberta com uma vespa; às vezes um favo de mel na ponta de baixo (prende a vespa)
        // ou uma rocha guardada em cima (cave a terra para ela cair).
        for (let tries = 0; tries < 10; tries++) {
          const len = Math.min(zh, rng.int(3, 5));
          if (len < 3) break;
          const x = rng.int(1, w - 2);
          const y0 = rng.int(z.top, z.bottom - len + 1);
          let ok = true;
          for (let j = 0; j < len; j++) if (isRes(x, y0 + j)) ok = false;
          if (!ok) continue;
          for (let j = 0; j < len; j++) {
            g[y0 + j][x] = ' ';
            res(x, y0 + j);
          }
          g[y0 + rng.int(0, len - 2)][x] = rng.pick(['W', 'M']);
          const kind = rng.pick(['honey', 'rock', 'plain']);
          if (kind === 'honey') g[y0 + len - 1][x] = 'H';
          else if (kind === 'rock' && y0 - 2 >= z.top && !isRes(x, y0 - 1) && !isRes(x, y0 - 2)) {
            g[y0 - 1][x] = '.';
            g[y0 - 2][x] = 'O';
            res(x, y0 - 1);
            res(x, y0 - 2);
          }
          break;
        }
        break;
      }
      case 'carts': {
        // Um trecho de trilho com vagonete. Na outra ponta: terra segurando uma rocha
        // (derrubar de longe), um rastejador no trilho (atropelar) ou nada.
        for (let tries = 0; tries < 12; tries++) {
          const yy = rng.int(z.top, z.bottom);
          const len = rng.int(3, Math.min(5, w - 3));
          const x0 = rng.int(1, w - 1 - len);
          let ok = true;
          for (let x = x0; x < x0 + len; x++) if (isRes(x, yy) || !'. '.includes(g[yy][x])) ok = false;
          if (!ok) continue;
          const left = rng.chance(0.5);
          const cx = left ? x0 : x0 + len - 1;
          const far = left ? x0 + len - 1 : x0;
          for (let x = x0; x < x0 + len; x++) {
            g[yy][x] = '=';
            res(x, yy);
          }
          g[yy][cx] = 'V';
          const kind = rng.pick(['drop', 'drop', 'crawler', 'plain']);
          if (kind === 'drop' && yy - 1 >= z.top && !isRes(far, yy - 1)) {
            g[yy][far] = '+';
            g[yy - 1][far] = 'O';
            res(far, yy - 1);
          } else if (kind === 'crawler') {
            const mx = Math.round((cx + far) / 2);
            if (mx !== cx) g[yy][mx] = rng.pick(['x', 'z']);
          }
          break;
        }
        break;
      }
    }
  }

  return { rows: g.map((r) => r.join('')), locks: used };
}

export interface Candidate {
  level: Level;
  score: number;
  len: number;
  mechanics: string[];
}

/** Repete a solução registrando eventos para saber quais mecânicas ela usa. */
export function solutionEvents(start: State, path: Dir[]): Set<GameEvent['t']> {
  const out = new Set<GameEvent['t']>();
  let s: State | null = start;
  for (const d of path) {
    const rec: Recorder = { events: [], frames: [] };
    s = step(s!, d, rec);
    if (!s) break;
    for (const e of rec.events) out.add(e.t);
  }
  return out;
}

/** Conta "armadilhas": desvios da rota que tornam a caverna impossível (sinal de tensão de puzzle). */
export function countTraps(start: State, path: Dir[], budget = 1500): number {
  let traps = 0;
  let s: State | null = start;
  for (let i = 0; i < path.length && s; i++) {
    for (const d of [0, 1, 2, 3] as Dir[]) {
      if (d === path[i]) continue;
      const alt = step(s, d);
      if (!alt || alt.dead) continue;
      const r = solve(alt, { maxNodes: budget, weight: 2 });
      if (!r.path && !r.exhausted) traps++;
    }
    s = step(s, path[i]);
  }
  return traps;
}

export function generate(
  params: GenParams,
  seed: number,
  opts: { attempts?: number; maxNodes?: number; traps?: boolean; goodEnough?: number; id?: string; name?: string } = {},
): Candidate | null {
  const rng = new Rng(seed);
  const attempts = opts.attempts ?? 24;
  const pool: (Candidate & { start: State; path: Dir[] })[] = [];
  for (let a = 0; a < attempts; a++) {
    const built = build(params, rng);
    if (!built) continue;
    let start: State;
    try {
      start = settle(parseLevel({ rows: built.rows }));
    } catch {
      continue;
    }
    if (start.dead || start.need === 0) continue;
    const r = solve(clone(start), { maxNodes: opts.maxNodes ?? 30000, weight: 1.6 });
    if (!r.path) continue;
    const path = r.path;
    if (path.length < params.minLen) continue;
    const ev = solutionEvents(start, path);
    // Cada trava precisa ter sido usada de fato.
    if (built.locks.some((l) => LOCK_PROOF[l] && !ev.has(LOCK_PROOF[l]!))) continue;
    // Mina Abandonada: toda caverna usa o vagonete de verdade.
    if (params.region === 'mine' && !ev.has('roll') && !ev.has('smash')) continue;
    // Covil das Sombras: toda caverna faz acender pelo menos uma tocha.
    if (params.region === 'shadow' && !ev.has('light')) continue;
    // Ruínas Invertidas: toda caverna inverte a gravidade pelo menos uma vez.
    if (params.region === 'ruins' && !ev.has('gravity')) continue;
    // Colmeia de Âmbar: toda caverna faz o explorador grudar no mel pelo menos uma vez.
    if (params.region === 'hive' && !ev.has('unstick')) continue;
    const mech = ['push', 'fall', 'gate', 'door', 'sink', 'boom', 'switch', 'teleport', 'slide', 'squash', 'crack', 'hit', 'lit', 'bounce', 'burn', 'roll', 'smash', 'turn', 'rotate', 'light', 'dissolve', 'gravity', 'rise', 'unstick', 'glue'].filter((m) =>
      ev.has(m as GameEvent['t']),
    );
    const score = Math.min(path.length, 70) + mech.length * 5 + (ev.has('squash') ? 6 : 0);
    pool.push({
      level: {
        id: opts.id ?? `gen-${seed}`,
        region: params.region,
        name: opts.name ?? 'Caverna',
        w: params.w,
        h: params.h,
        rows: built.rows,
        par: parOf(path),
        solution: encodePath(path),
      },
      score,
      len: path.length,
      mechanics: mech,
      start,
      path,
    });
    if (opts.goodEnough && score >= opts.goodEnough) break;
  }
  if (!pool.length) return null;
  pool.sort((a, b) => b.score - a.score);
  if (opts.traps) {
    // Só as melhores passam pela análise de armadilhas (cara).
    for (const c of pool.slice(0, 3)) c.score += Math.min(30, countTraps(c.start, c.path)) * 2;
    pool.sort((a, b) => b.score - a.score);
  }
  const { level, score, len, mechanics } = pool[0];
  return { level, score, len, mechanics };
}
