import '@fontsource/lilita-one/400.css';
import '@fontsource/nunito/700.css';
import '@fontsource/nunito/800.css';
import '@fontsource/nunito/900.css';
import * as Phaser from 'phaser';
import { audioRunning, configureAudio, suspendAudio, unlockAudio } from './game/audio.ts';
import { BoardScene } from './game/BoardScene.ts';
import { initNotifications, scheduleReminders } from './game/notify.ts';
import { syncWebPush } from './game/webpush.ts';
import { initPlatform, setHaptics } from './game/platform.ts';
import { loadSave, save } from './game/save.ts';
import { $, closeModal, modalOpen } from './ui/dom.ts';
import { initInstall, maybeOfferInstall } from './ui/install.ts';
import { pushStats } from './online/online.ts';
import { flushUpload, initAccount } from './online/account.ts';
import { chooseSave } from './ui/accountUi.ts';
import { editorBack } from './ui/creative.ts';
import { toast } from './ui/dom.ts';
import { nav } from './ui/nav.ts';
import { autoPause, inGame, initPlay, pause, playCampaign, playDaily, playExpedition, playSpecial, relayout } from './ui/play.ts';
import { backFromMenus, boardPage, checkInbox, codex, energyPage, home, joinFromLink, levels, mapPage, quitPrompt, refreshTop, revealRegion, roomPage, settings, shopPage, togetherPage } from './ui/screens.ts';
import { joinLobby, listenInvites, localMode, whoAmI } from './online/link.ts';
import { levelInfo } from './game/meta.ts';
import { onlineEnabled } from './online/online.ts';
import { showInvite } from './ui/together.ts';
import './style.css';
import './menu-parts.css';
import './menu.css';
import './ui-visual.css';
import './icon-kit.css';
import './game-hud.css';
import './ui/menu-polish.css';
import './social-editor.css';
import './boot.css';
import './map-markers.css';
import { prefersReducedMotion } from './game/visualMotion.ts';

/**
 * Rede de segurança para Android: se o app instalado ocupa a tela inteira (atrás da barra de
 * status e da barra de navegação) mas o navegador não informa as bordas seguras, reserva um
 * espaço em cima e embaixo para a barra do perfil e o menu de baixo não ficarem escondidos.
 */
function guardInsets() {
  const root = document.documentElement;
  if (!/Android/i.test(navigator.userAgent)) return;
  const probe = document.createElement('div');
  probe.style.cssText = 'position:fixed;top:0;left:0;padding-top:env(safe-area-inset-top,0px);padding-bottom:env(safe-area-inset-bottom,0px);visibility:hidden;pointer-events:none';
  document.body.appendChild(probe);
  const cs = getComputedStyle(probe);
  const reported = parseFloat(cs.paddingTop) + parseFloat(cs.paddingBottom);
  probe.remove();
  const fullBleed = window.innerHeight >= window.screen.height - 2;
  if (fullBleed && reported === 0) {
    root.style.setProperty('--sat', '28px');
    root.style.setProperty('--sab', '44px');
  } else {
    root.style.removeProperty('--sat');
    root.style.removeProperty('--sab');
  }
}

