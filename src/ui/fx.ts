import { GEM_ART } from '../game/assetPaths.ts';
import { sfx } from '../game/audio.ts';
import { haptic } from '../game/platform.ts';
import { save } from '../game/save.ts';
import { prefersReducedMotion } from '../game/visualMotion.ts';

/** O saldo real muda antes da animação; só o que ainda está em trânsito fica fora do contador. */
let gemPending = 0;
let gemLocks = 0;
export const gemCounterLocked = () => gemLocks > 0;

function paintGemCounter() {
  for (const el of document.querySelectorAll<HTMLElement>('[data-gems]')) {
    el.textContent = String(save.diamonds - gemPending);
  }
}

/** Cada prêmio guarda a sua própria parcela: um efeito não sobrescreve o saldo de outro. */
function reserveGems(amount: number) {
  let pending = amount;
  let released = false;
  gemPending += pending;
  gemLocks++;
  paintGemCounter();
  const update = (next: number) => {
    gemPending += next - pending;
    pending = next;
    paintGemCounter();
  };
  return {
    arrive: (remaining: number) => { if (!released) update(remaining); },
    release: () => {
      if (released) return;
      released = true;
      gemLocks--;
      update(0);
    },
  };
}

/** Mantém o saldo anterior enquanto um prêmio (ex.: check-in) espera ser coletado. */
export function holdGemCounter(amount: number): () => void {
  return amount > 0 ? reserveGems(amount).release : () => {};
}

function layer(): HTMLElement {
  let el = document.getElementById('fx');
  if (!el) {
    el = document.createElement('div');
    el.id = 'fx';
    el.setAttribute('aria-hidden', 'true');
    (document.getElementById('app') ?? document.body).appendChild(el);
  }
  return el;
}

type Pt = { x: number; y: number };

const centerOf = (from?: Element | Pt | null): Pt => {
  if (from) {
    if (!('getBoundingClientRect' in from)) return from;
    const r = from.getBoundingClientRect();
    if (r.width || r.height) return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
  }
  return { x: innerWidth / 2, y: innerHeight * 0.45 };
};

function gemTarget(): HTMLElement | null {
  const num = [...document.querySelectorAll<HTMLElement>('[data-gems]')].find((el) => el.offsetParent);
  return num?.closest<HTMLElement>('.res') ?? num ?? null;
}

const rand = (a: number, b: number) => a + Math.random() * (b - a);
const motionOkay = () => !prefersReducedMotion() && typeof Element.prototype.animate === 'function';

function place(el: HTMLElement, point: Pt) {
  el.style.left = `${point.x}px`;
  el.style.top = `${point.y}px`;
  layer().appendChild(el);
  return el;
}

/** Animações transitórias retiram seu elemento até em caso de cancelamento ou interrupção. */
function transient(el: HTMLElement, frames: Keyframe[], duration: number, delay = 0): Promise<boolean> {
  try {
    const anim = el.animate(frames, { duration, delay, easing: 'ease-out', fill: 'backwards' });
    return new Promise((resolve) => {
      const done = (finished: boolean) => {
        window.clearTimeout(timeout);
        el.remove();
        resolve(finished);
      };
      // Também cuida de animações suspensas, sem deixar o contador bloqueado.
      const timeout = window.setTimeout(() => {
        anim.cancel();
        done(false);
      }, duration + delay + 250);
      void anim.finished.then(() => done(true), () => done(false));
    });
  } catch {
    el.remove();
    return Promise.resolve(false);
  }
}

function floatLabel(p: Pt, amount: number) {
  const el = document.createElement('div');
  el.className = 'fx-label';
  el.innerHTML = `<img src="${GEM_ART}" alt="">+${amount}`;
  void transient(place(el, p), [
    { transform: 'translate(-50%, -55%) scale(.92)', opacity: 0 },
    { transform: 'translate(-50%, -85%) scale(1.04)', opacity: 1, offset: 0.2 },
    { transform: 'translate(-50%, -97%)', opacity: 1, offset: 0.65 },
    { transform: 'translate(-50%, -124%)', opacity: 0 },
  ], 780);
}

function flash(p: Pt) {
  const el = document.createElement('div');
  el.className = 'fx-flash';
  void transient(place(el, p), [
    { transform: 'translate(-50%, -50%) scale(.44)', opacity: 0.65 },
    { transform: 'translate(-50%, -50%) scale(1.07) rotate(12deg)', opacity: 0 },
  ], 390);
}

function sparkles(p: Pt, n = 4) {
  for (let i = 0; i < n; i++) {
    const el = document.createElement('i');
    el.className = 'fx-spark';
    const a = rand(0, Math.PI * 2);
    const d = rand(18, 46);
    void transient(place(el, p), [
      { transform: 'translate(-50%, -50%) scale(.8)', opacity: 0.9 },
      { transform: `translate(calc(-50% + ${Math.cos(a) * d}px), calc(-50% + ${Math.sin(a) * d + 12}px)) scale(.3)`, opacity: 0 },
    ], rand(260, 450));
  }
}

const glowTimers = new WeakMap<HTMLElement, number>();
function settleTarget(target: HTMLElement | null) {
  if (!target?.isConnected) return;
  window.clearTimeout(glowTimers.get(target));
  target.classList.add('fx-glow');
  const timer = window.setTimeout(() => {
    glowTimers.delete(target);
    target.classList.remove('fx-glow');
  }, 380);
  glowTimers.set(target, timer);
}

