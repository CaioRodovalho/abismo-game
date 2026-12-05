import type { Extra, GenParams, Lock } from '../core/generator.ts';
import { Rng } from '../core/rng.ts';
import type { RegionId } from '../core/types.ts';

/** Como cada região evolui: quais travas e extras aparecem conforme a dificuldade (0..1). */
interface Stage {
  from: number;
  locks: Lock[];
  extras: Extra[];
}

const STAGES: Record<RegionId, Stage[]> = {
  forest: [
    { from: 0, locks: ['open'], extras: ['rockDrop'] },
    { from: 0.12, locks: ['gate', 'open'], extras: ['rockDrop', 'roots'] },
    { from: 0.3, locks: ['door', 'open'], extras: ['rockDrop', 'walls'] },
    { from: 0.45, locks: ['gate', 'door'], extras: ['roots', 'rockDrop'] },
    { from: 0.6, locks: ['oneway', 'gate', 'door'], extras: ['rockDrop', 'arrows', 'walls'] },
    { from: 0.8, locks: ['door', 'gate', 'oneway', 'root'], extras: ['rockDrop', 'roots', 'arrows'] },
  ],
  ice: [
    { from: 0, locks: ['open'], extras: ['ice'] },
    { from: 0.15, locks: ['root', 'open'], extras: ['ice', 'rockDrop'] },
    { from: 0.3, locks: ['gate'], extras: ['ice', 'fragile'] },
    { from: 0.45, locks: ['open', 'gate'], extras: ['crawler', 'ice'] },
    { from: 0.6, locks: ['door', 'root'], extras: ['ice', 'fragile', 'crawler'] },
    { from: 0.8, locks: ['door', 'gate', 'oneway'], extras: ['ice', 'crawler', 'fragile', 'rockDrop'] },
  ],
  fire: [
    { from: 0, locks: ['lava'], extras: ['rockDrop'] },
    { from: 0.15, locks: ['obsidian', 'open'], extras: ['spikes'] },
    { from: 0.3, locks: ['lava', 'geyser'], extras: ['geysers', 'lavaPool'] },
    { from: 0.45, locks: ['obsidian', 'lava'], extras: ['bombVault', 'spikes'] },
    { from: 0.6, locks: ['lava', 'gate', 'obsidian'], extras: ['geysers', 'bombVault', 'lavaPool'] },
    { from: 0.8, locks: ['obsidian', 'lava', 'door'], extras: ['bombVault', 'geysers', 'spikes', 'rockDrop'] },
  ],
  crystal: [
    { from: 0, locks: ['barrier'], extras: [] },
    { from: 0.12, locks: ['portal', 'open'], extras: ['blueVault'] },
    { from: 0.3, locks: ['barrier', 'oneway'], extras: ['blueVault', 'arrows'] },
    { from: 0.45, locks: ['portal', 'gate', 'barrier'], extras: ['crawler', 'blueVault'] },
    { from: 0.6, locks: ['barrier', 'lava', 'door'], extras: ['blueVault', 'ice', 'arrows'] },
    { from: 0.8, locks: ['portal', 'barrier', 'obsidian', 'door'], extras: ['blueVault', 'crawler', 'ice', 'rockDrop'] },
  ],
  fungi: [
    { from: 0, locks: ['bounce'], extras: ['mushrooms'] },
    { from: 0.15, locks: ['crate', 'open'], extras: ['crates'] },
    { from: 0.3, locks: ['bounce', 'gate'], extras: ['mushrooms', 'crates'] },
    { from: 0.45, locks: ['crate', 'bounce'], extras: ['mushrooms', 'rockDrop', 'spikes'] },
    { from: 0.6, locks: ['bounce', 'crate', 'door'], extras: ['crates', 'mushrooms', 'lavaPool'] },
    { from: 0.8, locks: ['crate', 'bounce', 'lava', 'gate'], extras: ['mushrooms', 'crates', 'spikes', 'rockDrop'] },
  ],
  mine: [
    { from: 0, locks: ['cart'], extras: ['carts'] },
    { from: 0.15, locks: ['cart', 'open'], extras: ['carts', 'crawler'] },
    { from: 0.3, locks: ['switchTrack', 'gate'], extras: ['carts', 'rockDrop'] },
    { from: 0.45, locks: ['cart', 'switchTrack'], extras: ['carts', 'crawler', 'rockDrop'] },
    { from: 0.6, locks: ['switchTrack', 'cart', 'door'], extras: ['carts', 'spikes', 'crawler'] },
    { from: 0.8, locks: ['cart', 'switchTrack', 'gate', 'lava'], extras: ['carts', 'crawler', 'rockDrop', 'spikes'] },
  ],
  shadow: [
    { from: 0, locks: ['torch'], extras: ['torches'] },
    { from: 0.15, locks: ['torch', 'open'], extras: ['torches', 'shades'] },
    { from: 0.3, locks: ['torch', 'gate'], extras: ['shades', 'rockDrop'] },
    { from: 0.45, locks: ['torch', 'door'], extras: ['shades', 'torches', 'crawler'] },
    { from: 0.6, locks: ['torch', 'gate', 'root'], extras: ['shades', 'spikes', 'rockDrop'] },
    { from: 0.8, locks: ['torch', 'door', 'gate', 'lava'], extras: ['shades', 'torches', 'crawler', 'spikes'] },
  ],
  ruins: [
    { from: 0, locks: ['gravity'], extras: ['floaters'] },
    { from: 0.15, locks: ['gravity', 'open'], extras: ['floaters', 'rockDrop'] },
    { from: 0.3, locks: ['float', 'gravity'], extras: ['rockDrop', 'runes'] },
    { from: 0.45, locks: ['gravity', 'float', 'gate'], extras: ['floaters', 'crawler'] },
    { from: 0.6, locks: ['gravity', 'door', 'float'], extras: ['floaters', 'spikes', 'rockDrop'] },
    { from: 0.8, locks: ['gravity', 'float', 'gate', 'lava'], extras: ['floaters', 'runes', 'crawler', 'spikes'] },
  ],
  hive: [
    { from: 0, locks: ['honey'], extras: ['honeyPatches'] },
    { from: 0.15, locks: ['honey', 'open'], extras: ['honeyShelf', 'rockDrop'] },
    { from: 0.3, locks: ['honey', 'wasp'], extras: ['honeyPatches', 'rockDrop'] },
    { from: 0.45, locks: ['honey', 'wasp', 'gate'], extras: ['wasps', 'honeyShelf'] },
    { from: 0.6, locks: ['honey', 'door', 'wasp'], extras: ['wasps', 'honeyPatches', 'spikes'] },
    { from: 0.8, locks: ['honey', 'wasp', 'gate', 'door'], extras: ['wasps', 'honeyShelf', 'honeyPatches', 'rockDrop'] },
  ],
};

