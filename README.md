# ABISMO — Guardiões das Profundezas

Versão **6.2** — puzzle de mineração para Android, reescrito em **TypeScript + Phaser 4 + Capacitor 8**.

A versão 5.41 (arquivo único de 477 KB) continua disponível em [`legacy/index.html`](legacy/index.html).

## O que mudou na v6

| Antes (v5) | Agora (v6) |
| --- | --- |
| 1 arquivo HTML com várias camadas de CSS sobrepostas | Projeto modular em TypeScript, build com Vite |
| Canvas 2D redesenhando tudo a cada quadro | Phaser 4 (WebGL), sprites animados por interpolação, partículas, e renderização pausada nos menus |
| 6 gabaritos fixos com blocos sorteados (fases repetitivas) | Gerador por **zonas e travas** + pontuação de "tensão de puzzle"; 48 fases geradas offline e curadas |
| Tutorial repetia o básico | 16 tutoriais feitos à mão, **um por mecânica nova**, e ficha "Nova mecânica!" na primeira aparição |
| Pouco foco em puzzle | Desfazer ilimitado, meta de movimentos com 3 estrelas, dica que avisa quando não há mais saída |
| 3 cartas sem raridade | 14 cartas em **Comum, Rara, Épica e Lendária**, com garantia contra azar e coleção |
| Geração no thread principal | Banco de 288 cavernas pré-geradas + gerador em Web Worker (sem travar a tela) |

## Notificações na versão instalada (Web Push)

Na versão da tela inicial (PWA), os avisos chegam com o jogo fechado: energia cheia, recompensa do dia (19h), Puzzle do dia novo (9h) e desafio de amigo. O jogo grava a inscrição do aparelho e os horários na tabela `push_subs`; a função `supabase/functions/send-push` roda a cada 5 minutos e manda o que venceu.

Configurar uma vez:
1. **Gere o par de chaves VAPID** no seu computador: `npx web-push generate-vapid-keys` (mostra uma chave pública e uma privada). A privada é secreta: só vai no Supabase.
2. **Supabase → SQL Editor**: rode o `supabase/schema.sql` de novo (cria `push_subs` e a coluna `challenges.pushed`).
3. **Supabase → Edge Functions → Secrets**: `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY` e `VAPID_SUBJECT` (ex.: `mailto:seu@email.com`).
4. **Supabase → Edge Functions → Deploy a new function → Via editor**: nome `send-push`, cole `supabase/functions/send-push/index.ts`.
5. **Supabase → Integrations → Cron → Create job**: tipo *Supabase Edge Function*, `send-push`, método POST, agenda `*/5 * * * *`.
6. A chave pública já está em `src/game/webpush.ts`. Se gerar um par novo, troque lá (ou use `VITE_VAPID_PUBLIC_KEY` na Vercel) junto com os segredos do Supabase.

Guia completo (para iniciantes): [`docs/notificacoes.md`](docs/notificacoes.md). Cron em SQL, se a tela falhar: `supabase/push-cron.sql`.

No jogo: o convite aparece uma vez (versão instalada, depois de 3 fases) e o botão 🔔 Notificações em Ajustes liga/desliga.

## Novidades da v8.1: Ruínas Invertidas

- Região nova depois do Covil das Sombras (10 fases lá ou 1.600 💎): 4 tutoriais, 12 fases geradas e banco do Infinito.
- **Runa da gravidade** (`U`): pisou, a gravidade vira. Rochas passam a cair **para cima** e pedras-pluma para baixo; pise de novo para desvirar. Todas as regras de queda valem nos dois sentidos (segurar parado, pilha de 2 esmaga, esmagar bichos, afundar na lava). Com a gravidade invertida, uma faixa âmbar com setas fica no alto do tabuleiro.
- **Pedra-pluma** (`o`): igual a uma rocha, mas cai para o lado contrário (sobe). Empurra de lado, aperta placas, esmaga rastejadores e vira ponte na lava quando cai nela.
- Gerador: travas `gravity` (rocha entalada na passagem, apoiada na terra de baixo, que só sai caindo para cima) e `float` (placa no teto, pedra-pluma presa embaixo de terra), extras `floaters` e `runes`; toda caverna das Ruínas inverte a gravidade pelo menos uma vez.
- Editor do Criativo: grupo **Ruínas** (runa e pedra-pluma). Medalha e fundo provisórios (`medal-ruins.webp`, `region-ruins.webp`).