function flyGem(origin: Pt, end: Pt, i: number): Promise<boolean> {
  const el = document.createElement('img');
  el.src = GEM_ART;
  el.alt = '';
  el.className = 'fx-gem';
  const angle = rand(0, Math.PI * 2);
  const spread = rand(19, 39);
  const dx = Math.cos(angle) * spread;
  const dy = Math.sin(angle) * spread - 13;
  const ex = end.x - origin.x;
  const ey = end.y - origin.y;
  const cx = dx + (ex - dx) * 0.4 + rand(-23, 23);
  const cy = Math.min(dy, ey) - rand(16, 36);
  const frame = (x: number, y: number, scale: number) =>
    `translate(calc(-50% + ${x}px), calc(-50% + ${y}px)) scale(${scale})`;
  const frames: Keyframe[] = [
    { transform: frame(0, 0, 0.45), opacity: 0 },
    { transform: frame(dx, dy, 1.04), opacity: 1, offset: 0.24 },
  ];
  for (let k = 1; k <= 5; k++) {
    const t = k / 5;
    const m = 1 - t;
    frames.push({
      transform: frame(m * m * dx + 2 * m * t * cx + t * t * ex, m * m * dy + 2 * m * t * cy + t * t * ey, 1.04 - t * 0.45),
      opacity: 1,
      offset: 0.24 + t * 0.76,
    });
  }
  return transient(place(el, origin), frames, 510 + i * 32, i * 19);
}

let activeBursts = 0;

/** O prêmio já está somado em save.diamonds; esta função só coreografa a apresentação. */
export async function gemBurst(amount: number, from?: Element | Pt | null, opts: { label?: boolean } = {}): Promise<void> {
  if (amount <= 0) return;
  const target = gemTarget();
  sfx('rare');
  haptic('medium');
  if (!motionOkay() || activeBursts >= 2) {
    paintGemCounter();
    settleTarget(target);
    haptic('success');
    return;
  }

  const origin = centerOf(from);
  // Sem barra visível (por exemplo, durante uma partida), o prêmio fica na origem.
  const reserve = target ? reserveGems(amount) : null;
  activeBursts++;
  try {
    if (opts.label !== false) floatLabel(origin, amount);
    flash(origin);
    sparkles(origin);
    if (target) {
      const end = centerOf(target.querySelector('img') ?? target);
      const count = Math.max(3, Math.min(7, Math.round(2 + Math.sqrt(amount))));
      let arrived = 0;
      await Promise.all(Array.from({ length: count }, (_, i) => flyGem(origin, end, i).then((finished) => {
        arrived++;
        reserve?.arrive(amount - Math.round(amount * arrived / count));
        if (!finished || prefersReducedMotion()) return;
        if (arrived % 2 === 1 || arrived === count) sfx('gem', Math.min(7, arrived));
        if (arrived % 3 === 0) haptic('light');
      })));
    } else {
      paintGemCounter();
    }
  } finally {
    activeBursts--;
    reserve?.release();
    settleTarget(gemTarget());
    haptic('success');
  }
}

/** Faz um número avançar junto ao efeito de prêmio, sem repetir tiques para o mesmo valor. */
export function countUp(el: HTMLElement, to: number, ms = 420, from = 0) {
  if (!motionOkay() || ms <= 0) {
    el.textContent = String(to);
    return;
  }
  const start = performance.now();
  let last = from;
  let lastTick = -1;
  const step = (now: number) => {
    if (!el.isConnected || prefersReducedMotion()) {
      el.textContent = String(to);
      return;
    }
    const t = Math.min(1, Math.max(0, (now - start) / ms));
    const v = Math.round(from + (to - from) * (1 - (1 - t) ** 2));
    if (v !== last || t === 1) el.textContent = String(v);
    const tick = Math.floor(t * 4);
    if (v !== last && tick !== lastTick && t < 1) {
      lastTick = tick;
      sfx('gem', tick);
    }
    last = v;
    if (t < 1) requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
}

export function animateRewards(root: HTMLElement, delay = 350) {
  root.querySelectorAll<HTMLElement>('[data-gems-reward]').forEach((chip, i) => {
    const n = Number(chip.dataset.gemsReward);
    const num = chip.querySelector<HTMLElement>('b') ?? chip;
    if (!motionOkay()) {
      num.textContent = String(n);
      haptic('medium');
      return;
    }
    num.textContent = '0';
    setTimeout(() => {
      if (!root.isConnected || root.hidden || !chip.isConnected || !motionOkay()) {
        num.textContent = String(n);
        if (chip.isConnected && !root.hidden) haptic('medium');
        return;
      }
      chip.classList.add('fx-pop');
      sparkles(centerOf(chip), 3);
      haptic('medium');
      countUp(num, n, 360 + Math.min(130, n * 3));
    }, delay + i * 170);
  });
}

/** Mostra a perda de um recurso, sem sacudir o próprio botão de ação. */
export function costPop(anchor: Element | null | undefined, html: string) {
  if (!anchor) return;
  const el = document.createElement('div');
  el.className = 'fx-cost';
  el.innerHTML = html;
  place(el, centerOf(anchor));
  if (!motionOkay()) {
    el.style.transform = 'translate(-50%, -125%)';
    window.setTimeout(() => el.remove(), 480);
    return;
  }
  void transient(el, [
    { transform: 'translate(-50%, -60%) scale(.94)', opacity: 0 },
    { transform: 'translate(-50%, -116%)', opacity: 1, offset: 0.18 },
    { transform: 'translate(-50%, -125%)', opacity: 1, offset: 0.75 },
    { transform: 'translate(-50%, -145%)', opacity: 0 },
  ], 900);
}
