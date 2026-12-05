# Essência: polimento da arte original

Esta branch parte da versão pública, não da maquete. Mantém o explorador 2D e suas skins, as picaretas, o enquadramento, os fundos e as cores atuais. O que muda é a leitura em movimento:

- **Explorador:** passada em 12 quadros, braços e picareta balançando, cabeça e cachecol com movimentos mais sutis; pequenos reflexos na lanterna e detalhes no casaco. O desenho também é usado em Visual e Perfil.
- **Tabuleiro:** luz discreta nas bordas das células e do contorno, mantendo os desenhos de terra, piso, rocha e porta.
- **Escavação:** a picareta levanta, bate e abre uma rachadura na terra. O desenho da própria terra é dividido em cinco fragmentos; a cor e a textura respeitam a região. Os pedaços não bloqueiam o próximo gesto.
- **Recompensas durante a fase:** diamante dá um pulso curto antes de voar ao contador, e a saída original acende ao pegar o último.
- **Acessibilidade:** com Reduzir efeitos visuais, o jogo evita a fragmentação e o brilho em movimento. A jogada continua a mesma.

Para testar, rode `npm ci` e `npx vite --host 127.0.0.1`. Entre em **Início → Fases → Bosque Perdido → Primeiros passos**. As mudanças usam os desenhos compartilhados; não há novo motor gráfico nem sprites 3D. Não mudam física, custos, progresso ou número de movimentos.
