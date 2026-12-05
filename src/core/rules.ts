import { DX, DY, Floor, Obj, ROLE, WAIT, type DeathReason, type Dir, type GameEvent, type State } from './types.ts';

/**
 * Regras do jogo. Tudo é por turnos e determinístico: o mesmo código roda na partida,
 * no gerador de fases e no solver que garante que toda caverna tem solução.
 *
 * Ordem de um turno:
 *  1. ação do explorador (andar, cavar, empurrar, golpear raiz, acender bomba, esperar)
 *  2. deslizes no gelo, portais, interruptores
 *  3. gravidade (rocha em queda ou pilha de 2+ rochas esmaga quem estiver embaixo)
 *  4. rastejadores andam
 *  5. bombas acesas contam o pavio e explodem
 *  6. o turno avança: gêiseres entram em erupção
 */

export interface Recorder {
  events: GameEvent[];
  frames: State[];
}

export function clone(s: State): State {
  return {
    ...s,
    floor: s.floor.slice(),
    obj: s.obj.slice(),
    aux: s.aux.slice(),
    oid: s.oid.slice(),
  };
}

export const isCrawler = (o: number) => o === Obj.CRAWLER_R || o === Obj.CRAWLER_L;
/** Colmeia de Âmbar: vespa (subindo ou descendo). */
export const isWasp = (o: number) => o === Obj.WASP_U || o === Obj.WASP_D;
/** Bichos que matam ao encostar e podem ser esmagados (rastejadores, vespas e vultos). */
export const isCreature = (o: number) => isCrawler(o) || isWasp(o) || o === Obj.SHADE;
/** Como cada bicho mata quem encosta nele. */
const killBy = (o: number): DeathReason => (o === Obj.SHADE ? 'shade' : isWasp(o) ? 'sting' : 'crawler');

/** Alcance da luz de uma tocha acesa (casas, contando na horizontal + vertical). */
export const TORCH_RADIUS = 2;

/** Casas iluminadas pelas tochas acesas (1 = luz). */
export function lightMap(s: State): Uint8Array {
  const out = new Uint8Array(s.obj.length);
  for (let i = 0; i < s.obj.length; i++) {
    if (s.obj[i] !== Obj.TORCH_LIT) continue;
    const x = i % s.w;
    const y = Math.floor(i / s.w);
    for (let dy = -TORCH_RADIUS; dy <= TORCH_RADIUS; dy++)
      for (let dx = -TORCH_RADIUS; dx <= TORCH_RADIUS; dx++) {
        if (Math.abs(dx) + Math.abs(dy) > TORCH_RADIUS) continue;
        const xx = x + dx;
        const yy = y + dy;
        if (xx >= 0 && yy >= 0 && xx < s.w && yy < s.h) out[yy * s.w + xx] = 1;
      }
  }
  return out;
}
/** Ruínas Invertidas: objetos que caem (rocha e pedra-pluma). */
export const isHeavy = (o: number) => o === Obj.ROCK || o === Obj.FLOAT;
/** Para onde um objeto pesado cai: +1 = para baixo, -1 = para cima, 0 = não cai. */
export function fallSign(s: State, o: number): number {
  if (o === Obj.ROCK) return s.grav ? -1 : 1;
  if (o === Obj.FLOAT) return s.grav ? 1 : -1;
  return 0;
}

export const isGeyser = (f: number) => f === Floor.GEYSER || f === Floor.GEYSER2;
export const exitOpen = (s: State) => s.gems >= s.need;

/** Fase do gêiser (0 dormente, 1 dormente, 2 aviso, 3 erupção). */
export function geyserPhase(f: number, turn: number): number {
  return (turn + (f === Floor.GEYSER2 ? 2 : 0)) % 4;
}

export function barrierUp(s: State, i: number): boolean {
  const f = s.floor[i];
  return (f === Floor.RED && !s.flip) || (f === Floor.BLUE && s.flip);
}

/** A porta abre com rocha em todas as placas. No Modo Juntos, um explorador em pé também aperta a placa. */
export function doorsOpen(s: State): boolean {
  let plates = 0;
  for (let i = 0; i < s.floor.length; i++) {
    if (s.floor[i] === Floor.PLATE) {
      plates++;
      const pressed = isHeavy(s.obj[i]) || s.obj[i] === Obj.CRATE || (s.p2 !== undefined && (i === s.p || i === s.p2));
      if (!pressed) return false;
    }
  }
  return plates > 0;
}

