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

export async function initPlatform(onBack: () => void, onPause: () => void) {
  if (!isNative) {
    document.addEventListener('visibilitychange', () => document.hidden && onPause());
    return;
  }
  StatusBar.hide().catch(() => {});
  App.addListener('backButton', onBack);
  App.addListener('pause', onPause);
  SplashScreen.hide().catch(() => {});
}

export function exitApp() {
  if (isNative) App.exitApp();
}
