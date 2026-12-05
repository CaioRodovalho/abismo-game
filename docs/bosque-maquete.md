# Piloto visual: Bosque em maquete

Abra **Campanha → Bosque Perdido → fase 1, Primeiros passos**. Essa é a única fase que usa a maquete. A grade, as colisões, o custo de energia e as regras são os mesmos da versão normal.

- Moldura de madeira/pedra, piso frio, terra quente e bordas com musgo e raízes.
- O personagem chibi usa quadros pré-renderizados de um modelo 3D. O Phaser continua 2D; não há novo motor nem dependência de Three.js no jogo.
- Para ver o chibi, use **roupa Padrão** e **picareta Básica**. Os equipamentos alternativos mantêm a arte atual, sem substituir visual comprado ou desbloqueado.
- A luz acompanha o passo; terra abre com uma rachadura e poucos fragmentos; a saída muda de visual e abre ao pegar o último diamante. Nenhum desses efeitos segura o próximo comando.
- **Ajustes → Reduzir efeitos visuais** congela a vegetação e reduz o movimento. O contraste de piso, terra e porta aberta permanece.

## Executar

```sh
npm ci
npx vite --host 127.0.0.1
```

No Vite, use a URL local. Não é necessário configurar o Supabase para jogar essa fase. Depois de quaisquer alterações, use `npm run build` e `npm test`.

## Refazer os quadros (opcional, ferramenta de arte)

O atlas WebP já está no repositório. Para editá-lo, veja `scripts/diorama/model.mjs` e `render.py`. Instale Three.js 0.183.x fora do projeto (por exemplo, em um diretório de trabalho temporário), Pillow e Playwright no ambiente Python, e instale Chromium para Playwright ou informe um executável compatível. Rode:

```sh
python scripts/diorama/render.py --three /caminho/node_modules/three/build
```

O atlas tem 194 quadros de 96×96, com oito direções. Para ajustar a ordem em `render.py`, mantenha `dioramaMotion.ts` em sincronia. A picareta entra em contato aos 48 ms, quando o bloco de terra se separa em cinco fragmentos. O efeito termina em paralelo e não altera o tempo do turno.
