import { App } from '@capacitor/app';
import { Capacitor } from '@capacitor/core';
import { Haptics, ImpactStyle, NotificationType } from '@capacitor/haptics';
import { Preferences } from '@capacitor/preferences';
import { SplashScreen } from '@capacitor/splash-screen';
import { StatusBar } from '@capacitor/status-bar';

/** Integração com o Android via Capacitor, com alternativas para o navegador. */
export const isNative = Capacitor.isNativePlatform();

let hapticsOn = true;
export const setHaptics = (on: boolean) => (hapticsOn = on);

export function haptic(kind: 'light' | 'medium' | 'heavy' | 'success' | 'error') {
  if (!hapticsOn) return;
  if (isNative) {
    if (kind === 'success') Haptics.notification({ type: NotificationType.Success }).catch(() => {});
    else if (kind === 'error') Haptics.notification({ type: NotificationType.Error }).catch(() => {});
    else
      Haptics.impact({
        style: kind === 'light' ? ImpactStyle.Light : kind === 'medium' ? ImpactStyle.Medium : ImpactStyle.Heavy,
      }).catch(() => {});
    return;
  }
  const ms = { light: 8, medium: 18, heavy: 35, success: [12, 40, 12], error: [40, 30, 60] }[kind];
  try {
    navigator.vibrate?.(ms);
  } catch {
    /* sem vibração */
  }
}

export async function storageGet(key: string): Promise<string | null> {
  if (isNative) {
    const { value } = await Preferences.get({ key });
    if (value !== null) return value;
  }
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

export function storageSet(key: string, value: string) {
  try {
    localStorage.setItem(key, value);
  } catch {
    /* armazenamento cheio ou bloqueado */
  }
  if (isNative) Preferences.set({ key, value }).catch(() => {});
}

/** Igual a storageSet, mas espera gravar de verdade (antes de recarregar o app). */
export async function storageSetNow(key: string, value: string) {
  try {
    localStorage.setItem(key, value);
  } catch {
    /* armazenamento cheio ou bloqueado */
  }
  if (isNative) await Preferences.set({ key, value }).catch(() => {});
}

/*
 * Botão "voltar" do celular na versão web/instalada.
 * O navegador não tem um evento de "voltar" como o app: ele simplesmente volta uma página no
 * histórico e, como o jogo é uma página só, sai do jogo. Para segurar isso, deixamos sempre uma
 * "página falsa" a mais no histórico: o voltar consome essa página (evento popstate), o jogo
 * faz o voltar dele (fecha janela, volta uma tela, pergunta se quer sair) e põe outra no lugar.
 * O Chrome ignora páginas criadas sem toque do jogador, por isso a primeira é criada no 1º toque.
 */
let trapped = false;
let leavingAt = 0;
function trapBack() {
  if (trapped || isNative) return;
  if (leavingAt && Date.now() - leavingAt < 2500) return;
  leavingAt = 0;
  history.pushState({ abismo: true }, '');
  trapped = true;
}

export async function initPlatform(onBack: () => void, onPause: () => void) {
  if (!isNative) {
    document.addEventListener('visibilitychange', () => document.hidden && onPause());
    document.addEventListener('pointerdown', trapBack, { capture: true, passive: true });
    window.addEventListener('popstate', () => {
      // Confirmou "Sair": deixa o próximo voltar fechar de verdade.
      if (leavingAt) return;
      trapped = false;
      onBack();
      trapBack();
    });
    return;
  }
  StatusBar.hide().catch(() => {});
  App.addListener('backButton', onBack);
  App.addListener('pause', onPause);
  SplashScreen.hide().catch(() => {});
}

/**
 * Sair do jogo. No app, fecha. Na web não dá para fechar a aba/app por código:
 * tira a "página falsa" do histórico para o próximo voltar sair de verdade.
 * Retorna false quando o jogador ainda precisa tocar em voltar mais uma vez.
 */
export function exitApp(): boolean {
  if (isNative) {
    App.exitApp();
    return true;
  }
  leavingAt = Date.now();
  if (trapped) {
    trapped = false;
    history.back();
  }
  window.close();
  return false;
}