## Novidades da v8.0: Covil das Sombras

- Região nova depois da Mina (10 fases lá ou 1.400 💎): 4 tutoriais, 12 fases geradas e banco do Infinito.
- **Escuridão**: só se enxerga até 2 casas da lanterna (a 3ª fica na penumbra) e o que as tochas acesas iluminam. Diamantes, saída, tochas e os olhos dos vultos brilham de leve no escuro. O editor do Criativo desliga a escuridão para montar.
- **Tocha** (`T`, acesa `t`): encoste para acender; ilumina 2 casas em volta para sempre.
- **Vulto** (`w`): a cada tique anda uma casa em direção ao explorador mais perto (eixo mais longo primeiro). Não cava, não empurra e não entra na luz; se uma tocha acende perto dele, vira diamante. Rocha, bomba e vagonete também acabam com ele.
- Gerador: trava `torch` (vulto na passagem e tocha na parede ao lado), extras `torches` e `shades`; toda caverna das Sombras faz acender pelo menos uma tocha.

## Novidades da v7.9: Modo Criativo

- Desafios → **Modo Criativo**: editor de cavernas com todas as peças (5 grupos), pincel de arrastar, tema visual, tamanho de 7×7 a 11×14, desfazer e limpar. Rascunhos ficam no save (e na nuvem, com Google).
- Para publicar, o criador vence a própria caverna; os movimentos dele viram o recorde a bater. Até 10 publicadas por jogador.
- As cavernas aparecem no perfil (amigos) e na lista pública **Explorar** (mais vencidas / novas). Caverna com 3 denúncias some da lista.
- Prêmios: 💎 10 + 15 XP na 1ª vitória numa caverna de outro jogador; o criador resgata 💎 2 por pessoa que vence (até 💎 40 por dia).
- Precisa rodar o trecho novo do `supabase/schema.sql` (tabelas `caves`, `cave_wins`, `cave_reports` e funções `cave_play`, `cave_win`, `cave_report`).

## Novidades da v7.8: Mina Abandonada

- Região nova depois da Gruta dos Cogumelos (10 fases lá ou 1.200 💎), com 4 tutoriais e 12 fases geradas.
- **Vagonete** (`V` no trilho `=`): empurrado, corre pelos trilhos até bater. Arrebenta **tábuas** (`Z`, o explorador não passa) e terra (e para ali), atropela rastejadores sem parar e segura rochas em cima.
- **Agulha** (`}` `{` `y` `Y`): o vagonete que entra sai na direção da seta; o explorador pisa e a seta gira no sentido horário.
- Gerador: travas `cart` e `switchTrack`, extra `carts`; toda caverna da Mina usa o vagonete. Também entra no Modo Infinito (banco `pool-mine.json`).

## Novidades da v7.7

- **Modo Dupla** (antes Brasa e Geada): sem poderes, as regras normais do jogo; 8 fases novas de 9 colunas, verificadas para que nenhum jogador passe sozinho. Jogar junto agora pede o modo primeiro.
- **Salvar progresso com Google** (Ajustes e Perfil): liga o Google à conta anônima do aparelho (mesmo id, mantém amigos e placar). O save inteiro vai para a tabela `saves`; vence o mais recente. Em outro celular, entrar com o mesmo Google pergunta qual progresso manter.
- Precisa rodar o trecho novo do `supabase/schema.sql` (tabela `saves`) e, no Android, `npm run android:sync` (link `com.abismo.game://login`).

