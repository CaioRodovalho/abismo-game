import { Rng } from './rng.ts';

/**
 * Cartas de poder da Expedição, separadas por raridade.
 * A cada 3 cavernas o jogador escolhe 1 entre 3 cartas sorteadas.
 */

export type Rarity = 'common' | 'rare' | 'epic' | 'legendary';

export const RARITY: Record<Rarity, { name: string; weight: number; color: string; order: number }> = {
  common: { name: 'Comum', weight: 58, color: '#9fb4c8', order: 0 },
  rare: { name: 'Rara', weight: 28, color: '#4fb3ff', order: 1 },
  epic: { name: 'Épica', weight: 11, color: '#b77bff', order: 2 },
  legendary: { name: 'Lendária', weight: 3, color: '#ffc845', order: 3 },
};

export type CardId =
  | 'pouch'
  | 'breath'
  | 'lantern'
  | 'sharpPick'
  | 'clover'
  | 'helmet'
  | 'heart'
  | 'map'
  | 'prospector'
  | 'dynamite'
  | 'phoenix'
  | 'hourglass'
  | 'abyssHeart'
  | 'guardianSight';

export interface CardDef {
  id: CardId;
  rarity: Rarity;
  name: string;
  icon: string;
  desc: string;
  /** Máximo de cópias por expedição (undefined = sem limite). */
  max?: number;
}

export const CARDS: CardDef[] = [
  { id: 'pouch', rarity: 'common', name: 'Bolsa de Couro', icon: '👝', desc: '+1 💎 ao concluir cada caverna.' },
  { id: 'breath', rarity: 'common', name: 'Fôlego', icon: '↶', desc: '+3 cargas de desfazer.' },
  { id: 'lantern', rarity: 'common', name: 'Lampião', icon: '🏮', desc: 'Criaturas, bombas e gêiseres andam mais devagar.', max: 2 },
  { id: 'sharpPick', rarity: 'common', name: 'Picareta Afiada', icon: '⛏', desc: 'Raízes e gelo espesso quebram com um golpe.', max: 1 },
  { id: 'clover', rarity: 'rare', name: 'Trevo do Mineiro', icon: '☘', desc: 'Cartas raras ou melhores aparecem com mais frequência.', max: 3 },
  { id: 'helmet', rarity: 'rare', name: 'Capacete Reforçado', icon: '⛑', desc: 'Resiste a 1 rocha em queda por caverna.', max: 2 },
  { id: 'heart', rarity: 'rare', name: 'Coração Extra', icon: '❤', desc: '+1 vida.' },
  { id: 'map', rarity: 'rare', name: 'Mapa do Cartógrafo', icon: '🗺', desc: '+1 dinamite e +2 cargas de desfazer.' },
  { id: 'prospector', rarity: 'epic', name: 'Faro de Garimpeiro', icon: '💎', desc: 'Diamantes da expedição valem o dobro.', max: 1 },
  { id: 'dynamite', rarity: 'epic', name: 'Dinamite', icon: '🧨', desc: '+2 dinamites: explodem tudo ao seu redor sem ferir você.' },
  { id: 'phoenix', rarity: 'epic', name: 'Pena de Fênix', icon: '🪶', desc: 'Ao morrer, volte um passo no tempo em vez de perder vida.' },
  { id: 'hourglass', rarity: 'epic', name: 'Ampulheta', icon: '⌛', desc: 'Desfazer ilimitado nesta expedição.', max: 1 },
  { id: 'abyssHeart', rarity: 'legendary', name: 'Coração do Abismo', icon: '✦', desc: '+2 vidas e cura total.', max: 1 },
  { id: 'guardianSight', rarity: 'legendary', name: 'Visão do Guardião', icon: '👁', desc: 'Congela o tempo: criaturas, bombas e gêiseres só andam quando você anda (ou toca em ⏳ Esperar).', max: 1 },
];

export const cardById = (id: CardId) => CARDS.find((c) => c.id === id)!;

/** Estado da expedição afetado pelas cartas. */
export interface RunState {
  region: string;
  room: number;
  lives: number;
  maxLives: number;
  undos: number;
  unlimitedUndo: boolean;
  /** Cartas Lampião: cada uma deixa o tempo das cavernas mais lento. */
  slow: number;
  dynamite: number;
  phoenix: number;
  helmet: number;
  pouch: number;
  multiplier: number;
  sharpPick: boolean;
  /** Visão do Guardião: o tempo só corre quando o explorador age. */
  freeze: boolean;
  luck: number;
  diamonds: number;
  cards: CardId[];
  seed: number;
}

export function newRun(region: string, seed: number): RunState {
  return {
    region,
    room: 1,
    lives: 3,
    maxLives: 3,
    undos: 3,
    unlimitedUndo: false,
    slow: 0,
    dynamite: 0,
    phoenix: 0,
    helmet: 0,
    pouch: 0,
    multiplier: 1,
    sharpPick: false,
    freeze: false,
    luck: 0,
    diamonds: 0,
    cards: [],
    seed,
  };
}

export function applyCard(run: RunState, id: CardId) {
  run.cards.push(id);
  switch (id) {
    case 'pouch':
      run.pouch += 1;
      break;
    case 'breath':
      run.undos += 3;
      break;
    case 'lantern':
      run.slow += 1;
      break;
    case 'sharpPick':
      run.sharpPick = true;
      break;
    case 'clover':
      run.luck += 1;
      break;
    case 'helmet':
      run.helmet += 1;
      break;
    case 'heart':
      run.lives += 1;
      run.maxLives += 1;
      break;
    case 'map':
      run.dynamite += 1;
      run.undos += 2;
      break;
    case 'prospector':
      run.multiplier = 2;
      break;
    case 'dynamite':
      run.dynamite += 2;
      break;
    case 'phoenix':
      run.phoenix += 1;
      break;
    case 'hourglass':
      run.unlimitedUndo = true;
      break;
    case 'abyssHeart':
      run.maxLives += 2;
      run.lives = run.maxLives;
      break;
    case 'guardianSight':
      run.freeze = true;
      break;
  }
}

function rollRarity(rng: Rng, luck: number, floor: Rarity = 'common'): Rarity {
  const order = RARITY[floor].order;
  const items = (Object.keys(RARITY) as Rarity[])
    .filter((r) => RARITY[r].order >= order)
    .map((r) => [r, RARITY[r].weight * (r === 'common' ? 1 : 1 + luck * 0.45)] as const);
  return rng.weighted(items);
}

/**
 * Sorteia 3 cartas diferentes. A partir da 2ª escolha, uma das cartas é no mínimo rara;
 * a cada 4 escolhas, uma no mínimo épica (garantia contra azar).
 */
export function drawCards(run: RunState, choiceIndex: number, rng: Rng): CardDef[] {
  const owned = (id: CardId) => run.cards.filter((c) => c === id).length;
  const available = CARDS.filter((c) => c.max === undefined || owned(c.id) < c.max);
  const picks: CardDef[] = [];
  const floors: Rarity[] = ['common', 'common', 'common'];
  if (choiceIndex >= 1) floors[0] = 'rare';
  if (choiceIndex > 0 && choiceIndex % 4 === 3) floors[0] = 'epic';
  for (const floor of floors) {
    for (let guard = 0; guard < 20; guard++) {
      const rarity = rollRarity(rng, run.luck, floor);
      const pool = available.filter((c) => c.rarity === rarity && !picks.includes(c));
      if (pool.length) {
        picks.push(rng.pick(pool));
        break;
      }
    }
  }
  return rng.shuffle(picks).sort((a, b) => RARITY[a.rarity].order - RARITY[b.rarity].order);
}
