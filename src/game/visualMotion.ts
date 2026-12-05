/** Preferência visual local: não altera o save, o relógio nem a lógica do puzzle. */
const STORAGE = 'abismo-reduced-effects';
const systemMotion = typeof matchMedia === 'function' ? matchMedia('(prefers-reduced-motion: reduce)') : null;
let reduced = false;
try {
  reduced = localStorage.getItem(STORAGE) === '1';
} catch { /* A configuração ainda funciona nesta sessão. */ }

function reflect() {
  if (typeof document !== 'undefined') {
    document.documentElement.toggleAttribute('data-reduce-effects', reduced);
  }
}
reflect();

export function getReducedEffects() {
  return reduced;
}

export function setReducedEffects(value: boolean) {
  reduced = value;
  reflect();
  try {
    localStorage.setItem(STORAGE, value ? '1' : '0');
  } catch { /* Sem armazenamento, preservar a preferência desta sessão. */ }
}

export function prefersReducedMotion() {
  return reduced || (systemMotion?.matches ?? false);
}
