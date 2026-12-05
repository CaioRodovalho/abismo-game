-- =====================================================================
-- ABISMO — apaga contas temporárias (sem login com Google) depois de 7 dias.
-- Cole no SQL Editor do Supabase e toque em Run. Roda todo dia às 3h17 (horário de Brasília).
--
-- O que some junto (tudo está ligado à conta com "on delete cascade"):
--   perfil, amigos, pedidos de amizade, desafios, resultados do Puzzle do dia,
--   cavernas do Criativo, inscrições de notificação.
-- Contas que entraram com o Google NÃO são tocadas (is_anonymous = false).
-- O progresso que está no celular da pessoa continua lá; o jogo cria uma conta temporária nova.
-- =====================================================================
select cron.schedule(
  'abismo-limpa-temporarias',
  '17 6 * * *',
  $$ delete from auth.users where is_anonymous is true and created_at < now() - interval '7 days'; $$
);

-- Para ver quantas seriam apagadas agora (sem apagar nada):
--   select count(*) from auth.users where is_anonymous is true and created_at < now() - interval '7 days';
-- Para desligar a limpeza:
--   select cron.unschedule('abismo-limpa-temporarias');
