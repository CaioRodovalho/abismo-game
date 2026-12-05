import { isCrawler, isGeyser, isWasp } from './rules.ts';
import { Floor, Obj, type State } from './types.ts';

/** Fichas das mecânicas, exibidas como "Nova mecânica!" na primeira vez que aparecem. */
export const MECHANICS: Record<string, { name: string; art: string; desc: string }> = {
  dig: { name: 'Escavação', art: 'mechanics/dig.webp', desc: 'Deslize para cavar a terra. Colete os diamantes e entre na saída.' },
  rock: { name: 'Rochas', art: 'mechanics/rock.webp', desc: 'Você pode segurar uma rocha parada na cabeça. Rocha caindo em você, ou duas empilhadas, esmagam o explorador.' },
  push: { name: 'Empurrar', art: 'mechanics/push.webp', desc: 'Ande contra uma rocha na horizontal para empurrá-la, se houver espaço livre.' },
  root: { name: 'Raízes', art: 'mechanics/root.webp', desc: 'Precisam de dois golpes de picareta. Você não sai do lugar ao golpear.' },
  gate: { name: 'Chave e portão', art: 'mechanics/gate.webp', desc: 'Cada chave abre um portão dourado.' },
  door: { name: 'Placa e porta', art: 'mechanics/door.webp', desc: 'A porta de pedra abre quando todas as placas têm uma rocha (ou um caixote) em cima.' },
  ice: { name: 'Gelo liso', art: 'mechanics/ice.webp', desc: 'No gelo você desliza até bater em algo.' },
  iceRock: { name: 'Rochas no gelo', art: 'mechanics/iceRock.webp', desc: 'Rochas empurradas no gelo deslizam até parar.' },
  fragile: { name: 'Gelo rachado', art: 'mechanics/fragile.webp', desc: 'Vira espinhos depois que você sai dele. Não dá para voltar.' },
  crawler: { name: 'Rastejador', art: 'mechanics/crawler.webp', desc: 'Anda de um lado a outro. Encostar é fatal. Uma rocha em queda o transforma em diamante.' },
  wait: { name: 'O tempo corre', art: 'cards/hourglass.webp', desc: 'Nesta caverna, criaturas, bombas e gêiseres andam sozinhos a cada segundo, mesmo se você ficar parado.' },
  lava: { name: 'Lava', art: 'mechanics/lava.webp', desc: 'Mortal. Uma rocha jogada na lava esfria e vira chão.' },
  bomb: { name: 'Bomba e obsidiana', art: 'mechanics/bomb.webp', desc: 'Toque na bomba para acender: explode em 3 turnos. Só explosões quebram obsidiana.' },
  geyser: { name: 'Gêiser', art: 'mechanics/geyser.webp', desc: 'Entra em erupção a cada 4 turnos. Brilha vermelho um turno antes.' },
  spikes: { name: 'Espinhos', art: 'mechanics/spikes.webp', desc: 'Pisar é fatal. Rochas podem cobri-los.' },
  switch: { name: 'Interruptor', art: 'mechanics/switch.webp', desc: 'Troca as barreiras: vermelhas e azuis se alternam.' },
  portal: { name: 'Portal', art: 'mechanics/portal.webp', desc: 'Entre em um portal para sair pelo outro.' },
  arrow: { name: 'Mão única', art: 'mechanics/arrow.webp', desc: 'Só é possível entrar na direção da seta.' },
  mushroom: { name: 'Cogumelo-mola', art: 'mechanics/mushroom.webp', desc: 'Pise nele para saltar duas casas na mesma direção, por cima de espinhos, lava, rochas e rastejadores. Parede segura o salto.' },
  cart: { name: 'Vagonete', art: 'mechanics/cart.webp', desc: 'Empurre e ele corre pelos trilhos até bater. Arrebenta tábuas e terra (e para ali) e atropela rastejadores sem parar.' },
  torch: { name: 'Tocha', art: 'mechanics/torch.webp', desc: 'Encoste para acender. Ilumina 2 casas em volta para sempre. Vultos não entram na luz e se desfazem nela.' },
  shade: { name: 'Vulto', art: 'mechanics/shade.webp', desc: 'Persegue você pelos túneis escuros a cada tique. Não cava, não entra na luz e vira diamante quando uma tocha acende perto dele.' },
  junction: { name: 'Agulha', art: 'mechanics/junction.webp', desc: 'O vagonete que passa por ela sai na direção da seta. Pise nela para girar a seta.' },
  gravity: { name: 'Runa da gravidade', art: 'mechanics/gravity.webp', desc: 'Pise nela para inverter a gravidade: rochas passam a cair para cima e pedras-pluma para baixo. Pise de novo para desvirar.' },
  float: { name: 'Pedra-pluma', art: 'mechanics/float.webp', desc: 'Cai para cima! Solta, sobe até bater. Empurra-se de lado, aperta placas e esmaga bichos, igual a uma rocha.' },
  honey: { name: 'Mel', art: 'icon-honey.webp', desc: 'Rocha que cai no mel gruda e vira plataforma no ar. Quem pisa nele fica preso: o próximo gesto só serve para se soltar.' },
  wasp: { name: 'Vespa', art: 'icon-wasp.webp', desc: 'Voa para cima e para baixo sem parar, sem gravidade, e volta ao bater. A picada é fatal. Uma rocha em queda a transforma em diamante, e no mel ela fica presa.' },
  crate: { name: 'Caixote', art: 'mechanics/crate.webp', desc: 'Empurre em qualquer direção, até para cima. Não cai, aperta placas e pega fogo na lava.' },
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