async function boot() {
  await loadSave();
  configureAudio(save.settings.sound, save.settings.music);
  setHaptics(save.settings.haptics);

  // O canvas roda na resolução física da tela (nítido em celulares com alta densidade).
  const dpr = () => Math.min(window.devicePixelRatio || 1, 3);
  const size = () => ({ w: Math.round(window.innerWidth * dpr()), h: Math.round(window.innerHeight * dpr()) });
  const scene = new BoardScene();
  const s0 = size();
  const game = new Phaser.Game({
    type: Phaser.AUTO,
    parent: 'game-root',
    transparent: true,
    scale: { mode: Phaser.Scale.NONE, width: s0.w, height: s0.h, zoom: 1 / dpr() },
    render: { antialias: true, powerPreference: 'high-performance' },
    input: { activePointers: 2 },
    banner: false,
    scene: [scene],
  });
  await document.fonts?.ready;
  await scene.whenReady();
  initPlay(scene);

  nav.home = home;
  nav.levels = levels;
  nav.unlocked = revealRegion;
  nav.board = () => boardPage();
  nav.codex = codex;
  nav.settings = settings;
  nav.playCampaign = playCampaign;
  nav.playExpedition = playExpedition;
  nav.playDaily = playDaily;
  nav.playSpecial = playSpecial;
  nav.map = mapPage;
  nav.energy = energyPage;
  nav.shop = shopPage;
  nav.refreshTop = refreshTop;
  nav.together = togetherPage;
  nav.room = roomPage;
  nav.back = () => {
    if (modalOpen()) {
      if (!$('#modal').classList.contains('blocking')) closeModal();
      return true;
    }
    if (inGame()) {
      pause();
      return true;
    }
    if (editorBack()) return true;
    if (backFromMenus()) return true;
    quitPrompt();
    return true;
  };

  let resizeRaf = 0;
  const onResize = () => {
    cancelAnimationFrame(resizeRaf);
    resizeRaf = requestAnimationFrame(() => {
      const s = size();
      game.scale.resize(s.w, s.h);
      game.scale.setZoom(1 / dpr());
      relayout();
    });
  };
  window.addEventListener('resize', onResize);
  window.addEventListener('resize', guardInsets);
  guardInsets();
  window.visualViewport?.addEventListener('resize', onResize);
  document.addEventListener('visibilitychange', () => {
    suspendAudio(document.hidden);
    // Ao voltar para o jogo, procura desafios novos de amigos.
    if (!document.hidden) void checkInbox();
    // Ao sair do app, publica os números para os amigos.
    else {
      void pushStats(true);
      void flushUpload();
      void syncWebPush();
    }
  });
  // Toque "completo" (soltar o dedo) é o que libera o áudio no celular; pointerdown sozinho não basta.
  // Fica ligado sempre: ao voltar do segundo plano, o próximo toque religa o som se precisar.
  for (const ev of ['pointerdown', 'pointerup', 'touchend', 'keydown'] as const) {
    document.addEventListener(ev, () => audioRunning() || unlockAudio(), { capture: true, passive: true });
  }
  // Evita zoom/rolagem acidentais no WebView.
  document.addEventListener('gesturestart', (e) => e.preventDefault());
  document.addEventListener('contextmenu', (e) => e.preventDefault());

  await initPlatform(
    () => nav.back(),
    () => {
      autoPause();
      void scheduleReminders();
      void syncWebPush();
    },
  );
  void initNotifications();
  initInstall(() => {
    if (!inGame()) maybeOfferInstall();
  });
  void checkInbox();
  // Jogar junto: entra na lista de quem está online e escuta convites.
  if (onlineEnabled() || localMode()) {
    void whoAmI({ name: save.name || 'Explorador', skin: save.skin, pick: save.pick }).then((me) => {
      if (!me) return;
      void joinLobby({ ...me, level: levelInfo().lv, room: null });
      void listenInvites(showInvite, me.id);
    });
  }
  scene.setRendering(false);
  home();
  dismissBoot();
  // Conta Google: volta do login, troca de aparelho e save na nuvem.
  void initAccount({ toast, choose: chooseSave });
  // Abriu por um link de sala (?sala=ABCD): entra direto.
  void joinFromLink();
}

function dismissBoot() {
  const el = $('#boot');
  el.setAttribute('aria-hidden', 'true');
  if (prefersReducedMotion()) {
    el.remove();
    return;
  }
  el.addEventListener('transitionend', (ev) => {
    if (ev.target === el && ev.propertyName === 'opacity') el.remove();
  });
  el.classList.add('boot-leave');
  // A transição não segura o jogo; este timer só limpa a camada se o evento falhar.
  window.setTimeout(() => el.remove(), 350);
}

void boot().catch((err) => {
  console.error('Falha ao abrir o Abismo', err);
  const el = document.querySelector('#boot');
  if (!el) return;
  el.classList.add('boot-error');
  $('#boot-status').textContent = 'Não deu para preparar a descida.';
  const retry = $<HTMLButtonElement>('#boot-retry');
  retry.hidden = false;
  retry.addEventListener('click', () => location.reload(), { once: true });
});
