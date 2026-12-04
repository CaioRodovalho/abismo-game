# Notificações do Abismo (versão instalada na tela inicial)

Guia para entender e configurar. A ideia: um **carteiro** que entrega avisos com o jogo fechado.

| Parte | Analogia | Onde fica | Se faltar |
| --- | --- | --- | --- |
| Tabela `push_subs` | Agenda do carteiro | Supabase → SQL Editor (`supabase/schema.sql`) | O jogo não tem onde anotar os avisos |
| Chaves VAPID | Crachá do carteiro | Pública: `src/game/webpush.ts`. Privada: Supabase → Edge Functions → Secrets | O Google recusa as mensagens |
| Função `send-push` | O carteiro | Supabase → Edge Functions (`supabase/functions/send-push/index.ts`) | Ninguém manda os avisos |
| Cron (pg_cron + pg_net) | Despertador do carteiro | Supabase → Integrations → Cron (ou `supabase/push-cron.sql`) | O carteiro nunca acorda |

## O caminho de um aviso
1. O jogador fecha o jogo → o jogo anota na tabela os horários (energia cheia, recompensa 19h, Puzzle 9h).
2. A cada 5 minutos o Cron chama a função `send-push`.
3. A função pega o que já venceu, assina com a chave privada e manda pelo Google/Samsung.
4. O aviso aparece no celular; tocar abre o jogo.

## Configuração (uma vez)
1. **SQL Editor**: rodar a parte de notificações do `supabase/schema.sql`.
2. **Edge Functions → Secrets**: `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT` (`mailto:seu@email.com`).
3. **Edge Functions → Deploy a new function → Via editor**: nome `send-push`, colar o código da função.
4. **Integrations → Explore all → Cron → Install** (ative também o `pg_net` se pedir). Depois **Jobs → Create job**: `abismo-push`, `*/5 * * * *`, tipo *Supabase Edge Function*, `send-push`, POST.
   - Alternativa em SQL: `supabase/push-cron.sql`.

## Como conferir
- **Table Editor → push_subs**: depois que alguém liga 🔔 nos Ajustes do jogo instalado, aparece uma linha. Sem linha = problema no celular/jogo (permissão negada, jogo não instalado).
- **Integrations → Cron → abismo-push → History**: `succeeded` = rodando. Erro 401 = falta a chave de acesso no cabeçalho (use o `push-cron.sql`). Erro 404 = a função não se chama `send-push`.
- **Edge Functions → send-push → Logs**: mostra `{"sent": N}` a cada rodada e erros de envio.

## Trocar as chaves (quando sair do teste)
1. No PC: `npx web-push generate-vapid-keys`.
2. Troque a pública em `src/game/webpush.ts` e as duas nos Secrets do Supabase.
3. Quem já tinha ligado as notificações precisa desligar e ligar de novo em Ajustes.

## Limites
- Os avisos saem de 5 em 5 minutos (podem atrasar até 5 min).
- iPhone: só com o jogo instalado na tela inicial e iOS 16.4 ou mais novo.
- Quem não abre o jogo há 7 dias para de receber os lembretes diários.