const SIZE: Record<RegionId, { w: [number, number]; h: [number, number] }> = {
  forest: { w: [7, 7], h: [8, 11] },
  ice: { w: [7, 8], h: [9, 11] },
  fire: { w: [8, 8], h: [9, 12] },
  crystal: { w: [8, 9], h: [10, 12] },
  fungi: { w: [8, 9], h: [10, 12] },
  mine: { w: [8, 9], h: [10, 12] },
  shadow: { w: [8, 9], h: [10, 12] },
  ruins: { w: [8, 9], h: [10, 12] },
  hive: { w: [8, 9], h: [10, 12] },
};

const lerp = (a: number, b: number, t: number) => Math.round(a + (b - a) * t);

/** Ruínas Invertidas: a trava da gravidade vem sempre primeiro (toda caverna usa a runa). */
function firstLock(region: RegionId, locks: Lock[]): Lock[] {
  const first: Partial<Record<RegionId, Lock>> = { ruins: 'gravity', hive: 'honey' };
  const f = first[region];
  if (!f || !locks.includes(f)) return locks;
  return [f, ...locks.filter((l) => l !== f)];
}

export function paramsFor(region: RegionId, difficulty: number, seed: number): GenParams {
  const t = Math.max(0, Math.min(1, difficulty));
  const rng = new Rng(seed ^ 0x9e3779b9);
  const stages = STAGES[region].filter((s) => s.from <= t);
  // Às vezes revisita um estágio anterior para variar o ritmo.
  const stage = stages.length > 1 && rng.chance(0.25) ? rng.pick(stages.slice(0, -1)) : stages[stages.length - 1];
  const size = SIZE[region];
  const h = lerp(size.h[0], size.h[1], t) + (rng.chance(0.3) ? -1 : 0);
  const zones = Math.min(1 + stage.locks.length, lerp(2, 4, t));
  return {
    region,
    w: lerp(size.w[0], size.w[1], t),
    h: Math.max(size.h[0], h),
    zones,
    locks: firstLock(region, rng.shuffle(stage.locks.slice())),
    extras: stage.extras,
    rocks: lerp(1, 4, t),
    gems: lerp(3, 7, t),
    pockets: lerp(1, 3, t),
    minLen: lerp(10, 28, t),
  };
}