/** Modo Juntos: os dois exploradores estão na saída? */
export const bothOnExit = (s: State) => s.p2 !== undefined && s.floor[s.p] === Floor.EXIT && s.floor[s.p2] === Floor.EXIT;

/** O nível tem algo que muda com o tempo (esperar faz sentido)? */
export function isTimed(s: State): boolean {
  for (let i = 0; i < s.floor.length; i++) {
    if (isGeyser(s.floor[i]) || isCreature(s.obj[i]) || s.obj[i] === Obj.BOMB) return true;
  }
  return false;
}

function arrowAllows(f: number, d: Dir): boolean {
  if (f === Floor.ARROW_R) return d === 1;
  if (f === Floor.ARROW_L) return d === 3;
  if (f === Floor.ARROW_D) return d === 2;
  if (f === Floor.ARROW_U) return d === 0;
  return true;
}

function neighbor(s: State, i: number, d: Dir): number {
  const x = (i % s.w) + DX[d];
  const y = Math.floor(i / s.w) + DY[d];
  if (x < 0 || y < 0 || x >= s.w || y >= s.h) return -1;
  return y * s.w + x;
}

/** Mina: o vagonete só anda em trilho (reto ou agulha). */
export const isRail = (f: number) => f === Floor.RAIL || (f >= Floor.JUNC_R && f <= Floor.JUNC_U);
export const isJunction = (f: number) => f >= Floor.JUNC_R && f <= Floor.JUNC_U;
/** Direção da seta da agulha (direita, baixo, esquerda, cima). */
export const junctionDir = (f: number): Dir => ((f - Floor.JUNC_R + 1) % 4) as Dir;
/** A agulha gira um quarto de volta no sentido horário. */
const rotateJunction = (f: number) => Floor.JUNC_R + ((f - Floor.JUNC_R + 1) % 4);

function rockCanEnter(s: State, i: number): boolean {
  if (i < 0 || i === s.p || i === s.p2) return false;
  if (s.obj[i] !== Obj.NONE) return false;
  if (barrierUp(s, i)) return false;
  return s.floor[i] !== Floor.EXIT;
}

function crawlerCanEnter(s: State, i: number): boolean {
  if (i < 0 || s.obj[i] !== Obj.NONE || barrierUp(s, i)) return false;
  const f = s.floor[i];
  return f !== Floor.LAVA && f !== Floor.SPIKES && f !== Floor.EXIT;
}

function moveObj(s: State, a: number, b: number) {
  s.obj[b] = s.obj[a];
  s.oid[b] = s.oid[a];
  s.aux[b] = s.aux[a];
  s.obj[a] = Obj.NONE;
  s.oid[a] = 0;
  s.aux[a] = 0;
}

function clearObj(s: State, i: number) {
  s.obj[i] = Obj.NONE;
  s.oid[i] = 0;
  s.aux[i] = 0;
}

function spawn(s: State, i: number, o: number) {
  s.obj[i] = o;
  s.oid[i] = s.nextId++;
  s.aux[i] = 0;
}

function die(s: State, why: DeathReason, rec?: Recorder, at = s.p) {
  if (s.dead) return;
  s.dead = why;
  rec?.events.push({ t: 'death', a: at, why });
}

const snap = (s: State, rec?: Recorder) => {
  if (rec) rec.frames.push(clone(s));
};

