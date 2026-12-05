import { Floor, Obj, type Level, type State } from './types.ts';

/**
 * Legenda dos mapas em texto. Cada caractere define piso + objeto.
 *
 *  ' ' vazio   .  terra    #  parede    O  rocha    D  diamante   @  início   E  saída
 *  K  chave    G  portão   |  porta     p  placa    R  raiz       X  obsidiana B  bomba
 *  c  rastejador (→)       q  rastejador (←)
 *  ~  gelo     $  diamante no gelo      %  rocha no gelo
 *  L  lava     ^  espinhos f  solo frágil
 *  >  <  v  a  passagens de mão única (direita, esquerda, baixo, cima)
 *  P  portal   S  interruptor  r  barreira vermelha  b  barreira azul
 *  g  gêiser   h  gêiser alternado
 *  m  cogumelo-mola        C  caixote
 *  =  trilho   V  vagonete no trilho   Z  tábuas no trilho   +  terra no trilho
 *  &  rocha no trilho      *  diamante no trilho   x  z  rastejador no trilho (→ ←)
 *  }  {  y  Y  agulhas (direita, esquerda, baixo, cima)
 *  T  tocha apagada   t  tocha acesa   w  vulto
 *  U  runa da gravidade   o  pedra-pluma
 *  H  mel   Q  rocha grudada no mel   W  vespa subindo   M  vespa descendo
 */
export const LEGEND: Record<string, [number, number]> = {
  ' ': [Floor.NONE, Obj.NONE],
  '@': [Floor.NONE, Obj.NONE],
  '.': [Floor.NONE, Obj.DIRT],
  '#': [Floor.NONE, Obj.WALL],
  O: [Floor.NONE, Obj.ROCK],
  D: [Floor.NONE, Obj.GEM],
  E: [Floor.EXIT, Obj.NONE],
  K: [Floor.NONE, Obj.KEY],
  G: [Floor.NONE, Obj.GATE],
  '|': [Floor.NONE, Obj.DOOR],
  p: [Floor.PLATE, Obj.NONE],
  R: [Floor.NONE, Obj.ROOT],
  X: [Floor.NONE, Obj.OBSIDIAN],
  B: [Floor.NONE, Obj.BOMB],
  c: [Floor.NONE, Obj.CRAWLER_R],
  q: [Floor.NONE, Obj.CRAWLER_L],
  '~': [Floor.ICE, Obj.NONE],
  $: [Floor.ICE, Obj.GEM],
  '%': [Floor.ICE, Obj.ROCK],
  L: [Floor.LAVA, Obj.NONE],
  '^': [Floor.SPIKES, Obj.NONE],
  f: [Floor.FRAGILE, Obj.NONE],
  '>': [Floor.ARROW_R, Obj.NONE],
  '<': [Floor.ARROW_L, Obj.NONE],
  v: [Floor.ARROW_D, Obj.NONE],
  a: [Floor.ARROW_U, Obj.NONE],
  P: [Floor.PORTAL, Obj.NONE],
  S: [Floor.SWITCH, Obj.NONE],
  r: [Floor.RED, Obj.NONE],
  b: [Floor.BLUE, Obj.NONE],
  g: [Floor.GEYSER, Obj.NONE],
  h: [Floor.GEYSER2, Obj.NONE],
  m: [Floor.MUSHROOM, Obj.NONE],
  C: [Floor.NONE, Obj.CRATE],
  '=': [Floor.RAIL, Obj.NONE],
  V: [Floor.RAIL, Obj.CART],
  Z: [Floor.RAIL, Obj.PLANKS],
  '+': [Floor.RAIL, Obj.DIRT],
  '&': [Floor.RAIL, Obj.ROCK],
  '*': [Floor.RAIL, Obj.GEM],
  x: [Floor.RAIL, Obj.CRAWLER_R],
  z: [Floor.RAIL, Obj.CRAWLER_L],
  '}': [Floor.JUNC_R, Obj.NONE],
  '{': [Floor.JUNC_L, Obj.NONE],
  y: [Floor.JUNC_D, Obj.NONE],
  Y: [Floor.JUNC_U, Obj.NONE],
  T: [Floor.NONE, Obj.TORCH],
  t: [Floor.NONE, Obj.TORCH_LIT],
  w: [Floor.NONE, Obj.SHADE],
  U: [Floor.GRAVITY, Obj.NONE],
  o: [Floor.NONE, Obj.FLOAT],
  H: [Floor.HONEY, Obj.NONE],
  Q: [Floor.HONEY, Obj.ROCK],
  W: [Floor.NONE, Obj.WASP_U],
  M: [Floor.NONE, Obj.WASP_D],
};

const REVERSE = new Map<string, string>();
for (const [ch, [f, o]] of Object.entries(LEGEND)) {
  const k = f + ':' + o;
  if (!REVERSE.has(k) && ch !== '@') REVERSE.set(k, ch);
}

export function parseLevel(level: Pick<Level, 'rows' | 'need'>): State {
  const rows = level.rows;
  const h = rows.length;
  const w = Math.max(...rows.map((r) => r.length));
  const n = w * h;
  const floor = new Uint8Array(n);
  const obj = new Uint8Array(n);
  const oid = new Int32Array(n);
  let p = -1;
  let nextId = 1;
  let gems = 0;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const ch = rows[y][x] ?? '#';
      const def = LEGEND[ch];
      if (!def) throw new Error(`Caractere desconhecido "${ch}" em (${x},${y})`);
      const i = y * w + x;
      floor[i] = def[0];
      obj[i] = def[1];
      if (def[1] !== Obj.NONE) oid[i] = nextId++;
      if (def[1] === Obj.GEM) gems++;
      if (ch === '@') p = i;
    }
  }
  if (p < 0) throw new Error('Mapa sem posição inicial (@)');
  return {
    w,
    h,
    floor,
    obj,
    aux: new Uint8Array(n),
    oid,
    nextId,
    p,
    gems: 0,
    need: level.need ?? gems,
    keys: 0,
    turn: 0,
    flip: false,
    grav: false,
    sticky: false,
    dead: null,
    won: false,
    rootHits: 2,
    helmet: 0,
  };
}

export function serialize(s: State): string[] {
  const rows: string[] = [];
  for (let y = 0; y < s.h; y++) {
    let row = '';
    for (let x = 0; x < s.w; x++) {
      const i = y * s.w + x;
      if (i === s.p) {
        row += '@';
        continue;
      }
      let o = s.obj[i];
      if (o === Obj.ROOT1) o = Obj.ROOT;
      row += REVERSE.get(s.floor[i] + ':' + o) ?? REVERSE.get(s.floor[i] + ':0') ?? '#';
    }
    rows.push(row);
  }
  return rows;
}
