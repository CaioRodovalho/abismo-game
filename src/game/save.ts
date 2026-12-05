import type { CardId } from '../core/cards.ts';
import type { RegionId } from '../core/types.ts';
import { REGION_ORDER } from './regions.ts';
import { storageGet, storageSet, storageSetNow } from './platform.ts';

const KEY = 'abismo-v6';

export interface SaveData {
  v: 6;
  name: string;
  xp: number;
  diamonds: number;
  /** Energia atual (máx. 5). */
  energy: number;
  /** Legado (v6): não é mais usado. */
  energyEmptyAt: number;
  /** Início da contagem do próximo ponto de energia (0 = cheia). */
  energyAt: number;
  /** Recargas pagas hoje (o preço dobra a cada uma). */
  refills: number;
  refillDay: string;
  stars: Record<string, number>;
  moves: Record<string, number>;
  unlocked: RegionId[];
  /** Legado (até v7.2): recorde do Infinito por camada. */
  expeditionBest: Partial<Record<RegionId, number>>;
  /** Recorde do Modo Infinito (camadas misturadas). */
  infiniteBest: number;
  /** Desafios da semana concluídos (contagem começa na v7.3). */
  specialWins: number;
  /** Modo Juntos: estrelas por fase. */
  coop: { stars: Record<string, number> };
  seenMechanics: string[];
  cardsFound: CardId[];
  freeHints: number;
  skin: string;
  skins: string[];
  pick: string;
  picks: string[];
  relics: Record<string, number>;
  achievements: string[];
  missions: { day: string; progress: Record<string, number>; claimed: string[] };
  daily: { day: string; status: 'none' | 'playing' | 'won' | 'lost' };
  dailyWins: number;
  event: { id: number; points: number; claimed: number[] };
  specials: { day: string; status: Record<string, 'won' | 'lost'> };
  chestDay: string;
  /** Check-in diário: último dia resgatado e dias seguidos no ciclo de 7. */
  checkin: { day: string; streak: number };
  /** Trilha dos Cristais do Abismo (cristais vêm só do check-in). */
  crystals: { cycle: number; points: number; claimed: number[] };
  stats: { caves: number; digs: number; gems: number };
  settings: { sound: boolean; music: boolean; haptics: boolean; notify: boolean };
  /** Resultado de hoje no Puzzle do dia (para o placar online; reenviado se faltar internet). */
  dailyLog: { day: string; won: boolean; gestures: number; timeMs: number; sent: boolean } | null;
  /** Até quando não mostrar o convite de instalar na tela inicial ("agora não"). */
  installSnooze: number;
  /** Quando o progresso mudou pela última vez (ms). Decide qual save vence na nuvem. */
  savedAt: number;
  /** Modo Criativo: rascunhos, cavernas de outros já vencidas e prêmios do criador já pagos. */
  creative: CreativeSave;
  /** Última fase ainda não concluída em que o jogador entrou (é onde o explorador fica na Descida). */
  lastPlayed: { region: RegionId; index: number } | null;
  /** Regiões que o jogador já viu anunciadas (as que chegam numa atualização ganham aviso). */
  seenRegions: RegionId[];
  /** Regiões liberadas cuja comemoração ("Nova região liberada") já apareceu. */
  seenOpen: RegionId[];
  /** Já perguntamos se quer notificações na versão instalada (só uma vez). */
  pushAsked: boolean;
  /** Já mostramos a dica do modo escuro da Internet Samsung (só uma vez). */
  samsungTip: boolean;
  /** Já mostramos o convite "Guarde seu progresso" depois das primeiras fases. */
  guestNudged: boolean;
  /** Dia (AAAA-MM-DD) do último aviso de "sua conta some em X dias". */
  guestNudgeDay: string;
  /** Dias seguidos vencendo pelo menos uma caverna (qualquer modo). */
  streak: { day: string; days: number; best: number };
  /** Regiões com 3 estrelas em todas as fases cujo prêmio de maestria já foi pego. */
  mastery: RegionId[];
  /** Modos já liberados e anunciados (Infinito, Puzzle do dia, Jogar junto, Desafios, Criativo). */
  features: string[];
}

/** Região mais nova do jogo: quem já jogava antes dela recebe o aviso de que chegou. */
const NEWEST: RegionId[] = ['ruins'];

export interface CaveDraft {
  id: string;
  name: string;
  region: RegionId;
  rows: string[];
  /** Movimentos com que o criador venceu (só vale se as linhas não mudaram depois do teste). */
  tested?: { moves: number; key: string };
  /** Já publicada (id no servidor). */
  publishedId?: number;
  updatedAt: number;
}

export interface CreativeSave {
  drafts: CaveDraft[];
  /** Cavernas de outros jogadores já vencidas (id → melhor número de movimentos). */
  won: Record<string, number>;
  /** Vitórias já pagas ao criador, por caverna publicada. */
  paid: Record<string, number>;
  payDay: string;
  paidToday: number;
}