/** Efeitos de pisar numa célula (lava, espinhos, saída, portal, interruptor). Retorna true se o movimento acabou. */
function landOn(s: State, i: number, rec?: Recorder): boolean {
  const f = s.floor[i];
  const o = s.obj[i];
  if (o === Obj.GEM) {
    s.gems++;
    clearObj(s, i);
    rec?.events.push({ t: 'gem', a: i });
  } else if (o === Obj.KEY) {
    s.keys++;
    clearObj(s, i);
    rec?.events.push({ t: 'key', a: i });
  } else if (o === Obj.DIRT) {
    clearObj(s, i);
    rec?.events.push({ t: 'dig', a: i });
  }
  if (f === Floor.LAVA && s.role !== ROLE.FIRE) {
    die(s, 'lava', rec);
    return true;
  }
  if (f === Floor.SPIKES) {
    die(s, 'spikes', rec);
    return true;
  }
  if (f === Floor.EXIT) {
    // Modo Juntos: só vence quando os dois estiverem na saída.
    if (s.p2 !== undefined && !bothOnExit(s)) {
      rec?.events.push({ t: 'wait-exit', a: i });
      return true;
    }
    s.won = true;
    rec?.events.push({ t: 'win', a: i });
    return true;
  }
  if (f === Floor.PORTAL) {
    for (let j = 0; j < s.floor.length; j++) {
      if (j !== i && j !== s.p2 && s.floor[j] === Floor.PORTAL && s.obj[j] === Obj.NONE) {
        s.p = j;
        rec?.events.push({ t: 'teleport', a: i, b: j });
        snap(s, rec);
        return true;
      }
    }
  }
  if (isJunction(f)) {
    // Agulha: o explorador pisou, ela gira um quarto de volta.
    s.floor[i] = rotateJunction(f);
    rec?.events.push({ t: 'rotate', a: i });
  }
  if (f === Floor.HONEY && !s.sticky) {
    // Mel: o explorador gruda. O próximo gesto só serve para se soltar.
    s.sticky = true;
    rec?.events.push({ t: 'stuck', a: i });
  }
  if (f === Floor.GRAVITY) {
    // Runa: inverte a gravidade (a queda acontece na fase de gravidade do turno).
    s.grav = !s.grav;
    rec?.events.push({ t: 'gravity', a: i, up: s.grav });
  }
  if (f === Floor.SWITCH) {
    // Modo Juntos: não levanta barreira debaixo do outro explorador.
    if (s.p2 !== undefined) {
      const f2 = s.floor[s.p2];
      if ((f2 === Floor.RED && s.flip) || (f2 === Floor.BLUE && !s.flip)) return false;
    }
    s.flip = !s.flip;
    rec?.events.push({ t: 'switch', a: i, flip: s.flip });
  }
  return false;
}

/** O explorador pode entrar nesta célula andando na direção d? */
function playerCanEnter(s: State, i: number, d: Dir): boolean {
  if (i < 0 || barrierUp(s, i) || !arrowAllows(s.floor[i], d)) return false;
  if (s.floor[i] === Floor.EXIT && !exitOpen(s)) return false;
  return true;
}

/** Caixote: aceita qualquer direção; entra onde uma rocha entraria. */
function crateCanEnter(s: State, i: number): boolean {
  return rockCanEnter(s, i) && !isCreature(s.obj[i]);
}

/** Caixote empurrado para a lava pega fogo e some (a lava continua). */
function burnIfLava(s: State, i: number, rec?: Recorder) {
  if (s.floor[i] === Floor.LAVA && s.obj[i] === Obj.CRATE) {
    clearObj(s, i);
    rec?.events.push({ t: 'burn', a: i });
  }
}

/** Gruta dos Cogumelos: do cogumelo o explorador salta por cima da próxima casa e cai na seguinte. */
function bounce(s: State, from: number, d: Dir, rec?: Recorder): boolean {
  const mid = neighbor(s, from, d);
  const land = mid >= 0 ? neighbor(s, mid, d) : -1;
  if (mid < 0 || land < 0) return false;
  const om = s.obj[mid];
  // Passa por cima de rocha, lava, espinhos, rastejador, terra... mas não atravessa parede nem barreira.
  if (om === Obj.WALL || om === Obj.OBSIDIAN || om === Obj.GATE || om === Obj.DOOR || barrierUp(s, mid)) return false;
  const ol = s.obj[land];
  if (land === s.p2 || !(ol === Obj.NONE || ol === Obj.DIRT || ol === Obj.GEM || ol === Obj.KEY)) return false;
  if (!playerCanEnter(s, land, d)) return false;
  s.p = land;
  rec?.events.push({ t: 'bounce', a: from, b: land });
  return true;
}

/**
 * Mina Abandonada: o vagonete empurrado corre pelos trilhos até bater.
 * - Para antes de sair do trilho, de um explorador, de rocha, diamante, chave etc.
 * - Tábuas ou terra no caminho: arrebenta e para ali antes.
 * - Rastejador no caminho: atropela (some) e o vagonete segue.
 * - Ao entrar numa agulha, segue na direção da seta.
 */
