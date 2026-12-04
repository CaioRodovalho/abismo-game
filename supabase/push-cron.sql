-- =====================================================================
-- ABISMO — agendamento das notificações SEM usar a tela do Cron
-- (só use se a tela Integrations → Cron der problema; é a mesma coisa em SQL).
--
-- Antes de rodar, troque as duas partes em MAIÚSCULAS:
--   SEU-PROJETO   → o código do projeto (está no endereço: https://SEU-PROJETO.supabase.co)
--   SUA-CHAVE-ANON → Project Settings → API Keys → "anon public"
-- Depois: SQL Editor → colar → Run.
-- =====================================================================

-- O despertador (pg_cron) e o "telefone" do banco para chamar a função (pg_net).
create extension if not exists pg_cron;
create extension if not exists pg_net;

-- Se já existir um agendamento com esse nome, troca pelo novo.
select cron.unschedule('abismo-push') where exists (select 1 from cron.job where jobname = 'abismo-push');

-- A cada 5 minutos, chama a função de notificações (no painel ela se chama hyper-action).
select cron.schedule(
  'abismo-push',
  '*/5 * * * *',
  $$
  select net.http_post(
    url := 'https://SEU-PROJETO.supabase.co/functions/v1/hyper-action',
    headers := jsonb_build_object('Content-Type', 'application/json', 'Authorization', 'Bearer SUA-CHAVE-ANON'),
    body := '{}'::jsonb
  );
  $$
);

-- Para conferir se está rodando (status "succeeded"):
-- select * from cron.job_run_details where jobid = (select jobid from cron.job where jobname = 'abismo-push') order by start_time desc limit 5;