export const fresh = (): SaveData => ({
  v: 6,
  name: '',
  xp: 0,
  diamonds: 40,
  energy: 8,
  energyEmptyAt: 0,
  energyAt: 0,
  refills: 0,
  refillDay: '',
  stars: {},
  moves: {},
  unlocked: ['forest'],
  expeditionBest: {},
  infiniteBest: 0,
  specialWins: 0,
  coop: { stars: {} },
  seenMechanics: [],
  cardsFound: [],
  freeHints: 3,
  skin: 'classic',
  skins: ['classic'],
  pick: 'basic',
  picks: ['basic'],
  relics: {},
  achievements: [],
  missions: { day: '', progress: {}, claimed: [] },
  daily: { day: '', status: 'none' },
  dailyWins: 0,
  event: { id: -1, points: 0, claimed: [] },
  specials: { day: '', status: {} },
  chestDay: '',
  checkin: { day: '', streak: 0 },
  crystals: { cycle: 0, points: 0, claimed: [] },
  stats: { caves: 0, digs: 0, gems: 0 },
  settings: { sound: true, music: true, haptics: true, notify: true },
  dailyLog: null,
  installSnooze: 0,
  savedAt: 0,
  creative: { drafts: [], won: {}, paid: {}, payDay: '', paidToday: 0 },
  lastPlayed: null,
  seenRegions: [...REGION_ORDER],
  seenOpen: ['forest'],
  pushAsked: false,
  samsungTip: false,
  guestNudged: false,
  guestNudgeDay: '',
  streak: { day: '', days: 0, best: 0 },
  mastery: [],
  features: [],
});

export let save: SaveData = fresh();

/** Junta um save lido (do aparelho ou da nuvem) com os campos padrão das versões novas. */
function hydrate(data: Partial<SaveData>): SaveData {
  return {
    ...fresh(),
    ...data,
    stats: { ...fresh().stats, ...data.stats },
    settings: { ...fresh().settings, ...data.settings },
    coop: { stars: { ...data.coop?.stars } },
    creative: { ...fresh().creative, ...data.creative },
    // Saves de antes destes campos: as regiões antigas já eram conhecidas e as liberadas já comemoradas.
    seenRegions: data.seenRegions ?? REGION_ORDER.filter((r) => !NEWEST.includes(r)),
    seenOpen: data.seenOpen ?? [...(data.unlocked ?? ['forest'])],
    // Quem já jogava antes da liberação aos poucos continua com tudo aberto (e sem avisos).
    features: data.features ?? (Object.keys(data.stars ?? {}).length ? ['infinite', 'daily', 'together', 'specials', 'creative'] : []),
  } as SaveData;
}

export async function loadSave() {
  const raw = await storageGet(KEY);
  if (raw) {
    try {
      save = hydrate(JSON.parse(raw));
      migrateInfinite();
      return;
    } catch {
      /* save corrompido: começa do zero */
    }
  }
  // Migra o progresso da versão 5.
  const old = await storageGet('abismo-v5');
  if (old) {
    try {
      const o = JSON.parse(old);
      if (Number.isFinite(o.diamonds)) save.diamonds = Math.max(0, Math.floor(o.diamonds));
      if (typeof o.playerName === 'string') save.name = o.playerName.slice(0, 16);
      if (Number.isFinite(o.playerXP)) save.xp = Math.max(0, Math.floor(o.playerXP));
      if (Array.isArray(o.unlockedRegions)) {
        save.unlocked = ['forest', ...o.unlockedRegions.filter((r: string) => ['ice', 'fire', 'crystal'].includes(r))];
      }
      save.settings.sound = !o.muted;
      save.settings.music = !o.musicMuted;
    } catch {
      /* ignora */
    }
  }
  persist();
}

/**
 * O Infinito era separado por camada; agora é um só.
 * O recorde vira o maior de todos e as conquistas de profundidade já pegas continuam pegas.
 */
function migrateInfinite() {
  const old = Object.values(save.expeditionBest).filter((n): n is number => Number.isFinite(n));
  save.infiniteBest = Math.max(save.infiniteBest || 0, 0, ...old);
  for (const id of save.achievements) {
    const m = /^depth-[a-z]+-(\d+)$/.exec(id);
    if (m && !save.achievements.includes(`depth-${m[1]}`)) save.achievements.push(`depth-${m[1]}`);
  }
}

let timer = 0;
const listeners: (() => void)[] = [];
/** Avisa quando o progresso muda (a nuvem usa isso para subir o save). */
export const onPersist = (fn: () => void) => listeners.push(fn);

export function persist() {
  save.savedAt = Date.now();
  clearTimeout(timer);
  timer = window.setTimeout(() => {
    storageSet(KEY, JSON.stringify(save));
    for (const fn of listeners) fn();
  }, 120);
}

/**
 * Troca o progresso inteiro (veio da nuvem) e grava já no aparelho.
 * Quem chama recarrega o app logo depois, para todas as telas lerem o save novo.
 */
export async function replaceSave(data: Partial<SaveData>) {
  clearTimeout(timer);
  save = hydrate(data);
  migrateInfinite();
  await storageSetNow(KEY, JSON.stringify(save));
}

/** Um save que ainda não tem progresso de verdade (aparelho novo). */
export const isBlankSave = (d: Partial<SaveData> = save) =>
  !d.xp && !Object.keys(d.stars ?? {}).length && !d.infiniteBest && (d.skins?.length ?? 1) <= 1 && !d.dailyWins;

export function resetSave() {
  const name = save.name;
  save = { ...fresh(), name };
  persist();
}