function rollCart(s: State, at: number, d: Dir, rec?: Recorder): { moved: boolean; acted: boolean } {
  let cur = at;
  let dir = d;
  let moved = false;
  let acted = false;
  for (let guard = 0; guard < s.w * s.h * 2; guard++) {
    const nx = neighbor(s, cur, dir);
    if (nx < 0 || !isRail(s.floor[nx]) || nx === s.p || nx === s.p2 || barrierUp(s, nx)) break;
    const o = s.obj[nx];
    if (o === Obj.PLANKS || o === Obj.DIRT) {
      clearObj(s, nx);
      rec?.events.push({ t: 'smash', a: nx });
      acted = true;
      break;
    }
    if (isCreature(o)) {
      // Atropela o rastejador e segue em frente.
      clearObj(s, nx);
      rec?.events.push({ t: 'squash', a: nx });
      acted = true;
    } else if (o !== Obj.NONE) break;
    moveObj(s, cur, nx);
    rec?.events.push({ t: 'roll', a: cur, b: nx });
    cur = nx;
    moved = true;
    snap(s, rec);
    if (isJunction(s.floor[cur])) {
      const jd = junctionDir(s.floor[cur]);
      if (jd !== dir) {
        dir = jd;
        rec?.events.push({ t: 'turn', a: cur });
      }
    }
  }
  return { moved, acted };
}

function slideRock(s: State, at: number, d: Dir, rec?: Recorder): number {
  let cur = at;
  while (s.floor[cur] === Floor.ICE) {
    const nx = neighbor(s, cur, d);
    if (!rockCanEnter(s, nx)) break;
    moveObj(s, cur, nx);
    rec?.events.push({ t: 'slide', a: cur, b: nx });
    cur = nx;
    if (s.floor[cur] === Floor.LAVA) break;
  }
  return cur;
}

function sinkIfLava(s: State, i: number, rec?: Recorder) {
  if (s.floor[i] === Floor.LAVA && isHeavy(s.obj[i])) {
    clearObj(s, i);
    s.floor[i] = Floor.NONE;
    rec?.events.push({ t: 'sink', a: i });
  }
}

