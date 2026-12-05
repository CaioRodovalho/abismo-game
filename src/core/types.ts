/**
 * Núcleo do jogo: tipos e constantes.
 *
 * O tabuleiro tem duas camadas:
 *  - floor: o piso (saída, gelo, lava, placas, portais, barreiras...)
 *  - obj:   o que ocupa a célula (terra, parede, rocha, diamante...)
 * Separar as camadas permite combinar mecânicas (rocha sobre placa, rocha deslizando no gelo etc.).
 */

export const Floor = {
  NONE: 0,
  EXIT: 1,
  PLATE: 2,
  ICE: 3,
  LAVA: 4,
  SPIKES: 5,
  FRAGILE: 6,
  ARROW_R: 7,
  ARROW_L: 8,
  ARROW_D: 9,
  ARROW_U: 10,
  PORTAL: 11,
  SWITCH: 12,
  RED: 13,
  BLUE: 14,
  GEYSER: 15,
  GEYSER2: 16,
  /** Gruta dos Cogumelos: pisar lança o explorador duas casas adiante. */
  MUSHROOM: 17,
  /** Mina Abandonada: trilho (o vagonete só anda em cima dele). */
  RAIL: 18,
  /** Agulha de trilho: o vagonete que entra sai na direção da seta. Gira quando o explorador pisa. */
  JUNC_R: 19,
  JUNC_D: 20,
  JUNC_L: 21,
  JUNC_U: 22,
  /** Ruínas Invertidas: pisar inverte a gravidade (rochas caem para cima, pedras-pluma para baixo). */
  GRAVITY: 23,
  /** Colmeia de Âmbar: mel. Rochas que caem nele grudam (viram plataforma no ar); quem pisa fica preso um gesto. */
  HONEY: 24,
} as const;
export type FloorT = (typeof Floor)[keyof typeof Floor];

export const Obj = {
  NONE: 0,
  DIRT: 1,
  WALL: 2,
  ROCK: 3,
  GEM: 4,
  KEY: 5,
  GATE: 6,
  DOOR: 7,
  ROOT: 8,
  ROOT1: 9,
  BOMB: 10,
  OBSIDIAN: 11,
  CRAWLER_R: 12,
  CRAWLER_L: 13,
  /** Gruta dos Cogumelos: empurra-se em qualquer direção, não cai, aperta placas e queima na lava. */
  CRATE: 14,
  /** Mina Abandonada: empurrado, corre pelos trilhos até bater; arrebenta tábuas e terra, esmaga rastejadores. */
  CART: 15,
  /** Barricada de tábuas: o explorador não passa; só o vagonete (ou uma bomba) quebra. */
  PLANKS: 16,
  /** Covil das Sombras: tocha apagada (o explorador acende com um toque). */
  TORCH: 17,
  /** Tocha acesa: ilumina em volta (até 2 casas) para sempre. */
  TORCH_LIT: 18,
  /** Vulto: persegue o explorador pelos túneis, não entra na luz e se desfaz em diamante quando ela chega nele. */
  SHADE: 19,
  /** Ruínas Invertidas: pedra-pluma. Igual a uma rocha, mas cai para o lado contrário (sobe). */
  FLOAT: 20,
  /** Colmeia de Âmbar: vespa. Voa em linha reta na vertical (sem gravidade) e volta ao bater; picada é fatal. */
  WASP_U: 21,
  WASP_D: 22,
} as const;
export type ObjT = (typeof Obj)[keyof typeof Obj];

export type Dir = 0 | 1 | 2 | 3 | 4; // 0 cima, 1 direita, 2 baixo, 3 esquerda, 4 esperar
export const DX = [0, 1, 0, -1, 0] as const;
export const DY = [-1, 0, 1, 0, 0] as const;
export const WAIT: Dir = 4;

export type RegionId = 'forest' | 'ice' | 'fire' | 'crystal' | 'fungi' | 'mine' | 'shadow' | 'ruins' | 'hive';

