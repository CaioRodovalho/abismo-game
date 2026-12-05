import { isCrawler, isGeyser, isWasp } from './rules.ts';
import { Floor, Obj, type State } from './types.ts';

/** Fichas das mecânicas, exibidas como "Nova mecânica!" na primeira vez que aparecem. */
export const MECHANICS: Record<string, { name: string; icon: string; desc: string; art?: string }> = {
  dig: { name: 'Escavação', icon: '⛏', desc: 'Deslize para cavar a terra. Colete os diamantes e entre na saída.' },
  rock: { name: 'Rochas', icon: '🪨', desc: 'Você pode segurar uma rocha parada na cabeça. Rocha caindo em você, ou duas empilhadas, esmagam o explorador.' },
  push: { name: 'Empurrar', icon: '➡', desc: 'Ande contra uma rocha na horizontal para empurrá-la, se houver espaço livre.' },
  root: { name: 'Raízes', icon: '🌿', desc: 'Precisam de dois golpes de picareta. Você não sai do lugar ao golpear.' },
  gate: { name: 'Chave e portão', icon: '🔑', desc: 'Cada chave abre um portão dourado.' },
  door: { name: 'Placa e porta', icon: '⬒', desc: 'A porta de pedra abre quando todas as placas têm uma rocha (ou um caixote) em cima.' },
  ice: { name: 'Gelo liso', icon: '❄', desc: 'No gelo você desliza até bater em algo.' },
  iceRock: { name: 'Rochas no gelo', icon: '🧊', desc: 'Rochas empurradas no gelo deslizam até parar.' },
  fragile: { name: 'Gelo rachado', icon: '≋', desc: 'Vira espinhos depois que você sai dele. Não dá para voltar.' },
  crawler: { name: 'Rastejador', icon: '🐛', desc: 'Anda de um lado a outro. Encostar é fatal. Uma rocha em queda o transforma em diamante.' },
  wait: { name: 'O tempo corre', icon: '⏳', desc: 'Nesta caverna, criaturas, bombas e gêiseres andam sozinhos a cada segundo, mesmo se você ficar parado.' },
  lava: { name: 'Lava', icon: '🌋', desc: 'Mortal. Uma rocha jogada na lava esfria e vira chão.' },
  bomb: { name: 'Bomba e obsidiana', icon: '💣', desc: 'Toque na bomba para acender: explode em 3 turnos. Só explosões quebram obsidiana.' },
  geyser: { name: 'Gêiser', icon: '♨', desc: 'Entra em erupção a cada 4 turnos. Brilha vermelho um turno antes.' },
  spikes: { name: 'Espinhos', icon: '▲', desc: 'Pisar é fatal. Rochas podem cobri-los.' },
  switch: { name: 'Interruptor', icon: '◐', desc: 'Troca as barreiras: vermelhas e azuis se alternam.' },
  portal: { name: 'Portal', icon: '◎', desc: 'Entre em um portal para sair pelo outro.' },
  arrow: { name: 'Mão única', icon: '➜', desc: 'Só é possível entrar na direção da seta.' },
  mushroom: { name: 'Cogumelo-mola', icon: '🍄', desc: 'Pise nele para saltar duas casas na mesma direção, por cima de espinhos, lava, rochas e rastejadores. Parede segura o salto.' },
  cart: { name: 'Vagonete', icon: '🛒', desc: 'Empurre e ele corre pelos trilhos até bater. Arrebenta tábuas e terra (e para ali) e atropela rastejadores sem parar.' },
  torch: { name: 'Tocha', icon: '🕯', desc: 'Encoste para acender. Ilumina 2 casas em volta para sempre. Vultos não entram na luz e se desfazem nela.' },
  shade: { name: 'Vulto', icon: '👻', desc: 'Persegue você pelos túneis escuros a cada tique. Não cava, não entra na luz e vira diamante quando uma tocha acende perto dele.' },
  junction: { name: 'Agulha', icon: '↪', desc: 'O vagonete que passa por ela sai na direção da seta. Pise nela para girar a seta.' },
  gravity: { name: 'Runa da gravidade', icon: '🌀', desc: 'Pise nela para inverter a gravidade: rochas passam a cair para cima e pedras-pluma para baixo. Pise de novo para desvirar.' },
  float: { name: 'Pedra-pluma', icon: '🪶', desc: 'Cai para cima! Solta, sobe até bater. Empurra-se de lado, aperta placas e esmaga bichos, igual a uma rocha.' },
  honey: { name: 'Mel', icon: '🍯', art: 'icon-honey.webp', desc: 'Rocha que cai no mel gruda e vira plataforma no ar. Quem pisa nele fica preso: o próximo gesto só serve para se soltar.' },
  wasp: { name: 'Vespa', icon: '🐝', art: 'icon-wasp.webp', desc: 'Voa para cima e para baixo sem parar, sem gravidade, e volta ao bater. A picada é fatal. Uma rocha em queda a transforma em diamante, e no mel ela fica presa.' },
  crate: { name: 'Caixote', icon: '📦', desc: 'Empurre em qualquer direção, até para cima. Não cai, aperta placas e pega fogo na lava.' },
};

export function mechanicsIn(s: State): string[] {
  const found = new Set<string>();
  for (let i = 0; i < s.obj.length; i++) {
    const o = s.obj[i];
    const f = s.floor[i];
    if (o === Obj.ROCK) found.add('rock');
    if (o === Obj.ROOT) found.add('root');
    if (o === Obj.KEY || o === Obj.GATE) found.add('gate');
    if (o === Obj.DOOR || f === Floor.PLATE) found.add('door');
    if (o === Obj.BOMB || o === Obj.OBSIDIAN) found.add('bomb');
    if (isCrawler(o)) found.add('crawler');
    if (f === Floor.ICE) found.add('ice');
    if (f === Floor.FRAGILE) found.add('fragile');
    if (f === Floor.LAVA) found.add('lava');
    if (f === Floor.SPIKES) found.add('spikes');
    if (isGeyser(f)) found.add('geyser');
    if (f === Floor.SWITCH || f === Floor.RED || f === Floor.BLUE) found.add('switch');
    if (f === Floor.PORTAL) found.add('portal');
    if (f >= Floor.ARROW_R && f <= Floor.ARROW_U) found.add('arrow');
    if (f === Floor.MUSHROOM) found.add('mushroom');
    if (o === Obj.CRATE) found.add('crate');
    if (o === Obj.CART || o === Obj.PLANKS) found.add('cart');
    if (o === Obj.TORCH || o === Obj.TORCH_LIT) found.add('torch');
    if (o === Obj.SHADE) found.add('shade');
    if (f >= Floor.JUNC_R && f <= Floor.JUNC_U) found.add('junction');
    if (f === Floor.GRAVITY) found.add('gravity');
    if (o === Obj.FLOAT) found.add('float');
    if (f === Floor.HONEY) found.add('honey');
    if (isWasp(o)) found.add('wasp');
  }
  return [...found];
}