/** Substantivos com gênero e complementos (masculino, feminino) para nomes corretos. */
const NOUNS: Record<RegionId, [string, 'm' | 'f'][]> = {
  forest: [['Toca', 'f'], ['Galeria', 'f'], ['Clareira', 'f'], ['Trilha', 'f'], ['Covil', 'm'], ['Bosque', 'm'], ['Gruta', 'f'], ['Refúgio', 'm']],
  ice: [['Fenda', 'f'], ['Caverna', 'f'], ['Passagem', 'f'], ['Geleira', 'f'], ['Câmara', 'f'], ['Túnel', 'm'], ['Abrigo', 'm'], ['Glaciar', 'm']],
  fire: [['Forja', 'f'], ['Caldeira', 'f'], ['Fornalha', 'f'], ['Câmara', 'f'], ['Veio', 'm'], ['Cratera', 'f'], ['Poço', 'm'], ['Fosso', 'm']],
  crystal: [['Prisma', 'm'], ['Santuário', 'm'], ['Espelho', 'm'], ['Câmara', 'f'], ['Portal', 'm'], ['Labirinto', 'm'], ['Relicário', 'm'], ['Nave', 'f']],
  fungi: [['Gruta', 'f'], ['Toca', 'f'], ['Estufa', 'f'], ['Câmara', 'f'], ['Viveiro', 'm'], ['Jardim', 'm'], ['Poço', 'm'], ['Canteiro', 'm']],
  shadow: [['Toca', 'f'], ['Cripta', 'f'], ['Passagem', 'f'], ['Câmara', 'f'], ['Covil', 'm'], ['Breu', 'm'], ['Labirinto', 'm'], ['Abrigo', 'm']],
  ruins: [['Ruína', 'f'], ['Nave', 'f'], ['Escadaria', 'f'], ['Câmara', 'f'], ['Templo', 'm'], ['Átrio', 'm'], ['Claustro', 'm'], ['Arco', 'm']],
  hive: [['Colmeia', 'f'], ['Favo', 'm'], ['Câmara', 'f'], ['Galeria', 'f'], ['Alvéolo', 'm'], ['Ninho', 'm'], ['Despensa', 'f'], ['Celeiro', 'm']],
  mine: [['Galeria', 'f'], ['Mina', 'f'], ['Poço', 'm'], ['Túnel', 'm'], ['Veio', 'm'], ['Rampa', 'f'], ['Estação', 'f'], ['Desvio', 'm']],
};
const ADJ: Record<RegionId, [string, string][]> = {
  forest: [['do Musgo', 'do Musgo'], ['das Samambaias', 'das Samambaias'], ['Esquecido', 'Esquecida'], ['do Carvalho', 'do Carvalho'], ['Úmido', 'Úmida'], ['dos Vagalumes', 'dos Vagalumes'], ['Sussurrante', 'Sussurrante'], ['das Corujas', 'das Corujas']],
  ice: [['Cristalino', 'Cristalina'], ['do Vento Norte', 'do Vento Norte'], ['Silencioso', 'Silenciosa'], ['da Aurora', 'da Aurora'], ['Azul', 'Azul'], ['do Iceberg', 'do Iceberg'], ['Congelado', 'Congelada'], ['da Nevasca', 'da Nevasca']],
  fire: [['de Basalto', 'de Basalto'], ['Rubro', 'Rubra'], ['das Brasas', 'das Brasas'], ['Sulfuroso', 'Sulfurosa'], ['do Dragão', 'do Dragão'], ['Incandescente', 'Incandescente'], ['de Cinzas', 'de Cinzas'], ['do Magma', 'do Magma']],
  crystal: [['Lunar', 'Lunar'], ['Arcano', 'Arcana'], ['Refratado', 'Refratada'], ['dos Ecos', 'dos Ecos'], ['Violeta', 'Violeta'], ['Estelar', 'Estelar'], ['Sem Fim', 'Sem Fim'], ['dos Guardiões', 'dos Guardiões']],
  fungi: [['dos Esporos', 'dos Esporos'], ['Luminoso', 'Luminosa'], ['Úmido', 'Úmida'], ['do Micélio', 'do Micélio'], ['Fosforescente', 'Fosforescente'], ['das Sombras', 'das Sombras'], ['Encantado', 'Encantada'], ['do Orvalho', 'do Orvalho']],
  shadow: [['Silencioso', 'Silenciosa'], ['dos Sussurros', 'dos Sussurros'], ['Sem Luz', 'Sem Luz'], ['Esquecido', 'Esquecida'], ['da Vela', 'da Vela'], ['Noturno', 'Noturna'], ['dos Vultos', 'dos Vultos'], ['Gelado', 'Gelada']],
  ruins: [['Invertido', 'Invertida'], ['de Ponta-Cabeça', 'de Ponta-Cabeça'], ['Flutuante', 'Flutuante'], ['dos Antigos', 'dos Antigos'], ['Suspenso', 'Suspensa'], ['das Runas', 'das Runas'], ['Sem Chão', 'Sem Chão'], ['do Avesso', 'do Avesso']],
  hive: [['Dourado', 'Dourada'], ['do Mel', 'do Mel'], ['das Abelhas', 'das Abelhas'], ['Zumbidor', 'Zumbidora'], ['Âmbar', 'Âmbar'], ['da Rainha', 'da Rainha'], ['Grudento', 'Grudenta'], ['das Vespas', 'das Vespas']],
  mine: [['do Ouro Perdido', 'do Ouro Perdido'], ['Esquecido', 'Esquecida'], ['dos Trilhos', 'dos Trilhos'], ['Desabado', 'Desabada'], ['do Capataz', 'do Capataz'], ['Profundo', 'Profunda'], ['do Carvão', 'do Carvão'], ['Assombrado', 'Assombrada']],
};

export function caveName(region: RegionId, seed: number): string {
  const rng = new Rng(seed);
  const [noun, gender] = rng.pick(NOUNS[region]);
  const adj = rng.pick(ADJ[region]);
  return `${noun} ${gender === 'm' ? adj[0] : adj[1]}`;
}
