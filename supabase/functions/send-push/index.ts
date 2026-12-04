// =====================================================================
// ABISMO — envia as notificações push da versão instalada (Supabase Edge Function).
// Roda a cada 5 minutos (Cron do Supabase). Manda os lembretes que venceram:
// energia cheia, recompensa do dia, Puzzle do dia novo e desafios de amigos.
// Também atende o botão "Testar notificação" do jogo (corpo { test: true }).
//
// Segredos necessários (Edge Functions → Secrets):
//   VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY, VAPID_SUBJECT (ex.: mailto:seu@email.com)
// SUPABASE_URL e SUPABASE_SERVICE_ROLE_KEY já vêm prontos no Supabase.
//
// Escrito em JavaScript puro de propósito: funciona salvo como index.ts OU index.js
// (dá para colar pelo editor do painel sem se preocupar com o nome do arquivo).
// Nada roda fora do handler: se faltar um segredo, a função ainda responde
// (com CORS) dizendo o que falta, em vez de quebrar ao iniciar.
// =====================================================================
import webpush from 'npm:web-push@3.6.7';
import { createClient } from 'npm:@supabase/supabase-js@2';

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
};
const json = (obj, status = 200) =>
  new Response(JSON.stringify(obj), { status, headers: { ...CORS, 'content-type': 'application/json' } });

const DAY = 86400000;
const STALE = 7 * DAY;

let db = null;
let ready = false;

/** Prepara o banco e as chaves. Devolve o que estiver faltando (lista vazia = tudo certo). */
function setup() {
  const missing = [];
  for (const k of ['SUPABASE_URL', 'SUPABASE_SERVICE_ROLE_KEY', 'VAPID_PUBLIC_KEY', 'VAPID_PRIVATE_KEY']) {
    if (!Deno.env.get(k)) missing.push(k);
  }
  if (missing.length) return missing;
  if (!ready) {
    db = createClient(Deno.env.get('SUPABASE_URL'), Deno.env.get('SUPABASE_SERVICE_ROLE_KEY'));
    let subject = (Deno.env.get('VAPID_SUBJECT') || '').trim() || 'mailto:abismo@example.com';
    if (!/^(mailto:|https:)/.test(subject)) subject = 'mailto:' + subject;
    webpush.setVapidDetails(subject, Deno.env.get('VAPID_PUBLIC_KEY').trim(), Deno.env.get('VAPID_PRIVATE_KEY').trim());
    ready = true;
  }
  return [];
}

/** Envia uma notificação. Devolve null se deu certo, ou o motivo da falha. */
async function send(sub, msg) {
  try {
    await webpush.sendNotification(
      { endpoint: sub.endpoint, keys: { p256dh: sub.p256dh, auth: sub.auth } },
      JSON.stringify({ ...msg, url: './' }),
      { TTL: 6 * 3600 },
    );
    return null;
  } catch (e) {
    const code = e && e.statusCode;
    // 404/410 = o aparelho cancelou a inscrição (desinstalou, limpou dados): apaga.
    if (code === 404 || code === 410) await db.from('push_subs').delete().eq('endpoint', sub.endpoint);
    console.warn('push falhou', code, e && e.message);
    return `${code ?? ''} ${(e && (e.body || e.message)) || 'erro'}`.trim().slice(0, 200);
  }
}

const REMINDERS = [
  { col: 'energy_at', repeat: false, msg: { title: '⚡ Energia cheia!', body: 'Sua lanterna está carregada. Hora de descer mais fundo.', tag: 'energy' } },
  { col: 'reward_at', repeat: true, msg: { title: '🎁 Recompensa do dia', body: 'Seu prêmio diário está esperando. Não perca a sequência!', tag: 'reward' } },
  { col: 'puzzle_at', repeat: true, msg: { title: '🧩 Novo Puzzle do dia', body: 'Uma caverna nova, igual para todos. Desafie seus amigos!', tag: 'puzzle' } },
];

/** Botão "Testar notificação": manda um aviso só para os aparelhos de quem pediu. */
async function testFor(req) {
  const token = (req.headers.get('Authorization') || '').replace(/^Bearer\s+/i, '');
  const { data: u, error: authErr } = await db.auth.getUser(token);
  if (!u || !u.user) return json({ error: 'sem login: ' + ((authErr && authErr.message) || 'token inválido') }, 401);
  const { data: subs, error } = await db.from('push_subs').select('endpoint,user_id,p256dh,auth,active_at').eq('user_id', u.user.id);
  if (error) return json({ error: 'banco: ' + error.message }, 500);
  let sent = 0;
  let why = null;
  for (const s of subs || []) {
    const fail = await send(s, { title: '🔔 Teste do Abismo', body: 'Se você está vendo isto, as notificações funcionam!', tag: 'test' });
    if (fail) why = fail;
    else sent++;
  }
  return json({ subs: (subs || []).length, sent, why });
}

/** Rodada do Cron: lembretes vencidos e desafios novos. */
async function sweep() {
  const now = new Date();
  let sent = 0;
  for (const r of REMINDERS) {
    const { data, error } = await db.from('push_subs').select(`endpoint,user_id,p256dh,auth,active_at,${r.col}`).lte(r.col, now.toISOString()).limit(500);
    if (error) return json({ error: 'banco: ' + error.message }, 500);
    for (const row of data || []) {
      const active = now.getTime() - new Date(row.active_at).getTime() < STALE;
      if (active && !(await send(row, r.msg))) sent++;
      const due = new Date(row[r.col]).getTime();
      const next = r.repeat && active ? new Date(due + Math.ceil((now.getTime() - due + 1) / DAY) * DAY).toISOString() : null;
      await db.from('push_subs').update({ [r.col]: next }).eq('endpoint', row.endpoint);
    }
  }
  const { data: chs } = await db
    .from('challenges')
    .select('id,to_id,profiles!challenges_from_id_fkey(name)')
    .eq('seen', false)
    .eq('pushed', false)
    .gte('created_at', new Date(now.getTime() - DAY).toISOString())
    .limit(200);
  for (const ch of chs || []) {
    const { data: subs } = await db.from('push_subs').select('endpoint,user_id,p256dh,auth,active_at').eq('user_id', ch.to_id);
    const from = (ch.profiles && ch.profiles.name) || 'Um amigo';
    for (const s of subs || []) {
      const msg = { title: '⚔️ Você foi desafiado!', body: `${from} te desafiou no Puzzle do dia. Consegue fazer melhor?`, tag: `challenge-${ch.id}` };
      if (!(await send(s, msg))) sent++;
    }
    await db.from('challenges').update({ pushed: true }).eq('id', ch.id);
  }
  return json({ sent });
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });
  try {
    const missing = setup();
    if (missing.length) return json({ error: 'faltam segredos: ' + missing.join(', ') }, 500);
    // Abrir o endereço da função no navegador (GET) só confere se está viva.
    if (req.method === 'GET') return json({ ok: true, msg: 'send-push no ar e com as chaves configuradas' });
    const body = await req.json().catch(() => ({}));
    if (body && body.test) return await testFor(req);
    return await sweep();
  } catch (e) {
    console.error('send-push quebrou', e);
    return json({ error: 'erro: ' + String((e && e.message) || e).slice(0, 200) }, 500);
  }
});
