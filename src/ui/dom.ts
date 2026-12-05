import { actionIcon } from './actionIcon.ts';
import { sfx } from '../game/audio.ts';
import type { CardId } from '../core/cards.ts';
import type { MECHANICS } from '../core/mechanics.ts';
import type { RegionId } from '../core/types.ts';

export const $ = <T extends HTMLElement = HTMLElement>(sel: string, root: ParentNode = document) => root.querySelector<T>(sel)!;
export const $$ = <T extends HTMLElement = HTMLElement>(sel: string, root: ParentNode = document) => [...root.querySelectorAll<T>(sel)];

export const artIcon = (file: string, alt = '') => `<img class="art-icon" src="assets/ui/${file}" alt="${esc(alt)}">`;
export const cardIcon = (id: CardId) => artIcon(`cards/${id}.webp`);
export const mechanicIcon = (m: (typeof MECHANICS)[string]) => artIcon(m.art);
export const regionMedal = (region: RegionId) => `medal-${region}.webp`;

export function esc(s: string): string {
  return s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
}

/** Liga cliques por atributo data-act="nome" dentro de um elemento. */
export function bind(root: HTMLElement, actions: Record<string, (el: HTMLElement) => void>) {
  root.addEventListener('click', (e) => {
    const el = (e.target as HTMLElement).closest<HTMLElement>('[data-act]');
    if (!el || !root.contains(el) || el.hasAttribute('disabled')) return;
    const fn = actions[el.dataset.act!];
    if (fn) {
      sfx('tap');
      fn(el);
    }
  });
}

const screenEl = () => $('#screen');
const modalEl = () => $('#modal');

/** Troca a tela cheia atual (menus). */
export function showScreen(html: string, actions: Record<string, (el: HTMLElement) => void>, cls = ''): HTMLElement {
  const el = screenEl();
  const fresh = el.cloneNode(false) as HTMLElement;
  fresh.className = `screen ${cls}`;
  fresh.innerHTML = html;
  fresh.hidden = false;
  el.replaceWith(fresh);
  bind(fresh, actions);
  return fresh;
}

export function hideScreen() {
  const el = screenEl();
  el.hidden = true;
  el.innerHTML = '';
}

let modalCloseHook: (() => void) | null = null;

export function openModal(html: string, actions: Record<string, (el: HTMLElement) => void>, opts: { cls?: string; onClose?: () => void } = {}) {
  const el = modalEl();
  const fresh = el.cloneNode(false) as HTMLElement;
  fresh.className = `modal ${opts.cls ?? ''}`;
  fresh.innerHTML = `<div class="modal-card">${html}</div>`;
  fresh.hidden = false;
  el.replaceWith(fresh);
  bind(fresh, actions);
  modalCloseHook = opts.onClose ?? null;
  if (fresh.classList.contains('sheet')) dismissableSheet(fresh);
  // Estrelas ganhas (".on") acendem uma a uma em qualquer janela; sem o "pop" elas ficavam apagadas.
  fresh.querySelectorAll('.big-stars .star.on').forEach((el, i) => setTimeout(() => el.classList.add('pop'), 260 + i * 160));
  requestAnimationFrame(() => fresh.classList.add('in'));
  return fresh;
}

/**
 * Fichas que sobem de baixo (ex.: ficha da fase) sempre dão para fechar sem escolher nada:
 * botão ✕, tocar fora da ficha ou arrastar a ficha para baixo.
 */
function dismissableSheet(modal: HTMLElement) {
  const card = modal.querySelector<HTMLElement>('.modal-card')!;
  card.insertAdjacentHTML('afterbegin', `<button class="sheet-x" aria-label="Fechar">${actionIcon('close')}</button>`);
  card.querySelector('.sheet-x')!.addEventListener('click', () => closeModal());
  modal.addEventListener('click', (e) => {
    if (e.target === modal) closeModal();
  });
  let y0 = 0;
  let dy = 0;
  card.addEventListener('pointerdown', (e) => {
    y0 = e.clientY;
    dy = 0;
    card.style.transition = 'none';
  });
  card.addEventListener('pointermove', (e) => {
    if (!y0) return;
    dy = Math.max(0, e.clientY - y0);
    if (dy > 6) card.style.transform = `translateY(${dy}px)`;
  });
  const end = () => {
    if (!y0) return;
    y0 = 0;
    card.style.transition = '';
    card.style.transform = '';
    if (dy > 90) closeModal();
  };
  card.addEventListener('pointerup', end);
  card.addEventListener('pointercancel', end);
}

export function closeModal() {
  const el = modalEl();
  el.hidden = true;
  el.classList.remove('in');
  el.innerHTML = '';
  const hook = modalCloseHook;
  modalCloseHook = null;
  hook?.();
}

export const modalOpen = () => !modalEl().hidden;

let toastTimer = 0;
export function toast(text: string, ms = 1800) {
  const el = $('#toast');
  el.textContent = text;
  el.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => el.classList.remove('show'), ms);
}

export function stars(n: number, max = 3) {
  return `<span class="sr-only">${n} de ${max} estrelas</span>` +
    Array.from({ length: max }, (_, i) => `<i class="star ${i < n ? 'on' : ''}">${actionIcon('star')}</i>`).join('');
}
