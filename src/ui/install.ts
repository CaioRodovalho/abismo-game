import { sfx } from '../game/audio.ts';
import { haptic, isNative } from '../game/platform.ts';
import { persist, save } from '../game/save.ts';
import { closeModal, modalOpen, openModal, toast } from './dom.ts';

/**
 * Convite para instalar a versão web na tela inicial (PWA).
 * Android/Chrome: usa o pedido nativo do navegador. iPhone: mostra o passo a passo do Safari.
 * Nunca aparece no app Android (Capacitor) nem quando o jogo já está instalado.
 */

interface InstallPrompt extends Event {
  prompt(): Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

let deferred: InstallPrompt | null = null;
let shownThisSession = false;
/** Chamado quando o navegador libera a instalação (para mostrar o convite na hora certa). */
let onReady: (() => void) | null = null;
const SNOOZE_MS = 3 * 24 * 60 * 60 * 1000;

export const isStandalone = () => matchMedia('(display-mode: standalone)').matches || (navigator as unknown as { standalone?: boolean }).standalone === true;
const isIOS = () => /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);

export function initInstall(ready: () => void) {
  if (isNative) return;
  onReady = ready;
  if (import.meta.env.PROD && 'serviceWorker' in navigator) {
    navigator.serviceWorker.register('sw.js').catch(() => {});
  }
  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    deferred = e as InstallPrompt;
    onReady?.();
  });
  window.addEventListener('appinstalled', () => {
    deferred = null;
    save.installSnooze = Number.MAX_SAFE_INTEGER;
    persist();
    toast('Abismo instalado na tela inicial!');
  });
}

/** Dá para instalar agora (ignorando o "agora não")? */
export const canInstall = () => !isNative && !isStandalone() && (!!deferred || isIOS());

/** Mostra o convite no início, uma vez por sessão, se não foi adiado recentemente. */
export function maybeOfferInstall() {
  if (shownThisSession || !canInstall() || modalOpen() || Date.now() < (save.installSnooze ?? 0)) return;
  shownThisSession = true;
  setTimeout(() => {
    if (!modalOpen() && !document.querySelector('#screen[hidden]')) installSheet();
  }, 900);
}

/** Ficha "Instale o Abismo" (também aberta pelos Ajustes). */
export function installSheet() {
  const ios = !deferred && isIOS();
  openModal(
    `<span class="sh-grip"></span>
     <img class="inst-icon" src="icons/icon-192.png" alt="">
     <h2>Instale o Abismo</h2>
     <p>Adicione o jogo à tela inicial: abre em tela cheia, carrega mais rápido e funciona sem internet.</p>
     ${
       ios
         ? `<ol class="inst-steps">
              <li><span>1</span>Toque em <b>Compartilhar</b> <i class="ios-share" aria-hidden="true"></i> na barra do Safari.</li>
              <li><span>2</span>Escolha <b>Adicionar à Tela de Início</b>.</li>
              <li><span>3</span>Toque em <b>Adicionar</b>. Pronto!</li>
            </ol>
            <button class="btn gold big" data-act="later" style="width:100%">Entendi</button>`
         : `<button class="btn gold big" data-act="install" style="width:100%">📲 Adicionar à tela inicial</button>
            <button class="btn stone" data-act="later" style="width:100%;margin-top:10px">Agora não</button>`
     }`,
    {
      install: async () => {
        if (!deferred) return closeModal();
        const ev = deferred;
        deferred = null;
        closeModal();
        await ev.prompt();
        const { outcome } = await ev.userChoice;
        if (outcome === 'accepted') {
          sfx('win');
          haptic('success');
        } else snooze();
      },
      later: () => {
        snooze();
        closeModal();
      },
    },
    { cls: 'sheet install' },
  );
}

function snooze() {
  save.installSnooze = Date.now() + SNOOZE_MS;
  persist();
}
