import type { RegionId } from '../core/types.ts';

export interface Palette {
  bg: string;
  floor: string;
  floorSpeck: string;
  dirt: string;
  dirtDark: string;
  dirtSpeck: string;
  wall: string;
  wallDark: string;
  wallLight: string;
  rock: string;
  rockDark: string;
  rockLight: string;
  root: string;
  rootDark: string;
  glow: string;
}

export interface RegionDef {
  id: RegionId;
  name: string;
  biome: string;
  icon: string;
  accent: string;
  pitch: string;
  /** Fases concluídas na região anterior para liberar (ou compre com diamantes). */
  unlockAfter: number;
  price: number;
  palette: Palette;
  rootName: string;
}

export const REGION_ORDER: RegionId[] = ['forest', 'ice', 'fire', 'crystal', 'fungi', 'mine', 'shadow', 'ruins'];

export const REGIONS: Record<RegionId, RegionDef> = {
  forest: {
    id: 'forest',
    name: 'Bosque Perdido',
    biome: 'Floresta',
    icon: '🌿',
    accent: '#8dd4a0',
    pitch: 'Rochas, raízes, chaves e placas de pressão. Aprenda a cavar sem ser esmagado.',
    unlockAfter: 0,
    price: 0,
    rootName: 'Raízes',
    palette: {
      bg: '#0e1712',
      floor: '#1a2219',
      floorSpeck: '#243024',
      dirt: '#7a5634',
      dirtDark: '#5a3d24',
      dirtSpeck: '#9b7448',
      wall: '#4b5a45',
      wallDark: '#2c3529',
      wallLight: '#6f8566',
      rock: '#8f8a80',
      rockDark: '#5b5650',
      rockLight: '#c2bcae',
      root: '#7c9c4c',
      rootDark: '#4b6630',
      glow: '#a8f0b8',
    },
  },
  ice: {
    id: 'ice',
    name: 'Picos Congelados',
    biome: 'Neve',
    icon: '❄',
    accent: '#a6dfff',
    pitch: 'Gelo liso, gelo rachado e rastejadores. Use rochas como freio.',
    unlockAfter: 10,
    price: 200,
    rootName: 'Gelo espesso',
    palette: {
      bg: '#0b1420',
      floor: '#17243a',
      floorSpeck: '#1f3150',
      dirt: '#c9dcef',
      dirtDark: '#8ea8c6',
      dirtSpeck: '#ffffff',
      wall: '#4d6488',
      wallDark: '#2b3a55',
      wallLight: '#7f9cc6',
      rock: '#8b97a8',
      rockDark: '#566275',
      rockLight: '#c6d2e2',
      root: '#9fd8ff',
      rootDark: '#5b9fd0',
      glow: '#bfe9ff',
    },
  },
  fire: {
    id: 'fire',
    name: 'Forja Vulcânica',
    biome: 'Vulcão',
    icon: '🔥',
    accent: '#ff9f63',
    pitch: 'Lava, bombas, obsidiana e gêiseres. Tempo e ordem importam.',
    unlockAfter: 10,
    price: 400,
    rootName: 'Crosta de magma',
    palette: {
      bg: '#170c0b',
      floor: '#241514',
      floorSpeck: '#2f1b18',
      dirt: '#6a3b2c',
      dirtDark: '#4a281e',
      dirtSpeck: '#94523a',
      wall: '#4a3a3c',
      wallDark: '#2a2022',
      wallLight: '#6e5658',
      rock: '#7d6f6a',
      rockDark: '#4d4340',
      rockLight: '#ad9c94',
      root: '#c4572d',
      rootDark: '#7a2f18',
      glow: '#ffb070',
    },
  },
  crystal: {
    id: 'crystal',
    name: 'Abismo de Cristal',
    biome: 'Cristais',
    icon: '✦',
    accent: '#cbb3ff',
    pitch: 'Interruptores, portais e setas. Os puzzles mais complexos do Abismo.',
    unlockAfter: 10,
    price: 700,
    rootName: 'Quartzo',
    palette: {
      bg: '#100c1c',
      floor: '#1b1630',
      floorSpeck: '#251e40',
      dirt: '#4a3d72',
      dirtDark: '#342a55',
      dirtSpeck: '#7d6bb8',
      wall: '#3e3a5e',
      wallDark: '#24213a',
      wallLight: '#625c8e',
      rock: '#7f7a96',
      rockDark: '#4f4b66',
      rockLight: '#b5b0cc',
      root: '#d6b6ff',
      rootDark: '#8a68c6',
      glow: '#e2ccff',
    },
  },
  fungi: {
    id: 'fungi',
    name: 'Gruta dos Cogumelos',
    biome: 'Fungos',
    icon: '🍄',
    accent: '#6ff2c8',
    pitch: 'Cogumelos que lançam você por cima de tudo e caixotes que vão para qualquer lado.',
    unlockAfter: 10,
    price: 1000,
    rootName: 'Fungo duro',
    palette: {
      bg: '#0b1213',
      floor: '#142020',
      floorSpeck: '#1c2d2c',
      dirt: '#4f3a56',
      dirtDark: '#36283f',
      dirtSpeck: '#7c5c8a',
      wall: '#33434a',
      wallDark: '#1c272c',
      wallLight: '#52707a',
      rock: '#8a8296',
      rockDark: '#57506a',
      rockLight: '#bcb2cc',
      root: '#d66fb0',
      rootDark: '#8a3a72',
      glow: '#7dffd4',
    },
  },
  mine: {
    id: 'mine',
    name: 'Mina Abandonada',
    biome: 'Mina',
    icon: '🛒',
    accent: '#ffb347',
    pitch: 'Vagonetes que correm pelos trilhos arrebentando tábuas e agulhas que mudam o caminho deles.',
    unlockAfter: 10,
    price: 1200,
    rootName: 'Viga podre',
    palette: {
      bg: '#120e0b',
      floor: '#1d1712',
      floorSpeck: '#2a2119',
      dirt: '#6b4a2e',
      dirtDark: '#4a321e',
      dirtSpeck: '#9a7048',
      wall: '#4a4038',
      wallDark: '#2a231e',
      wallLight: '#6e6052',
      rock: '#8c8276',
      rockDark: '#5a5248',
      rockLight: '#bdb2a4',
      root: '#9a6a3a',
      rootDark: '#5e3c1e',
      glow: '#ffc870',
    },
  },
  shadow: {
    id: 'shadow',
    name: 'Covil das Sombras',
    biome: 'Sombras',
    icon: '🕯',
    accent: '#b892ff',
    pitch: 'Escuridão total: só a sua lanterna e as tochas que você acende. Vultos caçam no escuro.',
    unlockAfter: 10,
    price: 1400,
    rootName: 'Teia',
    palette: {
      bg: '#07060d',
      floor: '#100e1a',
      floorSpeck: '#1a1628',
      dirt: '#3e3552',
      dirtDark: '#2a2338',
      dirtSpeck: '#5a4e74',
      wall: '#2e2a3e',
      wallDark: '#1a1726',
      wallLight: '#4a4462',
      rock: '#6e6884',
      rockDark: '#45405a',
      rockLight: '#a39cbc',
      root: '#cfc8e6',
      rootDark: '#6e6884',
      glow: '#c9a8ff',
    },
  },
  ruins: {
    id: 'ruins',
    name: 'Ruínas Invertidas',
    biome: 'Ruínas',
    icon: '🌀',
    accent: '#6fe3cf',
    pitch: 'Um templo antigo onde a gravidade se quebrou. Runas viram o mundo de ponta-cabeça e pedras-pluma caem para cima.',
    unlockAfter: 10,
    price: 1600,
    rootName: 'Corrente',
    palette: {
      bg: '#06121a',
      floor: '#0e2026',
      floorSpeck: '#173038',
      dirt: '#4e6a6a',
      dirtDark: '#304848',
      dirtSpeck: '#86b3a8',
      wall: '#3a4c48',
      wallDark: '#22302e',
      wallLight: '#6a827a',
      rock: '#968c70',
      rockDark: '#4c4636',
      rockLight: '#d6cfb4',
      root: '#c9b98a',
      rootDark: '#6e6448',
      glow: '#7fffe6',
    },
  },
};
