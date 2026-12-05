import { GEM_ART } from '../game/assetPaths.ts';
import { sfx } from '../game/audio.ts';
import { haptic } from '../game/platform.ts';
import { save } from '../game/save.ts';

/**
 * Efeitos de recompensa: diamantes que explodem da origem, voam até o contador
 * da barra superior e fazem o número subir aos poucos, com som e vibração.
 * Tudo com Web Animations (transform/opacity), leve para celular.
 */

const GEM_SRC = GEM_ART;
/** Enquanto > 0, a barra superior não sobrescreve o número de diamantes. */
let gemLocks = 0;
export const gemCounterLocked = () => gemLocks > 0;

function layer(): HTMLElement {
  let el = document.getElementById('fx');
  if (!el) {
    el = document.createElement('div');
    el.id = 'fx';
    document.getElementById('app')!.appendChild(el);
  }
  return el;
}

type Pt = { x: number; y: number };

function centerOf(from?: Element | Pt | null): Pt {
  if (!from) return { x: innerWidth / 2, y: innerHeight * 0.45 };
  if ('getBoundingClientRect' in from) {
    const r = from.getBoundingClientRect();
    if (r.width || r.height) return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
    return { x: innerWidth / 2, y: innerHeight * 0.45 };
  }
  return from;
}

/**
 * Mantém o contador no valor antigo enquanto um prêmio é mostrado (ex.: modal de check-in).
 * Devolve a função que libera o contador.
 */
export function holdGemCounter(amount: number): () => void {
  if (amount <= 0) return () => {};
  gemLocks++;
  const old = save.diamonds - amount;
  for (const n of document.querySelectorAll<HTMLElement>('[data-gems]')) n.textContent = String(old);
  let done = false;
  return () => {
    if (done) return;
    done = true;
    gemLocks = Math.max(0, gemLocks - 1);
  };
}

/** Contador visível de diamantes (barra superior), se houver. */
function gemTarget(): { el: HTMLElement; num: HTMLElement } | null {
  const nums = [...document.querySelectorAll<HTMLElement>('[data-gems]')].filter((n) => n.offsetParent);
  const num = nums[0];
  if (!num) return null;
  return { el: (num.closest('.res') as HTMLElement) ?? num, num };
}

const rand = (a: number, b: number) => a + Math.random() * (b - a);

/** Rótulo grande "+N" que salta na origem. */
function floatLabel(p: Pt, text: string, cls = '') {
  const el = document.createElement('div');
  el.className = `fx-label ${cls}`;
  el.innerHTML = `<img src="${GEM_SRC}" alt="">${text}`;
  el.style.left = `${p.x}px`;
  el.style.top = `${p.y}px`;
  layer().appendChild(el);
  el.animate(
    [
      { transform: 'translate(-50%,-50%) scale(.3)', opacity: 0 },
      { transform: 'translate(-50%,-90%) scale(1.25)', opacity: 1, offset: 0.25 },
      { transform: 'translate(-50%,-110%) scale(1)', opacity: 1, offset: 0.7 },
      { transform: 'translate(-50%,-170%) scale(.9)', opacity: 0 },
    ],
    { duration: 1300, easing: 'ease-out' },
  ).onfinish = () => el.remove();
}

/** Anel de luz e raios na origem. */
function flash(p: Pt) {
  const el = document.createElement('div');
  el.className = 'fx-flash';
  el.style.left = `${p.x}px`;
  el.style.top = `${p.y}px`;
  layer().appendChild(el);
  el.animate(
    [
      { transform: 'translate(-50%,-50%) scale(.2) rotate(0deg)', opacity: 1 },
      { transform: 'translate(-50%,-50%) scale(1.5) rotate(40deg)', opacity: 0 },
    ],
    { duration: 650, easing: 'ease-out' },
  ).onfinish = () => el.remove();
}

/** Faíscas pequenas que caem da origem. */
function sparkles(p: Pt, n = 10) {
  for (let i = 0; i < n; i++) {
    const s = document.createElement('i');
    s.className = 'fx-spark';
    s.style.left = `${p.x}px`;
    s.style.top = `${p.y}px`;
    layer().appendChild(s);
    const a = rand(0, Math.PI * 2);
    const d = rand(30, 90);
    s.animate(
      [
        { transform: 'translate(-50%,-50%) scale(1)', opacity: 1 },
        { transform: `translate(calc(-50% + ${Math.cos(a) * d}px), calc(-50% + ${Math.sin(a) * d + 30}px)) scale(0)`, opacity: 0 },
      ],
      { duration: rand(500, 850), easing: 'ease-out' },
    ).onfinish = () => s.remove();
  }
}

function pulse(el: HTMLElement) {
  el.animate([{ transform: 'scale(1)' }, { transform: 'scale(1.22)' }, { transform: 'scale(1)' }], { duration: 180, easing: 'ease-out' });
}

/**
 * Animação principal de ganho de diamantes.
 * `amount` já deve estar somado em save.diamonds (o contador sobe do valor antigo até o novo).
 */
