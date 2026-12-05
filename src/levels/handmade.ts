import type { Level, RegionId } from '../core/types.ts';

/**
 * Fases feitas à mão. As primeiras de cada região ensinam uma mecânica nova cada.
 * O solver confirma todas elas no teste automatizado e no script de geração.
 */
type Hand = Omit<Level, 'region' | 'w' | 'h'>;

const forest: Hand[] = [
  {
    id: 'forest-1',
    name: 'Primeiros passos',
    tip: 'Deslize para cavar. Pegue todos os diamantes e entre na saída.',
    intro: ['dig'],
    rows: ['#######', '#@..D.#', '#.....#', '#.D...#', '#....D#', '###E###'],
  },
  {
    id: 'forest-2',
    name: 'Rochas pesadas',
    tip: 'Você pode segurar uma rocha na cabeça, mas saia pelos lados: descer faz ela cair em você. Duas empilhadas esmagam na hora!',
    intro: ['rock'],
    rows: ['########', '#@  O  #', '#...O..#', '#.D.D.O#', '#.....D#', '#......#', '#E######'],
  },
  {
    id: 'forest-3',
    name: 'Empurrão',
    tip: 'Ande contra uma rocha na horizontal para empurrá-la. Ela cai se ficar sem apoio.',
    intro: ['push'],
    rows: ['#######', '#@O  .#', '### #.#', '#D# #D#', '#.....#', '#E#####'],
  },
  {
    id: 'forest-4',
    name: 'Raízes e chaves',
    tip: 'Raízes precisam de dois golpes. A chave abre um portão dourado.',
    intro: ['root', 'gate'],
    rows: ['#######', '#@.R.K#', '#####.#', '#..D..#', '###G###', '#D...D#', '###E###'],
  },
  {
    id: 'forest-5',
    name: 'O peso certo',
    tip: 'Uma rocha sobre a placa abre a porta de pedra. Só rochas ativam a placa.',
    intro: ['door'],
    rows: ['#######', '#@ O p#', '#.#####', '#.....#', '###|###', '#D.D.D#', '###E###'],
  },
];

const ice: Hand[] = [
  {
    id: 'ice-1',
    name: 'Gelo liso',
    tip: 'No gelo você desliza até bater em algo. Use paredes e rochas como freio.',
    intro: ['ice'],
    rows: ['#######', '#@~~~$#', '#~#~~~#', '#~~~###', '#$~~~~#', '###E###'],
  },
  {
    id: 'ice-2',
    name: 'Rocha patinadora',
    tip: 'Rochas empurradas no gelo deslizam até parar. Coloque-as onde precisar de um freio.',
    intro: ['iceRock'],
    rows: ['#########', '#@%~~ D.#', '#.### ###', '#$~~~~~~#', '####E####'],
  },
  {
    id: 'ice-3',
    name: 'Gelo rachado',
    tip: 'Gelo rachado vira espinhos depois que você sai dele. Planeje a rota sem voltar.',
    intro: ['fragile'],
    rows: ['#######', '#@fffD#', '#ffDff#', '#Dffff#', '###E###'],
  },
  {
    id: 'ice-4',
    name: 'O rastejador',
    tip: 'Rastejadores andam sozinhos com o tempo. Derrube uma rocha neles para virarem diamante.',
    intro: ['crawler', 'wait'],
    need: 2,
    rows: ['#########', '#@..O ..#', '#.### ###', '#q      #', '#...D...#', '####E####'],
  },
];

const fire: Hand[] = [
  {
    id: 'fire-1',
    name: 'Ponte de pedra',
    tip: 'Lava é mortal. Empurre uma rocha para dentro dela e crie uma ponte.',
    intro: ['lava'],
    rows: ['#######', '#@ O .#', '####L##', '#D...D#', '###E###'],
  },
  {
    id: 'fire-2',
    name: 'Pavio curto',
    tip: 'Toque na bomba para acender. Ela explode em 3 turnos e destrói obsidiana. Afaste-se!',
    intro: ['bomb'],
    rows: ['#######', '#@ B .#', '#XXXXX#', '#D...D#', '###E###'],
  },
  {
    id: 'fire-3',
    name: 'Ritmo dos gêiseres',
    tip: 'Gêiseres brilham antes de entrar em erupção. Fique parado e passe na hora certa.',
    intro: ['geyser'],
    rows: ['#########', '#@ ghgh #', '####### #', '#D hghgD#', '#E#######'],
  },
];