function playerAction(s: State, d: Dir, rec?: Recorder): boolean {
  if (d === WAIT) return true;
  if (s.sticky) {
    // Preso no mel: qualquer gesto só solta o explorador (ele fica onde está e o turno passa).
    s.sticky = false;
    rec?.events.push({ t: 'unstick', a: s.p });
    snap(s, rec);
    return true;
  }
  const from = s.p;
  const t = neighbor(s, from, d);
  if (t < 0 || t === s.p2) return false;
  const o = s.obj[t];

  if (o === Obj.WALL || o === Obj.OBSIDIAN || o === Obj.PLANKS) return false;
  if (isCreature(o)) {
    if (!playerCanEnter(s, t, d)) return false;
    s.p = t;
    die(s, killBy(o), rec);
    return true;
  }
  if (o === Obj.TORCH_LIT) return false;
  if (o === Obj.TORCH) {
    // Acende a tocha (o explorador fica onde está). Vultos que ficarem na luz se desfazem.
    s.obj[t] = Obj.TORCH_LIT;
    rec?.events.push({ t: 'light', a: t });
    dissolveShades(s, rec);
    snap(s, rec);
    return true;
  }
  if (o === Obj.ROOT || o === Obj.ROOT1) {
    if (o === Obj.ROOT && s.rootHits > 1) s.obj[t] = Obj.ROOT1;
    else clearObj(s, t);
    rec?.events.push({ t: 'hit', a: t });
    return true;
  }
  if (o === Obj.BOMB) {
    // Papel antigo (não usado hoje): sem papel, qualquer um acende bombas.
    if (s.aux[t] > 0 || s.role === ROLE.FROST) return false;
    s.aux[t] = 3;
    rec?.events.push({ t: 'lit', a: t });
    return true;
  }
  if (!playerCanEnter(s, t, d)) return false;
  if (o === Obj.GATE) {
    if (s.keys <= 0) return false;
    s.keys--;
    clearObj(s, t);
    rec?.events.push({ t: 'gate', a: t });
  } else if (o === Obj.DOOR) {
    if (!doorsOpen(s)) return false;
  } else if (o === Obj.CART) {
    // Vagonete: corre pelos trilhos. Se não saiu do lugar, o explorador também não sai.
    const r = rollCart(s, t, d, rec);
    if (!r.moved && !r.acted) return false;
    rec?.events.push({ t: 'push', a: t, b: t });
    if (s.obj[t] !== Obj.NONE) {
      snap(s, rec);
      return true;
    }
  } else if (o === Obj.CRATE) {
    // Caixote: qualquer direção, uma casa (e desliza no gelo).
    const dest = neighbor(s, t, d);
    if (!crateCanEnter(s, dest)) return false;
    moveObj(s, t, dest);
    rec?.events.push({ t: 'push', a: t, b: dest });
    const end = slideRock(s, dest, d, rec);
    burnIfLava(s, end, rec);
  } else if (isHeavy(o)) {
    // Rocha e pedra-pluma: só de lado (na vertical a gravidade decide).
    if (d !== 1 && d !== 3) return false;
    const dest = neighbor(s, t, d);
    if (!rockCanEnter(s, dest) || isCreature(s.obj[dest])) return false;
    moveObj(s, t, dest);
    rec?.events.push({ t: 'push', a: t, b: dest });
    const end = slideRock(s, dest, d, rec);
    sinkIfLava(s, end, rec);
  }

  // O explorador entra na célula.
  s.p = t;
  // Papel antigo (não usado hoje): sem papel, o gelo rachado quebra normalmente.
  if (s.floor[from] === Floor.FRAGILE && s.role !== ROLE.FROST) {
    s.floor[from] = Floor.SPIKES;
    rec?.events.push({ t: 'crack', a: from });
  }
  rec?.events.push({ t: 'move', a: from, b: t });
  if (landOn(s, t, rec)) return true;
  snap(s, rec);

  // Cogumelo-mola: salta duas casas (pode encadear em outro cogumelo).
  for (let hops = 0; hops < 4 && s.floor[s.p] === Floor.MUSHROOM; hops++) {
    const at = s.p;
    if (!bounce(s, at, d, rec)) break;
    if (landOn(s, s.p, rec)) return true;
    snap(s, rec);
  }

  // Deslize no gelo (todo mundo escorrega; o papel antigo de gelo não é mais usado).
  let cur = s.p;
  while (s.floor[cur] === Floor.ICE && s.role !== ROLE.FROST) {
    const nx = neighbor(s, cur, d);
    if (nx === s.p2 || !playerCanEnter(s, nx, d)) break;
    const no = s.obj[nx];
    if (no !== Obj.NONE && no !== Obj.GEM && no !== Obj.KEY) {
      if (isCreature(no)) {
        s.p = nx;
        die(s, killBy(no), rec);
        return true;
      }
      break;
    }
    s.p = nx;
    rec?.events.push({ t: 'slide', a: cur, b: nx });
    cur = nx;
    if (landOn(s, nx, rec)) return true;
    snap(s, rec);
  }
  return true;
}

/**
 * Gravidade até estabilizar.
 * Uma rocha parada fica apoiada no explorador (ele pode segurá-la na cabeça).
 * Esmaga quando: a rocha já está caindo (ex.: ele desceu com a rocha em cima)
 * ou quando há duas ou mais rochas empilhadas sobre ele (o peso da pilha).
 *
 * Ruínas Invertidas: cada objeto pesado cai no seu sentido (fallSign). A rocha cai para baixo
 * e a pedra-pluma para cima; com a gravidade invertida, o contrário. As mesmas regras valem
 * nos dois sentidos (segurar, pilha que esmaga, esmagar bichos, afundar na lava).
 */
