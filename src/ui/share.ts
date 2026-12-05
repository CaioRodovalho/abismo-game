import { dailyLimit, dayKey } from '../game/meta.ts';
import { isNative } from '../game/platform.ts';
import { dailyLevel } from '../game/pool.ts';
import { save } from '../game/save.ts';
import { myProfile } from '../online/online.ts';
import { toast } from './dom.ts';

/** Endereço público do jogo (versão web), usado nos links de convite. */
export const SITE = (import.meta.env.VITE_SITE_URL as string | undefined) || (isNative ? '' : location.origin + location.pathname);
export const inviteLink = (code: string) => (SITE ? `${SITE}${SITE.includes('?') ? '&' : '?'}amigo=${code}` : '');

const fmtClock = (ms: number) => `${Math.floor(ms / 60000)}:${String(Math.floor((ms / 1000) % 60)).padStart(2, '0')}`;

/** Número do Puzzle do dia (conta os dias desde o primeiro). */
const FIRST_DAY = Date.UTC(2026, 9, 1);
export function dailyNumber(day = dayKey()) {
  const [y, m, d] = day.split('-').map(Number);
  return Math.floor((Date.UTC(y, m - 1, d) - FIRST_DAY) / 86_400_000) + 1;
}

/**
 * Resultado do Puzzle do dia no estilo Wordle, pronto para o WhatsApp:
 * a barra mostra quanto do limite de gestos foi usado (sem revelar a solução).
 */
export function dailyShareText(): string {
  const day = dayKey();
  const log = save.dailyLog?.day === day ? save.dailyLog : null;
  const limit = dailyLimit(dailyLevel(day).par ?? 30);
  const code = myProfile()?.friend_code;
  const link = code ? inviteLink(code) : SITE;
  const head = `⛏ ABISMO · Puzzle do dia #${dailyNumber(day)}`;
  if (!log) return `${head}\nAinda não joguei o de hoje. Bora ver quem resolve com menos gestos?${link ? `\n${link}` : ''}`;
  const filled = Math.max(1, Math.min(10, Math.round((log.gestures / Math.max(1, limit)) * 10)));
  const bar = log.won ? '🟩'.repeat(filled) + '⬛'.repeat(10 - filled) : '🟥'.repeat(10);
  const line = log.won ? `✅ ${log.gestures}/${limit} gestos · ⏱ ${fmtClock(log.timeMs)}` : `💀 A caverna de hoje me venceu (${log.gestures}/${limit} gestos)`;
  return `${head}\n${line}\n${bar}\n${log.won ? 'Consegue fazer com menos?' : 'Será que você consegue?'}${link ? `\n${link}` : ''}`;
}

/** Abre o compartilhar do celular; sem ele, copia o texto. */
export async function shareText(text: string, copied = 'Copiado! Cole no WhatsApp.') {
  try {
    if (navigator.share) {
      await navigator.share({ text });
      return;
    }
  } catch (e) {
    if ((e as Error)?.name === 'AbortError') return;
  }
  try {
    await navigator.clipboard.writeText(text);
    toast(copied, 2600);
  } catch {
    toast('Não deu para copiar agora.', 2600);
  }
}