export interface State {
  w: number;
  h: number;
  floor: Uint8Array;
  obj: Uint8Array;
  /** Pavio das bombas (0 = apagada, 1..3 = turnos até explodir). */
  aux: Uint8Array;
  /** Identidade estável de cada objeto, usada só para animar. Não faz parte da assinatura do solver. */
  oid: Int32Array;
  nextId: number;
  p: number;
  gems: number;
  need: number;
  keys: number;
  turn: number;
  /** false: barreiras vermelhas levantadas. true: barreiras azuis levantadas. */
  flip: boolean;
  /** Ruínas Invertidas: true = gravidade invertida (rochas caem para cima). */
  grav: boolean;
  /** Colmeia de Âmbar: o explorador está preso no mel (o próximo gesto só solta). */
  sticky?: boolean;
  dead: DeathReason | null;
  won: boolean;
  /** Golpes extras que a picareta precisa em raízes (cartas podem zerar). */
  rootHits: number;
  /** Cartas: capacete absorve esmagamentos. */
  helmet: number;
  /**
   * Modo Juntos (co-op): posição do outro explorador. Ausente no jogo solo.
   * O motor sempre move `p`; para mover o outro, troca-se `p`/`p2` (ver coop.ts).
   */
  p2?: number;
  /** Papel de quem está em `p` (ROLE). Ausente no jogo solo. */
  role?: number;
  /** Papel de quem está em `p2`. */
  role2?: number;
}

/** Papéis do Modo Juntos. */
export const ROLE = { NONE: 0, FIRE: 1, FROST: 2 } as const;

export type DeathReason = 'crush' | 'lava' | 'spikes' | 'geyser' | 'crawler' | 'blast' | 'shade' | 'sting';

export type GameEvent =
  | { t: 'move'; a: number; b: number }
  | { t: 'dig'; a: number }
  | { t: 'hit'; a: number }
  | { t: 'push'; a: number; b: number }
  | { t: 'fall'; a: number; b: number }
  | { t: 'gem'; a: number }
  | { t: 'key'; a: number }
  | { t: 'gate'; a: number }
  | { t: 'door'; open: boolean }
  | { t: 'slide'; a: number; b: number }
  | { t: 'teleport'; a: number; b: number }
  | { t: 'switch'; a: number; flip: boolean }
  | { t: 'lit'; a: number }
  | { t: 'boom'; a: number }
  | { t: 'sink'; a: number }
  | { t: 'crack'; a: number }
  | { t: 'squash'; a: number }
  | { t: 'erupt'; a: number }
  | { t: 'helmet'; a: number }
  | { t: 'bounce'; a: number; b: number }
  | { t: 'burn'; a: number }
  /** Vagonete andou de a até b (uma casa). */
  | { t: 'roll'; a: number; b: number }
  /** Vagonete arrebentou o que estava em a (tábuas ou terra). */
  | { t: 'smash'; a: number }
  /** Vagonete virou numa agulha em a. */
  | { t: 'turn'; a: number }
  /** Agulha em a girou (o explorador pisou). */
  | { t: 'rotate'; a: number }
  /** Tocha em a acesa. */
  | { t: 'light'; a: number }
  /** Vulto em a se desfez na luz (vira diamante). */
  | { t: 'dissolve'; a: number }
  /** Runa em a inverteu a gravidade (up = rochas agora caem para cima). */
  | { t: 'gravity'; a: number; up: boolean }
  /** Pedra-pluma andou de a até b sozinha (subindo ou, com a gravidade invertida, descendo). */
  | { t: 'rise'; a: number; b: number }
  /** Colmeia: o explorador grudou no mel em a. */
  | { t: 'stuck'; a: number }
  /** Colmeia: o explorador se soltou do mel em a (gastou o gesto). */
  | { t: 'unstick'; a: number }
  /** Colmeia: uma rocha caindo grudou no mel em a. */
  | { t: 'glue'; a: number }
  | { t: 'win'; a: number }
  | { t: 'death'; a: number; why: DeathReason }
  /** Modo Juntos: um explorador chegou à saída e espera o outro. */
  | { t: 'wait-exit'; a: number };

export interface Level {
  id: string;
  region: RegionId;
  name: string;
  w: number;
  h: number;
  /** Linhas do mapa em texto (ver legend.ts). */
  rows: string[];
  need?: number;
  /** Número de movimentos da solução de referência (meta para 3 estrelas). */
  par?: number;
  solution?: string;
  /** Dica exibida no início (fases de tutorial). */
  tip?: string;
  /** Mecânicas que esta fase apresenta. */
  intro?: string[];
}