function gravity(s: State, rec?: Recorder) {
  const { w, h } = s;
  const falling = new Uint8Array(w * h);
  /** Uma passada de um sentido. Retorna null se alguém morreu (o turno acaba). */
  const pass = (dir: number): boolean | null => {
    const st = dir * w;
    let moved = false;
    // Varre a partir do "chão" daquele sentido, para quem está embaixo cair primeiro.
    for (let k = 0; k < h - 1; k++) {
      const y = dir > 0 ? h - 2 - k : 1 + k;
      for (let x = 0; x < w; x++) {
        const i = y * w + x;
        const o = s.obj[i];
        if (!isHeavy(o) || fallSign(s, o) !== dir) continue;
        // Mel: o que está grudado não cai (vira plataforma no ar).
        if (s.floor[i] === Floor.HONEY) {
          falling[i] = 0;
          continue;
        }
        const d = i + st;
        if (d === s.p || d === s.p2) {
          const behind = i - st;
          if (falling[i] || (behind >= 0 && behind < w * h && isHeavy(s.obj[behind]) && fallSign(s, s.obj[behind]) === dir)) {
            if (s.helmet > 0 && d === s.p) {
              s.helmet--;
              clearObj(s, i);
              rec?.events.push({ t: 'helmet', a: d });
              moved = true;
            } else {
              // A pilha inteira cai junto sobre o explorador (não só a pedra da ponta).
              for (let c = i; c >= 0 && c < w * h && isHeavy(s.obj[c]) && fallSign(s, s.obj[c]) === dir; c -= st) {
                const kind = s.obj[c];
                moveObj(s, c, c + st);
                rec?.events.push({ t: kind === Obj.FLOAT ? 'rise' : 'fall', a: c, b: c + st });
              }
              die(s, 'crush', rec, d);
              snap(s, rec);
              return null;
            }
          }
          falling[i] = 0;
          continue;
        }
        if (isCreature(s.obj[d])) {
          if (falling[i]) {
            clearObj(s, d);
            spawn(s, d, Obj.GEM);
            rec?.events.push({ t: 'squash', a: d });
            moved = true;
          }
          falling[i] = 0;
          continue;
        }
        if (rockCanEnter(s, d)) {
          moveObj(s, i, d);
          falling[i] = 0;
          falling[d] = 1;
          rec?.events.push({ t: o === Obj.FLOAT ? 'rise' : 'fall', a: i, b: d });
          if (s.floor[d] === Floor.LAVA) {
            sinkIfLava(s, d, rec);
            falling[d] = 0;
          } else if (s.floor[d] === Floor.HONEY) {
            falling[d] = 0;
            rec?.events.push({ t: 'glue', a: d });
          }
          moved = true;
        } else falling[i] = 0;
      }
    }
    return moved;
  };
  for (let guard = 0; guard < h + 2; guard++) {
    const down = pass(1);
    if (down === null) return;
    const up = pass(-1);
    if (up === null) return;
    if (!down && !up) break;
    snap(s, rec);
  }
}

function moveCrawlers(s: State, rec?: Recorder) {
  const list: number[] = [];
  for (let i = 0; i < s.obj.length; i++) if (isCrawler(s.obj[i])) list.push(i);
  if (!list.length) return;
  let moved = false;
  for (const i of list) {
    const o = s.obj[i];
    if (!isCrawler(o)) continue;
    const d: Dir = o === Obj.CRAWLER_R ? 1 : 3;
    const t = neighbor(s, i, d);
    if (t >= 0 && (t === s.p || t === s.p2)) {
      moveObj(s, i, t);
      die(s, 'crawler', rec, t);
      snap(s, rec);
      return;
    }
    if (crawlerCanEnter(s, t)) {
      moveObj(s, i, t);
      moved = true;
    } else {
      s.obj[i] = o === Obj.CRAWLER_R ? Obj.CRAWLER_L : Obj.CRAWLER_R;
    }
  }
  if (moved) snap(s, rec);
}

/**
 * Colmeia de Âmbar: cada vespa voa uma casa na vertical (sem gravidade). Bateu em algo,
 * vira para o outro lado. Presa no mel, não sai mais (mas ainda pica quem encostar).
 */
