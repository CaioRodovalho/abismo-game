# Primeiros passos: piloto visual

O conceito de **Covil Esquecido** foi aplicado apenas à fase `forest-1` da campanha. O tabuleiro original continua 7 × 6, com três diamantes e a mesma saída. A fase seguinte e todos os outros modos mantêm a arte anterior.

- Fundo próprio do Bosque, sem elementos do puzzle na ilustração.
- Texturas independentes para paredes, terra, chão, diamantes e portão. A terra usa a mesma textura na quebra; o portão tem arte distinta para aberto e fechado.
- Moldura e HUD de pedra e bronze. Atores, skins, controles, preferências de movimento reduzido, dicas e validação das jogadas são os mesmos da Essência.

Para experimentar: **Fases → Bosque Perdido → Fase 1 (Primeiros passos)**. O piloto não cria novos tipos de obstáculo nem muda como os diamantes ou movimentos são contados.

## Expansão da prévia na branch `visual/essencia`

O acabamento agora vale para todos os tabuleiros da campanha. As nove regiões compartilham os sprites-base para chão, parede, terra, diamante e portão, com o terreno repintado pela paleta do bioma em tempo de execução. O Bosque mantém a nova ilustração; os demais usam seus próprios fundos. A terra se parte com a textura do bioma atual.

Pisos e obstáculos especiais (gelo, lava, raízes, trilhos, entre outros) mantêm as artes e sinais já conhecidos. Nenhum nível, regra, save ou modo de jogo foi alterado. A trilha de seleção também fica como estava.

## Lanterna Viva

A prévia do explorador 2D usa o conceito **Lanterna Viva** apenas na skin Padrão da fase `forest-1`. A picareta equipada, as animações da Essência e as regras continuam as mesmas. As outras skins, as outras fases e os retratos dos menus não mudam nesta avaliação.

A Lanterna Viva projeta luz âmbar no tabuleiro durante os passos, com sombra de contato separada sob as botas. O reflexo está na cena, não embutido no quadro do boneco. Essa iluminação não muda as cores da roupa, as regras nem a visibilidade de mecânicas como a escuridão do Covil.

A revisão de paleta reduz o contraste da roupa contra a pedra e deixa o âmbar no rosto e no capacete. Entram azul-petróleo, couro escuro e terracota fechado; o reflexo no piso fica mais fraco.

A variante 3/4 mostra mais os planos superiores do capacete, dos ombros e das botas, sem girar ou cisalhar o sprite. Cabeça e tronco compartilham o eixo dos pés; a passada e a picareta continuam animadas separadamente.

A pose de repouso olha de frente: olhos e lente ficam centralizados sob a vista elevada. Ao andar ou cavar, o personagem se vira no sentido do movimento e volta à pose frontal quando o turno termina.
