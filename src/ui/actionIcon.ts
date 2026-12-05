export type ActionIcon =
  | 'pause' | 'back' | 'close' | 'undo' | 'restart' | 'exit'
  | 'key' | 'life' | 'star' | 'friends' | 'wait' | 'blast' | 'alert' | 'play';

/** Ícone decorativo. O rótulo fica no botão ou no texto que acompanha o ícone. */
export const actionIcon = (name: ActionIcon) =>
  `<span class="ai ai-${name}" aria-hidden="true"></span>`;