function moveWasps(s: State, rec?: Recorder) {
  const list: number[] = [];
  for (let i = 0; i < s.obj.length; i++) if (isWasp(s.obj[i])) list.push(i);
  if (!list.length) return;
  const done = new Set<number>();
  let moved = false;
  for (const i of list) {
    const o = s.obj[i];
    if (!isWasp(o) || done.has(i) || s.floor[i] === Floor.HONEY) continue;
    const d: Dir = o === Obj.WASP_U ? 0 : 2;
    const t = neighbor(s, i, d);
    if (t >= 0 && (t === s.p || t === s.p2)) {
      moveObj(s, i, t);
      die(s, 'sting', rec, t);
      snap(s, rec);
      return;
    }
    if (crawlerCanEnter(s, t)) {
      moveObj(s, i, t);
      done.add(t);
      moved = true;
    } else {
      s.obj[i] = o === Obj.WASP_U ? Obj.WASP_D : Obj.WASP_U;
    }
  }
  if (moved) snap(s, rec);
}

/** Vultos dentro da luz se desfazem e deixam um diamante. */
function dissolveShades(s: State, rec?: Recorder) {
  const light = lightMap(s);
  for (let i = 0; i < s.obj.length; i++) {
    if (s.obj[i] !== Obj.SHADE || !light[i]) continue;
    clearObj(s, i);
    spawn(s, i, Obj.GEM);
    rec?.events.push({ t: 'dissolve', a: i });
  }
}

/**
 * Covil das Sombras: cada vulto dá um passo em direção ao explorador mais perto, pelo eixo
 * mais longo primeiro (empate: horizontal). Só anda em casa vazia e escura; não cava, não
 * empurra. Se o passo cair no explorador (fora da luz), ele morre.
 */
function moveShades(s: State, rec?: Recorder) {
  const list: number[] = [];
  for (let i = 0; i < s.obj.length; i++) if (s.obj[i] === Obj.SHADE) list.push(i);
  if (!list.length) return;
  const light = lightMap(s);
  let moved = false;
  for (const i of list) {
    if (s.obj[i] !== Obj.SHADE) continue;
    const x = i % s.w;
    const y = Math.floor(i / s.w);
    const dist = (p: number) => Math.abs((p % s.w) - x) + Math.abs(Math.floor(p / s.w) - y);
    const target = s.p2 !== undefined && dist(s.p2) < dist(s.p) ? s.p2 : s.p;
    const dx = (target % s.w) - x;
    const dy = Math.floor(target / s.w) - y;
    const h: Dir | null = dx > 0 ? 1 : dx < 0 ? 3 : null;
    const v: Dir | null = dy > 0 ? 2 : dy < 0 ? 0 : null;
    const order = (Math.abs(dx) >= Math.abs(dy) ? [h, v] : [v, h]).filter((d) => d !== null) as Dir[];
    for (const d of order) {
      const t = neighbor(s, i, d);
      if (t < 0 || light[t] || barrierUp(s, t)) continue;
      if (t === s.p || t === s.p2) {
        moveObj(s, i, t);
        die(s, 'shade', rec, t);
        snap(s, rec);
        return;
      }
      if (s.obj[t] !== Obj.NONE) continue;
      moveObj(s, i, t);
      moved = true;
      break;
    }
  }
  if (moved) snap(s, rec);
}

const DESTRUCTIBLE = new Set<number>([Obj.DIRT, Obj.ROCK, Obj.FLOAT, Obj.ROOT, Obj.ROOT1, Obj.OBSIDIAN, Obj.CRATE, Obj.CART, Obj.PLANKS]);

export function explode(s: State, at: number, rec?: Recorder, hurtsPlayer = true) {
  rec?.events.push({ t: 'boom', a: at });
  if (s.obj[at] === Obj.BOMB) clearObj(s, at);
  const ax = at % s.w;
  const ay = Math.floor(at / s.w);
  for (let y = ay - 1; y <= ay + 1; y++) {
    for (let x = ax - 1; x <= ax + 1; x++) {
      if (x < 1 || y < 1 || x >= s.w - 1 || y >= s.h - 1) continue;
      const k = y * s.w + x;
      if (k === s.p && hurtsPlayer) die(s, 'blast', rec);
      if (k === s.p2) die(s, 'blast', rec, k);
      const o = s.obj[k];
      if (DESTRUCTIBLE.has(o)) clearObj(s, k);
      else if (o === Obj.BOMB && s.aux[k] !== 1) s.aux[k] = 1;
      else if (isCreature(o)) {
        clearObj(s, k);
        spawn(s, k, Obj.GEM);
        rec?.events.push({ t: 'squash', a: k });
      }
    }
  }
}