const crystal: Hand[] = [
  {
    id: 'crystal-1',
    name: 'Interruptor',
    tip: 'Interruptores trocam as barreiras: vermelhas descem e azuis sobem (e vice-versa).',
    intro: ['switch'],
    rows: ['#########', '#@ S  .D#', '###r###b#', '#D.....D#', '####E####'],
  },
  {
    id: 'crystal-2',
    name: 'Portais gêmeos',
    tip: 'Entre em um portal para sair pelo outro.',
    intro: ['portal'],
    rows: ['#######', '#@..P.#', '#######', '#D.P.D#', '###E###'],
  },
  {
    id: 'crystal-3',
    name: 'Mão única',
    tip: 'Setas só deixam passar na direção indicada. Não dá para voltar!',
    intro: ['arrow'],
    rows: ['#######', '#@.D..#', '#.##v.#', '#D...D#', '###E###'],
  },
  {
    id: 'crystal-4',
    name: 'Vai e volta',
    tip: 'Às vezes é preciso apertar o mesmo interruptor mais de uma vez.',
    rows: ['#########', '#@  S  D#', '#b#####r#', '#D  S  D#', '####E####'],
  },
];

const fungi: Hand[] = [
  {
    id: 'fungi-1',
    name: 'Salto de cogumelo',
    tip: 'Pise no cogumelo para saltar duas casas, por cima dos espinhos.',
    intro: ['mushroom'],
    rows: ['#########', '#@.m^.D.#', '#######.#', '#D.^m...#', '#E#######'],
  },
  {
    id: 'fungi-2',
    name: 'Caixote',
    tip: 'Empurre o caixote até a placa para abrir a porta. Caixotes não caem.',
    intro: ['crate'],
    rows: ['#########', '#@ C  p #', '####|####', '#D.....D#', '#####E###'],
  },
  {
    id: 'fungi-3',
    name: 'Para baixo',
    tip: 'Diferente da rocha, o caixote vai para cima e para baixo também.',
    rows: ['########', '#@.....#', '#..C.###', '#D.p.|D#', '######E#'],
  },
  {
    id: 'fungi-4',
    name: 'Pulo e empurrão',
    tip: 'Salte os espinhos e leve o caixote até a placa.',
    rows: ['###########', '#@..m^.C p#', '########|##', '#D......D.#', '#E#########'],
  },
];

const mine: Hand[] = [
  {
    id: 'mine-1',
    name: 'Vagonete',
    tip: 'Empurre o vagonete: ele corre pelo trilho até bater e arrebenta as tábuas. Você não passa por elas.',
    intro: ['cart'],
    rows: ['#######', '#D @ D#', '#  V  #', '#  =  #', '#  =  #', '###Z###', '#D = D#', '#  =  #', '#  =  #', '#E#####'],
  },
  {
    id: 'mine-2',
    name: 'Atropelo',
    tip: 'O vagonete atropela rastejadores sem parar. Mande ele antes de passar pelo túnel.',
    rows: ['#########', '#@     D#', '#.#######', '#.V==z==#', '####.####', '#D.....D#', '####E####'],
  },
  {
    id: 'mine-3',
    name: 'Agulha',
    tip: 'Pise na agulha para girar a seta. O vagonete que passa por ela segue para onde a seta aponta.',
    intro: ['junction'],
    rows: ['#########', '#@V==}= #', '#    =  #', '#####Z###', '#D   = D#', '#    =  #', '####E####'],
  },
  {
    id: 'mine-4',
    name: 'Escora',
    tip: 'Sem a terra embaixo, a rocha cai. Arrebente de longe com o vagonete e deixe a rocha cair na placa.',
    rows: ['#########', '#######O#', '#@V====+#', '#####|#p#', '#D....D##', '#E#######'],
  },
];

