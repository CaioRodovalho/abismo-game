import { GEM_ART } from '../game/assetPaths.ts';
import { save } from '../game/save.ts';

const GEM = `<img src="${GEM_ART}" alt="diamantes">`;

/**
 * Carteira em destaque nas telas que cobram diamantes para continuar:
 * quanto você tem agora e quanto sobra depois (em vermelho se não der).
 */
export function walletHtml(cost: number) {
  const have = Math.floor(save.diamonds);
  const after = have - cost;
  const ok = after >= 0;
  return `<div class="wallet ${ok ? '' : 'short'}">
    <div><small>Você tem</small><b>${GEM}${have.toLocaleString('pt-BR')}</b></div>
    <span class="wallet-arrow">→</span>
    <div><small>${ok ? 'Depois' : 'Faltam'}</small><b>${GEM}${(ok ? after : -after).toLocaleString('pt-BR')}</b></div>
  </div>`;
}
