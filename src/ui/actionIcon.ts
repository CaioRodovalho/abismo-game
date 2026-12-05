export type ActionIcon =
  | 'pause' | 'back' | 'close' | 'undo' | 'restart' | 'exit'
  | 'key' | 'life' | 'star' | 'friends' | 'wait' | 'blast' | 'alert' | 'play'
  | 'pickaxe' | 'clock' | 'armor' | 'cards' | 'map' | 'gear'
  | 'sound' | 'music' | 'haptics' | 'bell' | 'code' | 'clipboard'
  | 'edit' | 'delete' | 'share' | 'broom' | 'badge' | 'xp' | 'motion';

/** Ícone decorativo. O rótulo fica no botão ou no texto que acompanha o ícone. */
export const actionIcon = (name: ActionIcon) =>
  `<span class="ai ai-${name}" aria-hidden="true"></span>`;