const shadow: Hand[] = [
  {
    id: 'shadow-1',
    name: 'Escuridão',
    tip: 'Aqui é escuro: você só enxerga perto da lanterna. Encoste numa tocha para acender. A luz dela fica para sempre.',
    intro: ['torch'],
    rows: ['#########', '#@  T   #', '#.......#', '#.D...D.#', '#.......#', '####E####'],
  },
  {
    id: 'shadow-2',
    name: 'Vulto',
    tip: 'Vultos perseguem você no escuro. Acenda uma tocha perto de um deles: a luz desfaz o vulto em diamante.',
    intro: ['shade'],
    rows: ['#########', '#@  T   #', '#       #', '#   w   #', '#T     T#', '#   D   #', '####E####'],
  },
  {
    id: 'shadow-3',
    name: 'Guardião',
    tip: 'O vulto guarda a passagem e não cava terra. Chegue até a tocha sem abrir caminho até ele.',
    rows: ['#########', '#@......#', '#.......#', '######wT#', '#D......#', '#......D#', '####E####'],
  },
  {
    id: 'shadow-4',
    name: 'Isca',
    tip: 'Às vezes é melhor esperar: deixe o vulto chegar perto da tocha e só então acenda.',
    rows: ['#########', '#@ T    #', '#       #', '#       #', '#   w   #', '#      T#', '#D     D#', '####E####'],
  },
];

const ruins: Hand[] = [
  {
    id: 'ruins-1',
    name: 'Pedra-pluma',
    tip: 'A pedra-pluma cai para cima! Tire a terra de cima dela e saia pelo lado: ela sobe até bater. Ela também aperta placas.',
    intro: ['float'],
    rows: ['#########', '#p......#', '#.......#', '#o..@...#', '###|#####', '#D....D.#', '####E####'],
  },
  {
    id: 'ruins-2',
    name: 'Runa',
    tip: 'Pise na runa para inverter a gravidade: as rochas passam a cair para cima. Pise de novo para desvirar.',
    intro: ['gravity'],
    rows: ['#########', '#@    U #', '#.......#', '####O####', '#...D...#', '#D.....D#', '####E####'],
  },
  {
    id: 'ruins-3',
    name: 'Ponte invertida',
    tip: 'Com a gravidade invertida, a pedra-pluma cai para baixo, como uma rocha. Não empurre ela: deixe cair na lava.',
    rows: ['#########', '#@  o  U#', '#... ...#', '####L####', '#D.....D#', '#...D...#', '####E####'],
  },
  {
    id: 'ruins-4',
    name: 'Contrapeso',
    tip: 'A placa está no teto. Inverta a gravidade e deixe a rocha cair para cima até ela. Desvirar agora fecha a porta de novo!',
    rows: ['#########', '#@  p  U#', '#.. . ..#', '#.. O ..#', '#.......#', '#####|###', '#D.....D#', '####E####'],
  },
];

const hive: Hand[] = [
  {
    id: 'hive-1',
    name: 'Mel grudento',
    tip: 'Pisou no mel, grudou: o próximo gesto só solta você. Calma, é só um gesto a mais.',
    intro: ['honey'],
    rows: ['#########', '#@.....D#', '#######.#', '#D..H...#', '#.#######', '#.....HD#', '#######E#'],
  },
  {
    id: 'hive-2',
    name: 'Prateleira',
    tip: 'Rocha que cai no mel gruda e fica no ar. Cave a terra embaixo da rocha pelo lado e depois pegue o diamante por baixo dela, sem medo.',
    rows: ['#########', '#@  O  D#', '#.......#', '#...H...#', '#... ...#', '#...D...#', '####E####'],
  },
  {
    id: 'hive-3',
    name: 'Zumbido',
    tip: 'A vespa sobe e desce sem parar na mesma coluna. Atravesse quando ela estiver longe. Encostar nela é fatal.',
    intro: ['wasp'],
    rows: ['#########', '#@.. ...#', '#### ##.#', '#D..M...#', '#.## ####', '#... ..D#', '#### ##.#', '#D.. ...#', '#######E#'],
  },
  {
    id: 'hive-4',
    name: 'Armadilha de mel',
    tip: 'Vespa que entra no mel fica presa para sempre (mas ainda pica quem encostar). Espere ela grudar antes de passar.',
    rows: ['#########', '#@......#', '#######.#', '#D.. ...#', '#...W...#', '#D.. ..D#', '#...H...#', '#.......#', '####E####'],
  },
];

function finish(region: RegionId, list: Hand[]): Level[] {
  return list.map((l) => ({ ...l, region, w: l.rows[0].length, h: l.rows.length }));
}

export const HANDMADE: Record<RegionId, Level[]> = {
  forest: finish('forest', forest),
  ice: finish('ice', ice),
  fire: finish('fire', fire),
  crystal: finish('crystal', crystal),
  fungi: finish('fungi', fungi),
  mine: finish('mine', mine),
  shadow: finish('shadow', shadow),
  ruins: finish('ruins', ruins),
  hive: finish('hive', hive),
};
