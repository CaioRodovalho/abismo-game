import { LocalNotifications } from '@capacitor/local-notifications';
import { checkinReady } from './events.ts';
import { energyFullIn, MAX_ENERGY, playStreak, regenEnergy } from './meta.ts';
import { isNative } from './platform.ts';
import { save } from './save.ts';

/**
 * Lembretes locais do celular (não precisam de servidor):
 * energia cheia, recompensa diária esperando e Puzzle do dia novo.
 * "Amigo te desafiou" chega pelo servidor quando o jogo abre (ver online.ts).
 */

const ID = { energy: 101, reward: 102, puzzle: 103, challenge: 104 };
let allowed: boolean | null = null;

/** Pede permissão (Android 13+). Só no aparelho; no navegador não faz nada. */
export async function initNotifications() {
  if (!isNative || !save.settings.notify) return;
  try {
    const st = await LocalNotifications.checkPermissions();
    allowed = st.display === 'granted' || (st.display !== 'denied' && (await LocalNotifications.requestPermissions()).display === 'granted');
    await LocalNotifications.createChannel?.({ id: 'abismo', name: 'Abismo', description: 'Energia, recompensas e desafios', importance: 4 }).catch(() => {});
  } catch {
    allowed = false;
  }
}

/** Próximo horário (hoje ou amanhã) em que o relógio marca h:00. */
/** Algo esperando hoje às 19h: a recompensa do dia, ou uma sequência de 2+ dias que ainda não contou hoje. */
function rewardDue() {
  const st = playStreak();
  return checkinReady() || (st.days >= 2 && !st.today);
}

function nextAt(hour: number, skipToday = false) {
  const d = new Date();
  d.setHours(hour, 0, 0, 0);
  if (skipToday || d.getTime() <= Date.now() + 60_000) d.setDate(d.getDate() + 1);
  return d;
}

/**
 * Quando cada lembrete deve tocar: energia cheia (null se já está cheia), recompensa às 19h
 * (hoje se ainda não pegou, senão amanhã) e Puzzle do dia novo às 9h de amanhã.
 * Usado pelo app (lembretes locais) e pela versão instalada na tela inicial (push pelo servidor).
 */
export function reminderPlan(): { energy: Date | null; reward: Date; puzzle: Date } {
  regenEnergy();
  const full = energyFullIn();
  return {
    energy: save.energy < MAX_ENERGY && full > 0 ? new Date(Date.now() + full) : null,
    reward: nextAt(19, !rewardDue()),
    puzzle: nextAt(9, true),
  };
}

/** Recalcula todos os lembretes (chamado quando o jogo vai para segundo plano). */
export async function scheduleReminders() {
  if (!isNative) return;
  try {
    await LocalNotifications.cancel({ notifications: Object.values(ID).map((id) => ({ id })) });
    if (!save.settings.notify || !allowed) return;
    regenEnergy();
    const list: Parameters<typeof LocalNotifications.schedule>[0]['notifications'] = [];
    const full = energyFullIn();
    if (save.energy < MAX_ENERGY && full > 0) {
      list.push({ id: ID.energy, channelId: 'abismo', title: '⚡ Energia cheia!', body: 'Sua lanterna está carregada. Hora de descer mais fundo.', schedule: { at: new Date(Date.now() + full) } });
    }
    // Recompensa: às 19h de hoje se ainda não pegou; senão às 19h de amanhã.
    list.push({
      id: ID.reward,
      channelId: 'abismo',
      title: '🎁 Recompensa do dia',
      body: 'Seu prêmio diário está esperando. Não perca a sequência!',
      schedule: { at: nextAt(19, !rewardDue()) },
    });
    list.push({
      id: ID.puzzle,
      channelId: 'abismo',
      title: '🧩 Novo Puzzle do dia',
      body: 'Uma caverna nova, igual para todos. Desafie seus amigos!',
      schedule: { at: nextAt(9, true) },
    });
    await LocalNotifications.schedule({ notifications: list });
  } catch (e) {
    console.warn('[notificações]', e);
  }
}

/** Aviso imediato de desafio recebido (quando o jogo encontra um desafio novo). */
export async function notifyChallenge(from: string) {
  if (!isNative || !save.settings.notify || !allowed) return;
  try {
    await LocalNotifications.schedule({
      notifications: [{ id: ID.challenge, channelId: 'abismo', title: '⚔️ Você foi desafiado!', body: `${from} te desafiou no Puzzle do dia. Consegue fazer melhor?`, schedule: { at: new Date(Date.now() + 1000) } }],
    });
  } catch {
    /* sem notificação */
  }
}
