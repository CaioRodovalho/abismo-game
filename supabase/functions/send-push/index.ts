// =====================================================================
// ABISMO — envia as notificações push da versão instalada (Supabase Edge Function).
// Roda a cada 5 minutos (Cron do Supabase). Manda os lembretes que venceram:
// energia cheia, recompensa do dia, Puzzle do dia novo e desafios de amigos.
//
// Segredos necessários (Edge Functions → Secrets):
//   VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY, VAPID_SUBJECT (ex.: mailto:seu@email.com)
// SUPABASE_URL e SUPABASE_SERVICE_ROLE_KEY já vêm prontos no Supabase.
// =====================================================================
import webpush from 'npm:web-push@3.6.7';
import { createClient } from 'npm:@supabase/supabase-js@2';

const db = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);
webpush.setVapidDetails(
  Deno.env.get('VAPID_SUBJECT') ?? 'mailto:abismo@example.com',
  Deno.env.get('VAPID_PUBLIC_KEY')!,
  Deno.env.get('VAPID_PRIVATE_KEY')!,
);

interface Sub {
  endpoint: string;
  user_id: string;
  p256dh: string;
  auth: string;
  active_at: string;
}
interface Msg {
  title: string;
  body: string;
  tag: string;
}

const DAY = 86_400_000;
/** Quem não abre o jogo há uma semana para de receber os lembretes diários. */
const STALE = 7 * DAY;

/** Envia; se o aparelho não existe mais (410/404), apaga a inscrição. */
async function send(sub: Sub, msg: Msg): Promise<boolean> {
  try {
    await webpush.sendNotification({ endpoint: sub.endpoint, keys: { p256dh: sub.p256dh, auth: sub.auth } }, JSON.stringify({ ...msg, url: './' }), {
      TTL: 6 * 3600,
    });
    return true;
  } catch (e) {
    const code = (e as { statusCode?: number }).statusCode;
    if (code === 404 || code === 410) await db.from('push_subs').delete().eq('endpoint', sub.endpoint);
    else console.warn('push falhou', code, (e as Error).message);
    return false;
  }
}

const REMINDERS: { col: 'energy_at' | 'reward_at' | 'puzzle_at'; msg: Msg; repeat: boolean }[] = [
  { col: 'energy_at', repeat: false, msg: { title: '⚡ Energia cheia!', body: 'Sua lanterna está carregada. Hora de descer mais fundo.', tag: 'energy' } },
  { col: 'reward_at', repeat: true, msg: { title: '🎁 Recompensa do dia', body: 'Seu prêmio diário está esperando. Não perca a sequência!', tag: 'reward' } },
  { col: 'puzzle_at', repeat: true, msg: { title: '🧩 Novo Puzzle do dia', body: 'Uma caverna nova, igual para todos. Desafie seus amigos!', tag: 'puzzle' } },
];

/**
 * Teste pedido pelo jogo (Ajustes → "Testar notificação"): manda na hora para os aparelhos de
 * quem pediu e devolve quantos aparelhos inscritos essa pessoa tem (ajuda a achar o problema).
 */
async function testFor(req: Request): Promise<Response> {
  const token = (req.headers.get('Authorization') ?? '').replace(/^Bearer\s+/i, '');
  const { data: u } = await db.auth.getUser(token);
  if (!u?.user) return Response.json({ error: 'sem login' }, { status: 401 });
  const { data: subs } = await db.from('push_subs').select('endpoint,user_id,p256dh,auth,active_at').eq('user_id', u.user.id);
  let sent = 0;
  for (const s of (subs ?? []) as Sub[]) {
    if (await send(s, { title: '🔔 Teste do Abismo', body: 'Se você está vendo isto, as notificações funcionam!', tag: 'test' })) sent++;
  }
  return Response.json({ subs: subs?.length ?? 0, sent });
}

/** O jogo chama a função direto do navegador: sem estes cabeçalhos (CORS) o navegador bloqueia. */
const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });
  const body = await req.json().catch(() => ({}));
  if (body?.test) {
    const r = await testFor(req);
    return new Response(r.body, { status: r.status, headers: { ...CORS, 'content-type': 'application/json' } });
  }
  const now = new Date();
  let sent = 0;

  for (const r of REMINDERS) {
    const { data, error } = await db
      .from('push_subs')
      .select(`endpoint,user_id,p256dh,auth,active_at,${r.col}`)
      .lte(r.col, now.toISOString())
      .limit(500);
    if (error) return new Response(error.message, { status: 500 });
    for (const row of (data ?? []) as unknown as (Sub & Record<string, string>)[]) {
      const active = now.getTime() - new Date(row.active_at).getTime() < STALE;
      if (active && (await send(row, r.msg))) sent++;
      // Diários: remarca para o mesmo horário amanhã (o jogo corrige quando for aberto).
      const next = r.repeat && active ? new Date(new Date(row[r.col]).getTime() + Math.ceil((now.getTime() - new Date(row[r.col]).getTime() + 1) / DAY) * DAY).toISOString() : null;
      await db.from('push_subs').update({ [r.col]: next }).eq('endpoint', row.endpoint);
    }
  }

  // Desafios de amigos ainda não vistos nem avisados (das últimas 24 h).
  const { data: chs } = await db
    .from('challenges')
    .select('id,to_id,profiles!challenges_from_id_fkey(name)')
    .eq('seen', false)
    .eq('pushed', false)
    .gte('created_at', new Date(now.getTime() - DAY).toISOString())
    .limit(200);
  for (const ch of (chs ?? []) as unknown as { id: number; to_id: string; profiles: { name: string } | null }[]) {
    const { data: subs } = await db.from('push_subs').select('endpoint,user_id,p256dh,auth,active_at').eq('user_id', ch.to_id);
    const from = ch.profiles?.name ?? 'Um amigo';
    for (const s of (subs ?? []) as Sub[]) {
      if (await send(s, { title: '⚔️ Você foi desafiado!', body: `${from} te desafiou no Puzzle do dia. Consegue fazer melhor?`, tag: `challenge-${ch.id}` })) sent++;
    }
    await db.from('challenges').update({ pushed: true }).eq('id', ch.id);
  }

  return new Response(JSON.stringify({ sent }), { headers: { 'content-type': 'application/json' } });
});