## Novidades da v7.6

- **Jogar junto** virou um menu de modos: Brasa e Geada (disponível), Corrida e Puzzle em conjunto (em breve).
- **Quem está online**: presença global (Supabase Realtime); na sala, convide quem está online. O convite chega como faixa no alto da tela: um toque em Entrar e o jogador está na sala.
- **Carteira** nas telas que cobram diamantes (renascer, energia, liberar camada, Puzzle do dia, desafios): quanto você tem e quanto sobra.
- **Encerrar descida** volta direto ao início; **morrer numa fase** agora tem "Voltar ao menu".
- **Puzzle do dia**: aposta 50 💎, prêmio 1.200 💎.

## Novidades da v7.5

- **Nova região: Gruta dos Cogumelos 🍄** (5ª camada, 768–948 m), com duas mecânicas novas:
  - **Cogumelo-mola** (`m`): pisou, salta duas casas na mesma direção, por cima de espinhos, lava, rochas e rastejadores (parede segura o salto; dá para encadear).
  - **Caixote** (`C`): empurra em qualquer direção (até para cima), não cai, aperta placas e pega fogo na lava.
  - 4 fases-tutorial à mão + 12 geradas; 55 cavernas no banco do Infinito (o Infinito já mistura a região nova).
- **Relógio do mundo fixo**: gêiseres, bombas e rastejadores andam só no tempo (1,15 s), não a cada passo. Andar rápido não acelera mais nada. Teste garante que todas as fases continuam com solução.
- **Skins e picaretas com peças próprias** (capas, coroas, chifres, ombreiras, auréola; cabeças de picareta de cristal, obsidiana, machado duplo e ouro).
- **Puzzle do dia já jogado**: cofre trancado com contagem regressiva e o resultado do dia.
- **Barra de baixo**: Início · Desafios · Recompensas · Skin.

## Novidades da v7.4: Modo Juntos (online, a dois)

- **Dois papéis**: Brasa 🔥 (anda na lava, acende bombas, escorrega no gelo) e Geada ❄ (não escorrega no gelo, não quebra gelo rachado, morre na lava). Os dois usam placas, chaves, rochas e interruptores; **placa com alguém em pé abre a porta**.
- **8 fases feitas à mão** (`src/levels/coop.ts`). Os testes garantem que cada uma tem solução e que **não dá para resolver com dois exploradores do mesmo papel**.
- **Sala com código de 4 letras**, convite pelo WhatsApp (`?sala=ABCD` abre direto) e **chamar amigo da lista** (ele recebe o aviso se estiver com o jogo aberto).
- **Online em tempo real** (Supabase Realtime, sem tabela nova): o celular do anfitrião decide a ordem dos movimentos; o convidado aplica na mesma ordem e pede o histórico se perder algo.
- Testar no PC sem servidor: abra duas abas com `?coop=local` (o canal vira BroadcastChannel entre as abas).
- No Supabase, Realtime precisa aceitar canais públicos (padrão). Se estiver em "somente canais privados", o Modo Juntos não conecta.

## Novidades da v7.3

- **Tela inicial com duas portas**: Fases e Infinito logo abaixo do logo. A tela abre no topo; voltando de uma fase, abre na trilha.
- **Infinito misturado**: cada caverna cai numa camada diferente (todas, liberadas ou não). Recorde único.
- **Painel de profundidade no Infinito**: caverna, metros, camada atual e quanto falta para o recorde. O aviso "tempo correndo" saiu da tela.
- **Amigos e perfil público**: ranking do Infinito entre amigos e perfil de cada um (roupa, picareta, nível, diamantes, recorde, puzzles do dia e desafios da semana). **Requer rodar o `supabase/schema.sql` de novo** (ele só adiciona colunas, não apaga nada).

## Novidades da v7.2

