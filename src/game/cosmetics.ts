import type { Rarity } from '../core/cards.ts';
import type { PickColors, SkinColors } from './legacyArt.ts';

/** Trajes e picaretas da Oficina. A cor vale no menu e também no mineiro dentro da caverna. */
export interface SkinDef {
  id: string;
  name: string;
  rarity: Rarity;
  price: number;
  art: string;
  desc: string;
  colors: SkinColors;
  /** Ganha por conquista (não se compra): chave em COSMETIC_GOALS. */
  earn?: string;
}

export interface PickDef {
  id: string;
  name: string;
  rarity: Rarity;
  price: number;
  art: string;
  colors: PickColors;
  /** Ganha por conquista (não se compra): chave em COSMETIC_GOALS. */
  earn?: string;
}

export const SKINS: SkinDef[] = [
  {
    id: 'classic',
    name: 'Padrão',
    rarity: 'common',
    price: 0,
    art: 'assets/ui/skin-classic.webp',
    desc: 'O visual clássico do explorador do Abismo. Simples, confiável e pronto para qualquer expedição.',
    colors: {
      top: '#79513b',
      bottom: '#382c2b',
      rim: '#bd8b55',
      coat: '#f0e3c8',
      shade: '#a58b69',
      pants: '#3f3f50',
      boot: '#5a3a26',
      pack: '#70462f',
      packLight: '#aa7548',
      strap: '#6b4128',
      trim: '#f1c477',
      scarf: '#c0392b',
      hair: ['#9b5628', '#422820'],
    },
  },
  {
    id: 'polar',
    name: 'Explorador Polar',
    rarity: 'rare',
    price: 300,
    art: 'assets/ui/skin-polar.webp',
    desc: 'Casaco de pele e óculos de neve. Feito para os Picos Congelados.',
    colors: {
      kit: 'polar',
      top: '#eef4ff',
      bottom: '#9fb3cc',
      rim: '#cfe8ff',
      coat: '#f2f6fc',
      shade: '#a9b8cc',
      pants: '#4a5a78',
      boot: '#5a4636',
      pack: '#7a5a3e',
      packLight: '#b08a5e',
      strap: '#6b4a32',
      trim: '#e0c080',
      scarf: '#4f93cf',
      hair: ['#f4f4f4', '#aab3c2'],
    },
  },
  {
    id: 'crystal',
    name: 'Guardião Cristalino',
    rarity: 'epic',
    price: 650,
    art: 'assets/ui/skin-crystal.webp',
    desc: 'Manto arcano e coroa de cristais que brilham nas profundezas.',
    colors: {
      kit: 'crystal',
      top: '#b98cf0',
      bottom: '#5b3aa0',
      rim: '#7fe6ff',
      coat: '#5d6fe0',
      shade: '#2b2f7a',
      pants: '#2e2a55',
      boot: '#3a2d5c',
      pack: '#5b3aa0',
      packLight: '#8f6be0',
      strap: '#c9a24a',
      trim: '#ffd76a',
      scarf: '#9b5cf0',
      hair: ['#9b5628', '#422820'],
    },
  },
  {
    id: 'magma',
    name: 'Explorador de Magma',
    rarity: 'legendary',
    price: 1200,
    art: 'assets/ui/skin-magma.webp',
    desc: 'Armadura forjada na Forja Vulcânica, com veios de lava viva.',
    colors: {
      kit: 'magma',
      top: '#4a3030',
      bottom: '#1e1414',
      rim: '#ff9b3d',
      coat: '#433232',
      shade: '#1a1212',
      pants: '#2a2222',
      boot: '#1e1616',
      pack: '#6b2a18',
      packLight: '#c4572d',
      strap: '#ff8a3c',
      trim: '#ffcf5a',
      scarf: '#e0452a',
      hair: ['#9b5628', '#422820'],
    },
  },
  // ----- Ganhas com conquistas: dão um objetivo para as estrelas e para o Infinito -----
  {
    id: 'ranger',
    name: 'Guarda-Florestal',
    rarity: 'rare',
    price: 0,
    art: '',
    earn: 'skin:ranger',
    desc: 'Uniforme de quem conhece cada raiz do Bosque Perdido.',
    colors: {
      kit: 'ranger',
      top: '#5d8a40',
      bottom: '#2f4f24',
      rim: '#b4e07e',
      coat: '#86b45e',
      shade: '#466e34',
      pants: '#3d3b2b',
      boot: '#4c3424',
      pack: '#6b5232',
      packLight: '#9e7e4a',
      strap: '#5a3a22',
      trim: '#ecd27c',
      scarf: '#e6a43a',
      hair: ['#6b3a1e', '#2e1a10'],
    },
  },
  {
    id: 'frost',
    name: 'Sentinela do Gelo',
    rarity: 'epic',
    price: 0,
    art: '',
    earn: 'skin:frost',
    desc: 'Armadura de gelo eterno dada a quem atravessou os Picos Congelados.',
    colors: {
      kit: 'frost',
      top: '#a8def4',
      bottom: '#3e7fae',
      rim: '#effcff',
      coat: '#d4eef9',
      shade: '#82b4d0',
      pants: '#2e4a6a',
      boot: '#3a4a5e',
      pack: '#4f6f8f',
      packLight: '#88aac8',
      strap: '#2f4f6f',
      trim: '#c4f5ff',
      scarf: '#2fa0d8',
      hair: ['#eef6ff', '#9ab0c8'],
    },
  },
  {
    id: 'legend',
    name: 'Lenda do Abismo',
    rarity: 'legendary',
    price: 0,
    art: '',
    earn: 'skin:legend',
    desc: 'Só quem desceu 25 cavernas sem parar veste o manto da noite.',
    colors: {
      kit: 'legend',
      top: '#2a2346',
      bottom: '#120e22',
      rim: '#ffd76a',
      coat: '#34295e',
      shade: '#191232',
      pants: '#1c1834',
      boot: '#141024',
      pack: '#3c2c6c',
      packLight: '#6c4cb2',
      strap: '#ffd76a',
      trim: '#fff0a0',
      scarf: '#59e0ff',
      hair: ['#3a2a5a', '#1a1030'],
    },
  },
];

export const PICKS: PickDef[] = [
  { id: 'basic', name: 'Básica', rarity: 'common', price: 0, art: 'assets/ui/pick-basic.webp', colors: { metal: '#cfdee3', handle: '#a56e46' } },
  { id: 'crystal', name: 'Cristalina', rarity: 'rare', price: 250, art: 'assets/ui/pick-crystal.webp', colors: { metal: '#7fe6ff', handle: '#6a4a2e', kit: 'crystal' } },
  { id: 'magma', name: 'Vulcânica', rarity: 'epic', price: 500, art: 'assets/ui/pick-magma.webp', colors: { metal: '#ff8a3c', handle: '#2a1a1a', kit: 'magma' } },
  { id: 'guardian', name: 'Guardião', rarity: 'legendary', price: 1000, art: 'assets/ui/pick-guardian.webp', colors: { metal: '#ffd76a', handle: '#5a2a5a', kit: 'guardian' } },
  { id: 'master', name: 'Do Mestre', rarity: 'epic', price: 0, art: '', earn: 'pick:master', colors: { metal: '#b8fff0', handle: '#3a2a4a', kit: 'master' } },
];

export const skinById = (id: string) => SKINS.find((s) => s.id === id) ?? SKINS[0];
export const pickById = (id: string) => PICKS.find((p) => p.id === id) ?? PICKS[0];