function tickBombs(s: State, rec?: Recorder): boolean {
  const boom: number[] = [];
  for (let i = 0; i < s.obj.length; i++) {
    if (s.obj[i] === Obj.BOMB && s.aux[i] > 0) {
      if (s.aux[i] === 1) boom.push(i);
      else s.aux[i]--;
    }
  }
  for (const i of boom) explode(s, i, rec);
  if (boom.length) snap(s, rec);
  return boom.length > 0;
}

/**
 * Executa um turno. Retorna null se o movimento não é possível (parede, porta fechada...).
 * Movimentos que terminam em morte retornam o estado com `dead` preenchido.
 *
 * `realtime` (o jogo de verdade): o passo do explorador move só ele (e a gravidade das rochas);
 * rastejadores, bombas e gêiseres andam apenas no relógio (passo WAIT). Assim andar rápido
 * não acelera o mundo. Sem `realtime` (solver e gerador), cada passo também é um turno do mundo:
 * é o mesmo que jogar um passo por tique do relógio, então toda solução encontrada continua valendo.
 */
export function step(src: State, d: Dir, rec?: Recorder, realtime = false): State | null {
  if (src.dead || src.won) return null;
  const s = clone(src);
  const doorBefore = rec ? doorsOpen(s) : false;
  if (!playerAction(s, d, rec)) return null;
  if (s.dead || s.won) return s;

  if (realtime && d !== WAIT) {
    gravity(s, rec);
    if (rec && !s.dead) {
      const doorAfter = doorsOpen(s);
      if (doorAfter !== doorBefore) rec.events.push({ t: 'door', open: doorAfter });
    }
    return s;
  }

  gravity(s, rec);
  if (s.dead) return s;
  moveCrawlers(s, rec);
  if (s.dead) return s;
  moveWasps(s, rec);
  if (s.dead) return s;
  moveShades(s, rec);
  if (s.dead) return s;
  gravity(s, rec);
  if (s.dead) return s;
  if (tickBombs(s, rec)) {
    if (s.dead) return s;
    gravity(s, rec);
    if (s.dead) return s;
  }

  s.turn++;
  for (let i = 0; i < s.floor.length; i++) {
    if (isGeyser(s.floor[i]) && geyserPhase(s.floor[i], s.turn) === 3 && s.obj[i] === Obj.NONE) {
      rec?.events.push({ t: 'erupt', a: i });
      if (i === s.p) die(s, 'geyser', rec);
      else if (i === s.p2) die(s, 'geyser', rec, i);
    }
  }
  if (rec) {
    const doorAfter = doorsOpen(s);
    if (doorAfter !== doorBefore) rec.events.push({ t: 'door', open: doorAfter });
  }
  return s;
}

/** Aplica a gravidade inicial (rochas sem apoio caem antes do primeiro movimento). */
export function settle(src: State): State {
  const s = clone(src);
  gravity(s);
  return s;
}

/** Carta "Dinamite": explosão em volta do explorador sem feri-lo. */
export function dynamite(src: State, rec?: Recorder): State {
  const s = clone(src);
  explode(s, s.p, rec, false);
  snap(s, rec);
  gravity(s, rec);
  return s;
}

let sigBuf = new Uint8Array(0);
/** Assinatura compacta do estado para o solver (ignora ids de animação). */
export function signature(s: State, timed: boolean): string {
  const n = s.obj.length;
  if (sigBuf.length !== n * 3) sigBuf = new Uint8Array(n * 3);
  sigBuf.set(s.obj, 0);
  sigBuf.set(s.floor, n);
  sigBuf.set(s.aux, n * 2);
  let str = '';
  for (let i = 0; i < sigBuf.length; i += 4096) {
    str += String.fromCharCode.apply(null, sigBuf.subarray(i, i + 4096) as unknown as number[]);
  }
  return `${s.p}|${s.p2 ?? ''}|${s.gems}|${s.keys}|${s.flip ? 1 : 0}${s.grav ? 1 : 0}${s.sticky ? 1 : 0}|${timed ? s.turn % 4 : 0}|${str}`;
}

export function remainingGems(s: State): number {
  let n = 0;
  for (let i = 0; i < s.obj.length; i++) if (s.obj[i] === Obj.GEM || isCreature(s.obj[i])) n++;
  return n;
}