- **Economia rebalanceada**: diamantes ficaram mais raros e as coisas, mais caras (detalhes em "Economia" abaixo).
- **Energia ao entrar, não ao morrer**: entrar numa fase nova ou começar uma descida do Infinito gasta 1 ⚡. Morrer, recomeçar e repetir fases já concluídas são grátis. Máximo 8, +1 a cada 15 min.
- **Metas de 3 estrelas recalculadas**: esperar não conta mais como movimento (o tempo corre sozinho), então 50 metas foram ajustadas.
- **Roupas por conquista**: Guarda-Florestal (3 estrelas em todo o Bosque), Sentinela do Gelo (concluir os Picos), Lenda do Abismo (caverna 25 no Infinito) e a Picareta do Mestre (150 estrelas). Não se compram.
- **Placar e desafios do Puzzle do dia (online)**: placar geral do dia, amigos por código, desafiar amigos e convite pelo WhatsApp.
- **Notificações**: energia cheia, recompensa do dia (19h), Puzzle novo (9h) e desafio de amigo.
- **Instalar na tela inicial (PWA)**: na versão web, uma ficha convida a instalar o jogo (Android/Chrome usa o botão nativo; iPhone mostra o passo a passo do Safari). Também em Ajustes. Instalado, abre em tela cheia e funciona offline (`public/manifest.webmanifest`, `public/sw.js`).

### Economia

| Ganhos | Valor |
| --- | --- |
| Fase concluída pela 1ª vez | 2 💎 + 1 💎 por estrela nova (máx. 5 por fase) |
| Nível de explorador | 5 💎 |
| Missões diárias | 3 + 4 + 6 💎 |
| Recompensa diária (7 dias) | 5, 6, 8, 10, 12, 15, 30 💎 |
| Puzzle do dia | aposta 50, prêmio 1.200 💎 |
| Desafios da semana | entrada 15–30, prêmio 30–70 💎 |
| Infinito, por caverna | 1 + ¼ da profundidade (Bolsa de Couro +1) |

| Gastos | Valor |
| --- | --- |
| Roupas | 300 / 650 / 1200 💎 |
| Picaretas | 250 / 500 / 1000 💎 |
| Liberar camada antes da hora | 200 / 400 / 700 💎 |
| Recarga de energia | 40 💎, dobrando no mesmo dia |
| Renascer no Infinito | 30 💎, dobrando |

### Configurar o placar online (Supabase)

