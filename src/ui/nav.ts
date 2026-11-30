import type { RegionId } from '../core/types.ts';

/** Registro de navegação (evita importações circulares entre telas e partida). */
export const nav = {
  home: () => {},
  map: (_region?: RegionId) => {},
  levels: (_region?: RegionId) => {},
  /** Placar do Puzzle do dia (geral e amigos). */
  board: () => {},
  /** Volta ao mapa e comemora a camada recém-liberada. */
  unlocked: (_region: RegionId) => {},
  codex: () => {},
  settings: (_back: () => void, _inGame?: boolean) => {},
  energy: (_next?: () => void) => {},
  shop: () => {},
  playCampaign: (_region: RegionId, _index: number) => {},
  playExpedition: (_region: RegionId) => {},
  playDaily: () => {},
  playSpecial: (_id: string) => {},
  /** Atualiza números da barra superior (diamantes, energia, XP). */
  refreshTop: () => {},
  /** Ação do botão voltar do Android. Retorna false para sair do app. */
  back: (): boolean => false,
};