export function gemBurst(amount: number, from?: Element | Pt | null, opts: { label?: boolean } = {}): Promise<void> {
  if (amount <= 0) return Promise.resolve();
  const origin = centerOf(from);
  const target = gemTarget();
  const end = target ? centerOf(target.el.querySelector('img') ?? target.el) : { x: origin.x, y: origin.y - 160 };
  const count = Math.max(5, Math.min(16, Math.round(4 + Math.sqrt(amount) * 1.6)));
  const finalValue = save.diamonds;
  let shown = finalValue - amount;
  if (target) {
    gemLocks++;
    target.num.textContent = String(shown);
  }
  flash(origin);
  sparkles(origin, 12);
  if (opts.label !== false) floatLabel(origin, `+${amount}`);
  sfx('rare');
  haptic('medium');

  return new Promise((resolve) => {
    let arrived = 0;
    const per = amount / count;
    for (let i = 0; i < count; i++) {
      const g = document.createElement('img');
      g.src = GEM_SRC;
      g.className = 'fx-gem';
      g.alt = '';
      g.style.left = `${origin.x}px`;
      g.style.top = `${origin.y}px`;
      layer().appendChild(g);
      // Explosão para fora e depois voo em curva até o contador.
      const a = rand(0, Math.PI * 2);
      const r = rand(40, 100);
      const bx = Math.cos(a) * r;
      const by = Math.sin(a) * r * 0.8 - 20;
      const ex = end.x - origin.x;
      const ey = end.y - origin.y;
      const cx = bx + (ex - bx) * 0.3 + rand(-60, 60);
      const cy = Math.min(by, ey) - rand(40, 110);
      const frames: Keyframe[] = [{ transform: 'translate(-50%,-50%) scale(.2) rotate(0deg)', opacity: 0 }];
      frames.push({ transform: `translate(calc(-50% + ${bx}px), calc(-50% + ${by}px)) scale(1.25) rotate(${rand(-40, 40)}deg)`, opacity: 1, offset: 0.28 });
      const steps = 6;
      for (let k = 1; k <= steps; k++) {
        const t = k / steps;
        const x = (1 - t) * (1 - t) * bx + 2 * (1 - t) * t * cx + t * t * ex;
        const y = (1 - t) * (1 - t) * by + 2 * (1 - t) * t * cy + t * t * ey;
        frames.push({
          transform: `translate(calc(-50% + ${x}px), calc(-50% + ${y}px)) scale(${1.15 - t * 0.55}) rotate(${t * 360}deg)`,
          opacity: 1,
          offset: 0.38 + t * 0.62,
        });
      }
      const anim = g.animate(frames, { duration: 900 + i * 45, delay: i * 25, easing: 'cubic-bezier(.45,0,.35,1)', fill: 'forwards' });
      anim.onfinish = () => {
        g.remove();
        arrived++;
        shown = arrived === count ? finalValue : Math.min(finalValue, Math.round(finalValue - amount + per * arrived));
        if (target) {
          target.num.textContent = String(shown);
          pulse(target.el);
        }
        if (arrived % 2 === 1 || arrived === count) sfx('gem', Math.min(7, arrived));
        if (arrived % 3 === 0) haptic('light');
        if (arrived === count) {
          if (target) {
            gemLocks = Math.max(0, gemLocks - 1);
            target.el.classList.add('fx-glow');
            setTimeout(() => target.el.classList.remove('fx-glow'), 600);
          }
          haptic('success');
          resolve();
        }
      };
    }
  });
}

/** Faz um número subir de `from` até `to` (ex.: prêmio na tela de vitória), com tique de som. */
export function countUp(el: HTMLElement, to: number, ms = 700, from = 0) {
  const start = performance.now();
  let lastTick = -1;
  const step = (now: number) => {
    const t = Math.min(1, (now - start) / ms);
    const v = Math.round(from + (to - from) * (1 - (1 - t) ** 3));
    el.textContent = String(v);
    const tick = Math.floor(t * 8);
    if (tick !== lastTick && t < 1) {
      lastTick = tick;
      sfx('gem', tick);
    }
    if (t < 1) requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
}

/** Anima as pílulas de prêmio de um modal: `<span class="reward" data-gems-reward="N">`. */
export function animateRewards(root: HTMLElement, delay = 350) {
  root.querySelectorAll<HTMLElement>('[data-gems-reward]').forEach((chip, i) => {
    const n = Number(chip.dataset.gemsReward);
    const num = chip.querySelector<HTMLElement>('b') ?? chip;
    num.textContent = '0';
    setTimeout(() => {
      chip.classList.add('fx-pop');
      sparkles(centerOf(chip), 10);
      flash(centerOf(chip));
      haptic('medium');
      countUp(num, n, 650 + Math.min(600, n * 6));
    }, delay + i * 250);
  });
}

/**
 * Etiqueta vermelha "−1" que sobe de onde o recurso foi gasto (energia, desfazer, vida),
 * e um tranco no próprio contador, para o custo nunca passar despercebido.
 */
export function costPop(anchor: Element | null | undefined, html: string) {
  if (!anchor) return;
  const p = centerOf(anchor);
  const el = document.createElement('div');
  el.className = 'fx-cost';
  el.innerHTML = html;
  el.style.left = `${p.x}px`;
  el.style.top = `${p.y}px`;
  layer().appendChild(el);
  el.animate(
    [
      { transform: 'translate(-50%,-50%) scale(.5)', opacity: 0 },
      { transform: 'translate(-50%,-120%) scale(1.2)', opacity: 1, offset: 0.2 },
      { transform: 'translate(-50%,-190%) scale(1)', opacity: 1, offset: 0.75 },
      { transform: 'translate(-50%,-240%) scale(.95)', opacity: 0 },
    ],
    { duration: 1500, easing: 'ease-out' },
  ).onfinish = () => el.remove();
  (anchor as HTMLElement).animate?.(
    [{ transform: 'translateX(0)' }, { transform: 'translateX(-5px)' }, { transform: 'translateX(5px)' }, { transform: 'translateX(-3px)' }, { transform: 'translateX(0)' }],
    { duration: 360, easing: 'ease-out' },
  );
}