1. Crie um projeto em [supabase.com](https://supabase.com).
2. **SQL Editor** → cole o conteúdo de [`supabase/schema.sql`](supabase/schema.sql) → **Run**.
3. **Authentication → Sign In / Providers** → ative **Allow anonymous sign-ins** (cada aparelho vira um jogador, sem senha).
4. Copie `.env.example` para `.env` e preencha `VITE_SUPABASE_URL` e `VITE_SUPABASE_ANON_KEY` (Project Settings → API).
5. `npm run build` e `npx cap sync android`.

Sem o `.env`, o jogo funciona normalmente offline e o placar mostra "não configurado".

**Limite atual:** o aviso "amigo te desafiou" aparece quando o jogo é aberto (ou volta do segundo plano). Para avisar com o app fechado é preciso push (Firebase Cloud Messaging + uma Edge Function do Supabase), que ainda não está configurado.

## Novidades da v7.1

- **Modo à vista**: no topo da partida, uma etiqueta colorida diz onde você está (⛏ Descida · fase 6, ∞ Infinito · caverna 4, 🧩 Puzzle do dia, 🏆 Desafio · câmara 2/3), e a moldura do tabuleiro usa a mesma cor.
- **Custos claros**: ao morrer, um recibo mostra o que foi gasto (energia −1 e quanto resta) e cada botão diz o seu custo (carga de desfazer, vida, diamantes ou habilidade, como a Pena de Fênix). Um "−1" vermelho sobe do contador gasto.
- **Desfazer limitado**: 3 cargas por tentativa na campanha (recomeçar devolve). A **dica** saiu do jogo; as cartas Lampião, Mapa e Visão do Guardião ganharam efeitos novos.
- **O tempo corre**: sem botão de esperar. Em cavernas com rastejadores, bombas ou gêiseres, o mundo dá um passo sozinho a cada 1,15 s parado (o anel ⏳ mostra quando).
- **Fim de camada**: a última fase mostra **Continuar**, que volta à Descida, comemora a camada nova e desce até ela.
- **Gestos mais precisos**: diagonais ambíguas são ignoradas, passos extras do arrasto pedem uma célula inteira e não se acumulam enquanto o explorador ainda está andando.

## Novidades da v7

- **A Descida**: o início virou um corte vertical da terra. A campanha inteira é um caminho que desce pelas camadas (Bosque → Picos → Forja → Cristal), com régua de profundidade. O explorador fica na fase atual com a lanterna acesa, e as fases mais fundas ficam no escuro. Tocar numa fase abre uma ficha que sobe de baixo (estrelas, meta, seu melhor, Jogar). Não há mais as telas separadas de mapa e de fases.
- **Navegação nova**: barra superior e cinto de ferramentas fixos (Loja · Oficina · **Descer** · Modos · Perfil). Só o conteúdo troca: as abas deslizam para os lados, as páginas internas entram por cima e voltam com o botão ‹ ou com o voltar do Android.
- **Modos** reúne recompensa diária, missões, Modo Infinito, Puzzle do dia e Desafios da semana. **Perfil** reúne nome, nível, estatísticas, conquistas, relíquias, cartas e o guia de mecânicas.
- **Explorador redesenhado** (`src/game/miner.ts`): traço cartoon com sombreado em duas cores, desenhado por parâmetros (vista, passada, golpe, respiração, piscada, expressão). Na caverna são 32 quadros: respira, pisca, anda alternando as pernas com poeira nos pés, cava com a picareta subindo e descendo, empurra inclinado, desce do alto ao entrar, se achata ao pousar, leva susto e tomba ao morrer, e comemora com pulinhos ao vencer. Nos menus ele é animado ao vivo (Descida, Oficina e Perfil) e reage ao toque.

## Novidades da v6.2

- **Menu reorganizado**: *Jogar* leva à campanha (mapa → região → fases). Os outros modos ficam separados: **Modo Infinito** (antiga Expedição), **Puzzle do dia** e **Desafios da semana** (antigas Expedições especiais).
- **Recompensa diária**: check-in de 7 dias (substitui o baú diário). Os **Cristais do Abismo** agora vêm só do check-in e liberam prêmios na Trilha dos Cristais, que recomeça ao ser completada.
- **Mapa**: tocar numa região abre as fases (ou a tela de desbloqueio); as placas mostram o progresso real.
- **Oficina**: o explorador foi redesenhado (mais arredondado) e a oficina mostra o desenho real da caverna, com poses (frente, andando, cavando, costas) e miniaturas de cada roupa e picareta.
- **Diamantes**: ao ganhar, os diamantes explodem, voam até o contador e o número sobe, com som e vibração.

## Sistemas do jogo

- **Perfil, XP e nível**: cada caverna dá XP; cada nível novo dá 10 💎.
- **Energia**: 5 unidades, cada derrota consome 1. Recarga gratuita 30 min após zerar, ou recarga com diamantes (100, dobrando no mesmo dia).
- **Puzzle diário**: caverna difícil igual para todos no dia, entrada 12 💎, prêmio 36 💎, 1 tentativa, limite de gestos (todo gesto conta), sem desfazer/dicas.
- **Missões diárias** (3) com resgate manual, **check-in diário** de 7 dias e **conquistas** (42) com resgate.
- **Loja** de diamantes (modo de desenvolvimento: crédito grátis, sem cobrança real) e **Oficina** com skins e picaretas que aparecem no mineiro dentro da caverna.
- **Relíquias**: 12 (comum, rara e épica por região), encontradas no Modo Infinito; coleção completa dá 25 💎.
- **Modo Infinito**: 3 vidas, cartas por raridade a cada 3 cavernas e renascimento pago (15 💎, dobrando).

A arte dos menus (cenário do topo, mapa, retratos das skins, picaretas, ícones da barra inferior, insígnias, baú) foi recortada das ilustrações de referência e fica em `public/assets/ui/`. Para trocar por artes finais, basta substituir os arquivos mantendo os nomes. O tabuleiro usa o traço da v5, portado para `src/game/legacyArt.ts`.

## Mecânicas por região

- **Bosque Perdido** — terra, rochas com gravidade, empurrar, raízes (2 golpes), chave e portão, placa e porta, setas de mão única.
- **Picos Congelados** — gelo liso (desliza até bater), rochas que patinam, gelo rachado (vira espinhos), rastejadores (esmague com uma rocha para virar diamante).
- **Forja Vulcânica** — lava (jogue uma rocha para fazer ponte), bombas com pavio e obsidiana, gêiseres em ciclo, espinhos.
- **Abismo de Cristal** — interruptores com barreiras vermelhas/azuis, portais, e combinações de tudo.
- **Gruta dos Cogumelos** — cogumelo-mola e caixote.
- **Mina Abandonada** — vagonete, trilhos, tábuas e agulhas.
- **Covil das Sombras** — escuridão, tochas e vultos.
- **Ruínas Invertidas** — runa da gravidade e pedra-pluma.

Regra das rochas: **uma rocha sozinha nunca esmaga** o explorador (nem caindo). **Duas ou mais empilhadas esmagam.**

## Desenvolvimento

Requisitos: Node 22+ (o projeto usa Node 24).

```bash
npm install
npm run dev        # servidor local (abra no celular pela rede: http://<ip-do-pc>:5173)
npm test           # testes do motor de regras + todas as fases da campanha
npm run build      # checagem de tipos + build de produção em dist/
npm run levels     # gera novamente as fases da campanha (src/levels/baked)
npm run pool       # gera novamente o banco de cavernas da Expedição
```

## Gerar o APK (Android)

Requisitos: [Android Studio](https://developer.android.com/studio) (inclui o JDK e o Android SDK).

```bash
npm run build
npx cap add android      # só na primeira vez
npx cap sync android
npx cap open android     # abre no Android Studio → Build > Build Bundle(s) / APK(s)
```

Depois da primeira vez, `npm run android` faz build, sincroniza e abre o Android Studio.

Antes de publicar, troque o `appId` em [`capacitor.config.ts`](capacitor.config.ts) (`com.abismo.game`) pelo identificador do seu app na Play Store, se já existir um.

## Estrutura

```
src/
  core/          regras puras e determinísticas (sem gráficos)
    rules.ts       turno: ação, gelo, gravidade, rastejadores, bombas, gêiseres
    solver.ts      A* que valida fases e calcula a meta de movimentos
    generator.ts   gerador de cavernas por zonas e travas
    cards.ts       cartas por raridade
    mechanics.ts   fichas de "Nova mecânica!"
  levels/
    handmade.ts    tutoriais feitos à mão
    progression.ts dificuldade por região e nomes das cavernas
    baked/         fases e banco gerados offline (JSON)
  game/
    BoardScene.ts  cena Phaser: desenho, animação, gestos
    art.ts         texturas desenhadas por código (sem arquivos de imagem)
    audio.ts       efeitos e música sintetizados (Web Audio)
    session.ts     partida: estado, histórico, desfazer
    worker.ts      geração e dicas fora da thread principal
    platform.ts    Capacitor: vibração, armazenamento, botão voltar
  ui/            telas e HUD em HTML/CSS
tests/           testes (Vitest)
scripts/         geração offline das fases
legacy/          versão 5.41
```

O progresso é salvo localmente (Capacitor Preferences no Android). Se o app for atualizado mantendo o mesmo identificador (appId), diamantes, regiões liberadas e ajustes de áudio da v5 são importados na primeira abertura.
