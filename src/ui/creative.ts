import { actionIcon } from './actionIcon.ts';
import { parseLevel } from '../core/legend.ts';
import type { Level, RegionId } from '../core/types.ts';
import { boardPreview, minerPreview } from '../game/art.ts';
import { BoardScene } from '../game/BoardScene.ts';
import { sfx } from '../game/audio.ts';
import { GEM_ART } from '../game/assetPaths.ts';
import { addXp } from '../game/meta.ts';
import { haptic } from '../game/platform.ts';
import { REGION_ORDER, REGIONS } from '../game/regions.ts';
import { persist, save, type CaveDraft } from '../game/save.ts';
import { caveRecords, cavesOf, lastError, countPlay, deleteCave, exploreCaves, MAX_PUBLISHED, publishCave, reportCave, submitCaveWin, type PublishedCave } from '../online/caves.ts';
import { myProfile, onlineEnabled } from '../online/online.ts';
import { $, artIcon, closeModal, esc, hideScreen, openModal, regionMedal, toast } from './dom.ts';
import { boardScene, playCreative, setBoardBackground } from './play.ts';
import { friendProfilePage, modesPage, page } from './screens.ts';

/**
 * Modo Criativo: o jogador monta uma caverna no editor, vence ela (para provar que dá)
 * e publica. Amigos veem no perfil dele; todo mundo vê na lista pública.
 */

// ---------- Peças do editor ----------

interface Piece {
  ch: string;
  name: string;
  keys: (r: RegionId) => string[];
}
const F = (r: RegionId) => `${r}:floor0`;
const RAIL = 'rail10';

const GROUPS: { id: string; name: string; pieces: Piece[] }[] = [
  {
    id: 'basic',
    name: 'Básico',
    pieces: [
      { ch: '.', name: 'Terra', keys: (r) => [F(r), `${r}:dirt0`] },
      { ch: ' ', name: 'Vazio', keys: (r) => [F(r)] },
      { ch: '#', name: 'Parede', keys: (r) => [F(r), `${r}:wall0`] },
      { ch: 'O', name: 'Rocha', keys: (r) => [F(r), `${r}:rock`] },
      { ch: 'D', name: 'Diamante', keys: (r) => [F(r), 'gem'] },
      { ch: '@', name: 'Início', keys: (r) => [F(r)] },
      { ch: 'E', name: 'Saída', keys: () => ['exit'] },
    ],
  },
  {
    id: 'locks',
    name: 'Portas',
    pieces: [
      { ch: 'K', name: 'Chave', keys: (r) => [F(r), 'key'] },
      { ch: 'G', name: 'Portão', keys: (r) => [F(r), 'gate'] },
      { ch: 'p', name: 'Placa', keys: (r) => [F(r), 'plate'] },
      { ch: '|', name: 'Porta', keys: (r) => [F(r), `${r}:door`] },
      { ch: 'S', name: 'Interruptor', keys: (r) => [F(r), 'switch0'] },
      { ch: 'r', name: 'Barreira verm.', keys: (r) => [F(r), 'redUp'] },
      { ch: 'b', name: 'Barreira azul', keys: (r) => [F(r), 'blueUp'] },
      { ch: 'R', name: 'Raiz', keys: (r) => [F(r), `${r}:root`] },
      { ch: 'X', name: 'Obsidiana', keys: (r) => [F(r), 'obsidian'] },
    ],
  },
  {
    id: 'danger',
    name: 'Perigos',
    pieces: [
      { ch: '^', name: 'Espinhos', keys: (r) => [`${r}:spikes`] },
      { ch: 'L', name: 'Lava', keys: () => ['lava0'] },
      { ch: 'c', name: 'Bicho →', keys: (r) => [F(r), `${r}:crawler0`] },
      { ch: 'q', name: 'Bicho ←', keys: (r) => [F(r), `${r}:crawler0|flip`] },
      { ch: 'B', name: 'Bomba', keys: (r) => [F(r), 'bomb'] },
      { ch: 'g', name: 'Gêiser', keys: () => ['geyserIdle'] },
      { ch: 'h', name: 'Gêiser 2', keys: () => ['geyserWarn'] },
      { ch: 'f', name: 'Chão rachado', keys: (r) => [`${r}:fragile`] },
    ],
  },
  {
    id: 'move',
    name: 'Movimento',
    pieces: [
      { ch: '~', name: 'Gelo', keys: () => ['ice'] },
      { ch: '>', name: 'Seta →', keys: (r) => [F(r), 'arrow0'] },
      { ch: 'v', name: 'Seta ↓', keys: (r) => [F(r), 'arrow1'] },
      { ch: '<', name: 'Seta ←', keys: (r) => [F(r), 'arrow2'] },
      { ch: 'a', name: 'Seta ↑', keys: (r) => [F(r), 'arrow3'] },
      { ch: 'P', name: 'Portal', keys: (r) => [F(r), 'portal'] },
      { ch: 'm', name: 'Cogumelo', keys: (r) => [F(r), 'mushroom'] },
      { ch: 'C', name: 'Caixote', keys: (r) => [F(r), 'crate'] },
    ],
  },
  {
    id: 'mine',
    name: 'Mina',
    pieces: [
      { ch: '=', name: 'Trilho', keys: () => [RAIL] },
      { ch: 'V', name: 'Vagonete', keys: () => [RAIL, 'cart'] },
      { ch: 'Z', name: 'Tábuas', keys: () => [RAIL, 'planks'] },
      { ch: '+', name: 'Terra no trilho', keys: (r) => [RAIL, `${r}:dirt0`] },
      { ch: '}', name: 'Agulha →', keys: () => ['junc0'] },
      { ch: 'y', name: 'Agulha ↓', keys: () => ['junc1'] },
      { ch: '{', name: 'Agulha ←', keys: () => ['junc2'] },
      { ch: 'Y', name: 'Agulha ↑', keys: () => ['junc3'] },
    ],
  },
  {
    id: 'shadow',
    name: 'Sombras',
    pieces: [
      { ch: 'T', name: 'Tocha', keys: (r) => [F(r), 'torch'] },
      { ch: 't', name: 'Tocha acesa', keys: (r) => [F(r), 'torchLit'] },
      { ch: 'w', name: 'Vulto', keys: (r) => [F(r), 'shade'] },
    ],
  },
  {
    id: 'ruins',
    name: 'Ruínas',
    pieces: [
      { ch: 'U', name: 'Runa', keys: () => ['rune0'] },
      { ch: 'o', name: 'Pedra-pluma', keys: (r) => [F(r), 'floater'] },
    ],
  },
  {
    id: 'hive',
    name: 'Colmeia',
    pieces: [
      { ch: 'H', name: 'Mel', keys: () => ['honey'] },
      { ch: 'Q', name: 'Rocha no mel', keys: (r) => ['honey', `${r}:rock`] },
      { ch: 'W', name: 'Vespa ↑', keys: (r) => [F(r), 'wasp0'] },
      { ch: 'M', name: 'Vespa ↓', keys: (r) => [F(r), 'wasp0'] },
    ],
  },
];

const MIN_W = 7;
const MAX_W = 11;
const MIN_H = 7;
const MAX_H = 14;
const MAX_DRAFTS = 20;
/** Prêmio de quem vence a caverna de outro jogador pela 1ª vez. */
const WIN_REWARD = 10;
/** Prêmio do criador por pessoa que vence a caverna dele, e o teto por dia. */
const CREATOR_REWARD = 2;
const CREATOR_DAY_CAP = 40;

const today = () => new Date().toISOString().slice(0, 10);
const uid = () => Math.random().toString(36).slice(2, 10);
const rowsKey = (rows: string[]) => rows.join('|');
const isBorder = (x: number, y: number, w: number, h: number) => x === 0 || y === 0 || x === w - 1 || y === h - 1;

function blankRows(w: number, h: number): string[] {
  const g: string[][] = Array.from({ length: h }, (_, y) => Array.from({ length: w }, (_, x) => (isBorder(x, y, w, h) ? '#' : '.')));
  g[1][1] = '@';
  g[h - 1][Math.floor(w / 2)] = 'E';
  g[Math.floor(h / 2)][w - 2] = 'D';
  g[h - 3][2] = 'D';
  return g.map((r) => r.join(''));
}

function newDraft(): CaveDraft {
  const n = save.creative.drafts.length + 1;
  return { id: uid(), name: `Minha caverna ${n}`, region: 'forest', rows: blankRows(9, 11), updatedAt: Date.now() };
}

function draftLevel(d: { id: string; name: string; region: RegionId; rows: string[] }, tip?: string): Level {
  return { id: `cave-${d.id}`, region: d.region, name: d.name, w: d.rows[0].length, h: d.rows.length, rows: d.rows, tip };
}

const count = (rows: string[], ch: string) => rows.reduce((n, r) => n + [...r].filter((c) => c === ch).length, 0);

/** O que falta para a caverna poder ser testada (vazio = pronta). */
function problems(rows: string[]): string[] {
  const out: string[] = [];
  if (!count(rows, '@')) out.push('Coloque o Início');
  if (!count(rows, 'E')) out.push('Coloque a Saída');
  if (count(rows, 'P') === 1) out.push('Portal precisa de um par');
  return out;
}

// ---------- Tela principal do Criativo ----------

let tab: 'mine' | 'explore' = 'mine';
let exploreSort: 'top' | 'new' = 'top';
let myCaves: PublishedCave[] | null = null;

const regionIcon = (r: RegionId) => REGIONS[r] ? artIcon(regionMedal(r), REGIONS[r].name) : artIcon('btn-picks.png');

const PREVIEW_LIMIT = 48;
const previewCache = new Map<string, string>();
const gemIcon = `<img class="creative-gem" src="${GEM_ART}" alt="diamantes">`;

function previewOf(c: PublishedCave): string | undefined {
  const { rows, region } = c;
  if (!Object.hasOwn(REGIONS, region) || !Array.isArray(rows) || rows.length < MIN_H || rows.length > MAX_H) return;
  const width = typeof rows[0] === 'string' ? rows[0].length : 0;
  if (width < MIN_W || width > MAX_W || !rows.every((r) => typeof r === 'string' && r.length === width)) return;
  const key = `${c.id}|${region}|${rowsKey(rows)}`;
  const cached = previewCache.get(key);
  if (cached) {
    previewCache.delete(key);
    previewCache.set(key, cached);
    return cached;
  }
  try {
    const preview = boardPreview(rows, region, 10);
    if (!preview.startsWith('data:image/png;')) return;
    previewCache.set(key, preview);
    if (previewCache.size > PREVIEW_LIMIT) previewCache.delete(previewCache.keys().next().value!);
    return preview;
  } catch {
    // Uma entrada inválida do servidor mantém a medalha e não trava o catálogo.
    return;
  }
}

/** Renderiza em pequenos lotes depois que a lista fica utilizável. */
function fillPublishedPreviews(box: HTMLElement, list: PublishedCave[]) {
  const byId = new Map(list.map((c) => [c.id, c]));
  const slots = [...box.querySelectorAll<HTMLElement>('[data-cave-preview]')];
  let i = 0;
  function batch() {
    if (!box.isConnected) return;
    const end = Math.min(i + 3, slots.length);
    for (; i < end; i++) {
      const slot = slots[i]!;
      if (!slot.isConnected) continue;
      const cave = byId.get(Number(slot.dataset.cavePreview));
      const src = cave && previewOf(cave);
      if (!src) continue;
      const img = new Image();
      img.className = 'cave-preview-img';
      img.alt = '';
      img.decoding = 'async';
      img.onload = () => {
        if (slot.isConnected) slot.replaceChildren(img);
      };
      img.src = src;
    }
    if (i < slots.length) requestAnimationFrame(batch);
  }
  if (slots.length) requestAnimationFrame(batch);
}

function caveStats(c: PublishedCave) {
  return `<span class="cave-stats"><span><span class="cave-sr">${c.plays} partidas</span><span aria-hidden="true">${actionIcon('play')} ${c.plays}</span></span><span><span class="cave-sr">${c.wins} vitórias</span><span aria-hidden="true">${actionIcon('badge')} ${c.wins}</span></span><span>Meta ${c.par} mov</span></span>`;
}

function publishedCard(c: PublishedCave, mine: boolean) {
  const done = save.creative.won[String(c.id)];
  return `<div class="slab cave-card cave-illustrated">
    <span class="cave-ic cave-preview" data-cave-preview="${c.id}" aria-hidden="true">${regionIcon(c.region)}</span>
    <span class="cave-text"><b>${esc(c.name)}</b><small>${mine ? '' : `por <a data-act="owner" data-id="${esc(c.owner)}">${esc(c.ownerName)}</a> · `}${caveStats(c)}</small>${done ? `<em>✔ Vencida em ${done} mov</em>` : ''}</span>
    <span class="cave-btns">
      <button class="btn gold small" data-act="play" data-id="${c.id}">${actionIcon('play')} Jogar</button>
      ${mine ? `<button class="btn stone small" data-act="copy" data-id="${c.id}" aria-label="Editar uma cópia">${actionIcon('edit')}</button><button class="btn danger small" data-act="del" data-id="${c.id}" aria-label="Apagar">${actionIcon('delete')}</button>` : ''}
    </span>
  </div>`;
}

/** Diamantes que o criador ainda pode resgatar (vitórias novas nas cavernas dele). */
function creatorPending(list: PublishedCave[]) {
  const c = save.creative;
  if (c.payDay !== today()) {
    c.payDay = today();
    c.paidToday = 0;
  }
  const wins = list.reduce((n, cave) => n + Math.max(0, cave.wins - (c.paid[String(cave.id)] ?? 0)), 0);
  return { wins, gems: Math.min(wins * CREATOR_REWARD, Math.max(0, CREATOR_DAY_CAP - c.paidToday)) };
}

function claimCreator(list: PublishedCave[]) {
  const c = save.creative;
  let budget = Math.floor(Math.max(0, CREATOR_DAY_CAP - c.paidToday) / CREATOR_REWARD);
  let gems = 0;
  for (const cave of list) {
    const key = String(cave.id);
    const fresh = Math.max(0, cave.wins - (c.paid[key] ?? 0));
    const take = Math.min(fresh, budget);
    if (!take) continue;
    c.paid[key] = (c.paid[key] ?? 0) + take;
    budget -= take;
    gems += take * CREATOR_REWARD;
  }
  if (!gems) return;
  c.paidToday += gems;
  save.diamonds += gems;
  persist();
  sfx('gem', 3);
  haptic('success');
  toast(`💎 +${gems} pelas vitórias nas suas cavernas!`);
}

export function creativePage(): void {
  const online = onlineEnabled();
  const drafts = [...save.creative.drafts].sort((a, b) => b.updatedAt - a.updatedAt);
  const tabs = `<div class="seg cr-tabs">
      <button class="${tab === 'mine' ? 'on' : ''}" data-act="tab" data-t="mine">Minhas cavernas</button>
      <button class="${tab === 'explore' ? 'on' : ''}" data-act="tab" data-t="explore">Explorar</button>
    </div>`;
  const draftsHtml = drafts.length
    ? drafts
        .map((d) => {
          const ready = d.tested && d.tested.key === rowsKey(d.rows);
          return `<div class="slab cave-card draft">
            <span class="cave-ic">${regionIcon(d.region)}</span>
            <span class="cave-text"><b>${esc(d.name)}</b><small>${d.rows[0].length}×${d.rows.length} · ${ready ? `✔ testada em ${d.tested!.moves} mov` : 'rascunho'}</small></span>
            <span class="cave-btns"><button class="btn gold small" data-act="edit" data-id="${d.id}">Editar</button><button class="btn danger small" data-act="drop" data-id="${d.id}" aria-label="Apagar">${actionIcon('delete')}</button></span>
          </div>`;
        })
        .join('')
    : '<p class="muted small center" style="margin:2px 0 6px">Nenhum rascunho. Toque em Nova caverna para começar.</p>';

  const mineBody = `
    <button class="big3d b-teal" data-act="new"><span class="b3-ic">＋</span><span><b>Nova caverna</b><small>Toque nas peças e pinte no tabuleiro</small></span><i class="go">›</i></button>
    <div data-pay></div>
    <h2 class="mx-sec">Rascunhos</h2>
    ${draftsHtml}
    <h2 class="mx-sec">Publicadas <small class="muted">até ${MAX_PUBLISHED}</small></h2>
    <div data-mine>${online ? '<p class="muted small center">Carregando…</p>' : '<p class="muted small center">Publicar precisa do jogo online.</p>'}</div>`;

  const exploreBody = `
    <div class="seg small cr-sort">
      <button class="${exploreSort === 'top' ? 'on' : ''}" data-act="sort" data-s="top">Mais vencidas</button>
      <button class="${exploreSort === 'new' ? 'on' : ''}" data-act="sort" data-s="new">Novas</button>
    </div>
    <div data-explore>${online ? '<p class="muted small center">Carregando…</p>' : '<p class="muted small center">A lista pública precisa do jogo online.</p>'}</div>`;

  const el = page(
    { tab: 'modes', key: `creative-${tab}`, back: modesPage, title: 'Modo Criativo', sub: 'Monte cavernas e desafie seus amigos.' },
    `<div class="mx-col">${tabs}${tab === 'mine' ? mineBody : exploreBody}</div>`,
    {
      tab: (b) => {
        tab = b.dataset.t as typeof tab;
        creativePage();
      },
      sort: (b) => {
        exploreSort = b.dataset.s as typeof exploreSort;
        creativePage();
      },
      new: () => {
        if (save.creative.drafts.length >= MAX_DRAFTS) return toast(`Você já tem ${MAX_DRAFTS} rascunhos. Apague um para criar outro.`);
        const d = newDraft();
        save.creative.drafts.push(d);
        persist();
        openEditor(d);
      },
      edit: (b) => {
        const d = save.creative.drafts.find((x) => x.id === b.dataset.id);
        if (d) openEditor(d);
      },
      drop: (b) => confirmDropDraft(b.dataset.id!),
      play: (b) => {
        const id = Number(b.dataset.id);
        const c = (myCaves ?? []).concat(lastExplore ?? []).find((x) => x.id === id);
        if (c) playCave(c, creativePage);
      },
      copy: (b) => {
        const c = myCaves?.find((x) => x.id === Number(b.dataset.id));
        if (!c) return;
        if (save.creative.drafts.length >= MAX_DRAFTS) return toast(`Você já tem ${MAX_DRAFTS} rascunhos.`);
        const d: CaveDraft = { id: uid(), name: `${c.name} 2`.slice(0, 24), region: c.region, rows: [...c.rows], updatedAt: Date.now() };
        save.creative.drafts.push(d);
        persist();
        openEditor(d);
      },
      del: (b) => confirmDelete(Number(b.dataset.id)),
      owner: (b) => friendProfilePage(b.dataset.id!, creativePage),
      claim: () => {
        if (myCaves) claimCreator(myCaves);
        creativePage();
      },
    },
  );
  if (!online) return;
  if (tab === 'mine') {
    void cavesOf().then((list) => {
      const box = el.querySelector<HTMLElement>('[data-mine]');
      if (!box?.isConnected) return;
      myCaves = list;
      if (!list) return void (box.innerHTML = `<p class="muted small center">Não deu para carregar.${lastError ? `<br><small>${esc(lastError)}</small>` : ''}</p>`);
      box.innerHTML = list.length ? list.map((c) => publishedCard(c, true)).join('') : '<p class="muted small center">Teste e publique um rascunho para ele aparecer aqui e no seu perfil.</p>';
      fillPublishedPreviews(box, list);
      const pay = creatorPending(list);
      const payBox = el.querySelector<HTMLElement>('[data-pay]');
      if (payBox && pay.gems > 0)
        payBox.innerHTML = `<button class="slab duel lit" data-act="claim"><span class="duel-ic">${gemIcon}</span><span><b>Resgatar ${gemIcon} ${pay.gems}</b><small>${pay.wins} vitória${pay.wins > 1 ? 's' : ''} nova${pay.wins > 1 ? 's' : ''} nas suas cavernas</small></span><i class="go">›</i></button>`;
    });
  } else {
    void exploreCaves(exploreSort).then((list) => {
      const box = el.querySelector<HTMLElement>('[data-explore]');
      if (!box?.isConnected) return;
      lastExplore = list;
      if (!list) return void (box.innerHTML = `<p class="muted small center">Não deu para carregar.${lastError ? `<br><small>${esc(lastError)}</small>` : ''}</p>`);
      const me = myProfile()?.id;
      box.innerHTML = list.length ? list.map((c) => publishedCard(c, c.owner === me)).join('') : '<p class="muted small center">Ninguém publicou ainda. Seja o primeiro!</p>';
      fillPublishedPreviews(box, list);
    });
  }
}
let lastExplore: PublishedCave[] | null = null;

function confirmDropDraft(id: string) {
  openModal(
    `<h2>Apagar rascunho?</h2><p class="muted">Ele some deste aparelho. Cavernas já publicadas continuam publicadas.</p>
     <div class="row"><button class="btn stone" data-act="no">Cancelar</button><button class="btn danger" data-act="yes">Apagar</button></div>`,
    {
      no: () => closeModal(),
      yes: () => {
        save.creative.drafts = save.creative.drafts.filter((d) => d.id !== id);
        persist();
        closeModal();
        creativePage();
      },
    },
  );
}

function confirmDelete(id: number) {
  openModal(
    `<h2>Apagar caverna publicada?</h2><p class="muted">Ela some do seu perfil e da lista pública. Os recordes dela também.</p>
     <div class="row"><button class="btn stone" data-act="no">Cancelar</button><button class="btn danger" data-act="yes">Apagar</button></div>`,
    {
      no: () => closeModal(),
      yes: async (b) => {
        b.setAttribute('disabled', '');
        const ok = await deleteCave(id);
        closeModal();
        toast(ok ? 'Caverna apagada.' : 'Não deu para apagar agora.');
        creativePage();
      },
    },
  );
}

// ---------- Cavernas no perfil de um amigo ----------

/** Preenche a lista de cavernas de um jogador (perfil do amigo). */
export async function fillFriendCaves(box: HTMLElement, ownerId: string, ownerName: string, back: () => void) {
  if (!onlineEnabled()) return void (box.innerHTML = '');
  const list = await cavesOf(ownerId);
  if (!box.isConnected) return;
  if (!list || !list.length) {
    box.innerHTML = `<p class="muted small center">${list ? `${esc(ownerName)} ainda não publicou cavernas.` : 'Sem conexão com o servidor agora.'}</p>`;
    return;
  }
  box.innerHTML = list.map((c) => publishedCard(c, false)).join('');
  fillPublishedPreviews(box, list);
  box.onclick = (e) => {
    const b = (e.target as HTMLElement).closest<HTMLElement>('[data-act=play]');
    if (!b) return;
    const c = list.find((x) => x.id === Number(b.dataset.id));
    if (c) playCave(c, back);
  };
}

// ---------- Jogar a caverna de outro ----------

export function playCave(c: PublishedCave, back: () => void) {
  const mine = c.owner === myProfile()?.id;
  if (!mine) void countPlay(c.id);
  const level = { ...draftLevel({ id: String(c.id), name: c.name, region: c.region, rows: c.rows }, `Caverna de ${c.ownerName}. Recorde do criador: ${c.par} movimentos. Aqui não dá para desfazer: errou, recomeça.`), par: c.par };
  playCreative(level, {
    kind: 'play',
    onLeave: back,
    onWin: (moves) => {
      const key = String(c.id);
      const first = !mine && save.creative.won[key] === undefined;
      if (!mine) save.creative.won[key] = Math.min(save.creative.won[key] ?? Infinity, moves);
      let up = 0;
      if (first) {
        save.diamonds += WIN_REWARD;
        up = addXp(15);
      }
      persist();
      back();
      const beat = moves <= c.par;
      const m = openModal(
        `<small class="eyebrow">Caverna de ${esc(c.ownerName)}</small>
         <h2>${esc(c.name)}: vencida!</h2>
         <p class="moves-line">${moves} movimentos · recorde do criador <b>${c.par}</b></p>
         <p class="muted small">${beat ? (moves < c.par ? 'Você fez melhor que o criador! 🏆' : 'Igualou o criador!') : `Faltaram ${moves - c.par} para igualar o criador.`}</p>
         ${first ? `<span class="reward gem-reward">${gemIcon} +<b>${WIN_REWARD}</b></span><span class="reward">${actionIcon('xp')} +15 XP</span>` : ''}
         ${up ? '<p class="muted small">Subiu de nível!</p>' : ''}
         <div data-rec class="cave-records"><p class="muted small">Carregando recordes…</p></div>
         <div class="row"><button class="btn stone" data-act="again">${actionIcon('restart')} De novo</button><button class="btn gold" data-act="ok">Continuar</button></div>
         ${mine ? '' : '<button class="link-btn" data-act="report">⚑ Denunciar esta caverna</button>'}`,
        {
          ok: () => closeModal(),
          again: () => {
            closeModal();
            playCave(c, back);
          },
          report: (b) => {
            void reportCave(c.id).then((ok) => toast(ok ? 'Denúncia enviada. Obrigado!' : 'Não deu para enviar agora.'));
            b.remove();
          },
        },
      );
      const done = mine ? Promise.resolve(true) : submitCaveWin(c.id, moves);
      void done.then(() => caveRecords(c.id)).then((rows) => {
        const box = m.querySelector<HTMLElement>('[data-rec]');
        if (!box) return;
        box.innerHTML = rows?.length
          ? `<ol class="board mini">${rows.map((r, i) => `<li class="${r.me ? 'me' : ''}"><span class="rk">${i + 1}</span><span class="who"><b>${esc(r.name)}</b></span><span class="sc">${r.moves} mov</span></li>`).join('')}</ol>`
          : '';
      });
    },
  });
}

// ---------- Editor ----------

interface EditorState {
  draft: CaveDraft;
  rows: string[][];
  piece: string;
  group: string;
  undo: string[][][];
  painting: boolean;
  last: number;
}
let ed: EditorState | null = null;
let raf = 0;
const thumbCache = new Map<string, string>();

function thumbOf(p: Piece, r: RegionId) {
  const k = `${r}|${p.ch}`;
  let t = thumbCache.get(k);
  if (!t) {
    if (p.ch === '@') t = minerPreview(save.skin, save.pick, 72, 'face');
    else t = boardScene().thumb(p.keys(r));
    thumbCache.set(k, t);
  }
  return t;
}

/** Android: o botão voltar fecha o editor (em vez de navegar no menu escondido atrás). */
export function editorBack(): boolean {
  if (!ed) return false;
  closeEditor();
  return true;
}

function currentRows() {
  return ed!.rows.map((r) => r.join(''));
}

function saveDraft() {
  if (!ed) return;
  ed.draft.rows = currentRows();
  ed.draft.updatedAt = Date.now();
  persist();
}

function render() {
  cancelAnimationFrame(raf);
  raf = requestAnimationFrame(() => {
    if (!ed) return;
    const scene = boardScene();
    // O retângulo vem antes: o tabuleiro já nasce no lugar certo (a animação de entrada usa ele).
    fitBoard();
    try {
      scene.loadBoard(parseLevel({ rows: currentRows(), need: 0 }), ed.draft.region, false);
    } catch {
      /* sem início: não desenha */
    }
    status();
    const size = document.querySelector('#editor [data-act=size] b');
    if (size) size.textContent = `${ed.rows[0].length}×${ed.rows.length}`;
  });
}

function fitBoard() {
  const area = document.querySelector<HTMLElement>('#editor .ed-board');
  if (!area) return;
  const r = area.getBoundingClientRect();
  const pad = 6;
  const a = BoardScene.cssToCanvas(r.left + pad, r.top + pad);
  const b = BoardScene.cssToCanvas(r.right - pad, r.bottom - pad);
  boardScene().setRect({ x: a.x, y: a.y, w: b.x - a.x, h: b.y - a.y });
}

function status() {
  const box = document.querySelector<HTMLElement>('#editor [data-status]');
  if (!box || !ed) return;
  const rows = currentRows();
  const errs = problems(rows);
  const tested = ed.draft.tested && ed.draft.tested.key === rowsKey(rows);
  const gems = count(rows, 'D') + count(rows, '$') + count(rows, '*');
  box.innerHTML = errs.length
    ? `<span class="warn">⚠ ${errs.join(' · ')}</span>`
    : tested
      ? `<span class="ok">✔ Vencida em ${ed.draft.tested!.moves} mov · pronta para publicar</span>`
      : `<span>💎 ${gems} diamante${gems === 1 ? "" : "s"} · teste para publicar</span>`;
  const pub = document.querySelector<HTMLButtonElement>('#editor [data-act=publish]');
  if (pub) pub.hidden = !tested;
  const test = document.querySelector<HTMLButtonElement>('#editor [data-act=test]');
  if (test) test.classList.toggle('dim', errs.length > 0);
}

function pushUndo() {
  if (!ed) return;
  ed.undo.push(ed.rows.map((r) => [...r]));
  if (ed.undo.length > 60) ed.undo.shift();
}

/** Pinta a peça escolhida numa célula. Devolve true se mudou algo. */
function paint(i: number): boolean {
  if (!ed || i < 0) return false;
  const h = ed.rows.length;
  const w = ed.rows[0].length;
  const x = i % w;
  const y = Math.floor(i / w);
  const ch = ed.piece;
  const cur = ed.rows[y][x];
  if (cur === ch) return false;
  const border = isBorder(x, y, w, h);
  const corner = (x === 0 || x === w - 1) && (y === 0 || y === h - 1);
  // Borda: só a saída pode ir nela (fora dos cantos); apagar a saída da borda volta a ser parede.
  if (border && (ch !== 'E' || corner)) {
    if (cur === 'E' && ch !== 'E') {
      ed.rows[y][x] = '#';
      return true;
    }
    return false;
  }
  if (cur === '@') {
    if (ch !== '@') toast('Para mudar o Início de lugar, escolha a peça Início e toque onde quiser.', 2200);
    return false;
  }
  // Peças únicas: Início e Saída mudam de lugar.
  if (ch === '@' || ch === 'E') {
    for (let yy = 0; yy < h; yy++)
      for (let xx = 0; xx < w; xx++)
        if (ed.rows[yy][xx] === ch) ed.rows[yy][xx] = isBorder(xx, yy, w, h) ? '#' : ch === '@' ? ' ' : '.';
  }
  ed.rows[y][x] = ch;
  return true;
}

function resize(dw: number, dh: number) {
  if (!ed) return;
  const oh = ed.rows.length;
  const ow = ed.rows[0].length;
  const w = Math.max(MIN_W, Math.min(MAX_W, ow + dw));
  const h = Math.max(MIN_H, Math.min(MAX_H, oh + dh));
  if (w === ow && h === oh) return toast(`Tamanho entre ${MIN_W}×${MIN_H} e ${MAX_W}×${MAX_H}.`);
  pushUndo();
  const old = ed.rows;
  const g: string[][] = Array.from({ length: h }, (_, y) =>
    Array.from({ length: w }, (_, x) => {
      if (isBorder(x, y, w, h)) return '#';
      if (y < oh - 1 && x < ow - 1) return old[y][x];
      return '.';
    }),
  );
  const flat = g.flat().join('');
  if (!flat.includes('@')) g[1][1] = '@';
  // A saída fica na borda de baixo se estava em alguma borda e saiu do mapa.
  if (!flat.includes('E')) g[h - 1][Math.floor(w / 2)] = 'E';
  ed.rows = g;
  saveDraft();
  render();
}

function paletteHtml() {
  if (!ed) return '';
  const g = GROUPS.find((x) => x.id === ed!.group)!;
  return `<div class="ed-groups">${GROUPS.map((x) => `<button class="${x.id === ed!.group ? 'on' : ''}" data-act="group" data-g="${x.id}">${x.name}</button>`).join('')}</div>
    <div class="ed-pieces">${g.pieces
      .map((p) => `<button class="ed-piece ${p.ch === ed!.piece ? 'on' : ''}" data-act="piece" data-ch="${esc(p.ch)}"><img src="${thumbOf(p, ed!.draft.region)}" alt=""><small>${p.name}</small></button>`)
      .join('')}</div>`;
}

function refreshPalette() {
  const box = document.querySelector<HTMLElement>('#editor .ed-palette');
  if (box) box.innerHTML = paletteHtml();
}

function themeHtml() {
  return REGION_ORDER.map((r) => {
    const selected = ed!.draft.region === r;
    return `<button class="${selected ? 'on' : ''}" data-act="theme" data-r="${r}" aria-label="${REGIONS[r].name}" aria-pressed="${selected}">${artIcon(regionMedal(r))}</button>`;
  }).join('');
}

export function openEditor(d: CaveDraft) {
  hideScreen();
  closeModal();
  ed = { draft: d, rows: d.rows.map((r) => [...r]), piece: '.', group: 'basic', undo: [], painting: false, last: -1 };
  document.getElementById('editor')?.remove();
  const el = document.createElement('div');
  el.id = 'editor';
  el.innerHTML = `
    <header class="ed-top">
      <button class="icon-btn" data-act="close" aria-label="Voltar">${actionIcon('back')}</button>
      <button class="ed-name" data-act="rename"><b>${esc(d.name)}</b>${actionIcon('edit')}</button>
      <button class="btn gold small ed-test" data-act="test">${actionIcon('play')} Testar</button>
    </header>
    <div class="ed-bar">
      <div class="ed-theme">${themeHtml()}</div>
      <button class="ed-sizebtn" data-act="size" aria-label="Tamanho"><small>Tamanho</small><b>${d.rows[0].length}×${d.rows.length}</b></button>
    </div>
    <div class="ed-board" aria-label="Tabuleiro: toque ou arraste para pintar"></div>
    <div class="ed-tools">
      <button data-act="undo">${actionIcon('undo')} <small>Desfazer</small></button>
      <button data-act="clear">${actionIcon('broom')} <small>Limpar</small></button>
      <p class="ed-status" data-status></p>
      <button class="btn teal small" data-act="publish" hidden>${actionIcon('share')} Publicar</button>
    </div>
    <div class="ed-palette">${paletteHtml()}</div>`;
  $('#app').appendChild(el);
  $('#hud').hidden = true;
  const scene = boardScene();
  scene.setOutfit(save.skin, save.pick);
  // No editor a escuridão do Covil fica desligada: precisa enxergar o que está montando.
  scene.setFog(false);
  scene.setRendering(true);
  setBackground();

  const board = el.querySelector<HTMLElement>('.ed-board')!;
  const at = (e: PointerEvent) => boardScene().cellAt(e.clientX, e.clientY);
  board.addEventListener('pointerdown', (e) => {
    if (!ed) return;
    board.setPointerCapture(e.pointerId);
    ed.painting = true;
    pushUndo();
    const i = at(e);
    ed.last = i;
    if (paint(i)) {
      haptic('light');
      render();
    } else ed.undo.pop();
  });
  board.addEventListener('pointermove', (e) => {
    if (!ed?.painting) return;
    const i = at(e);
    if (i === ed.last) return;
    ed.last = i;
    // Início e Saída não são arrastados como pincel.
    if (ed.piece === '@' || ed.piece === 'E') return;
    if (paint(i)) render();
  });
  const stop = () => {
    if (!ed?.painting) return;
    ed.painting = false;
    saveDraft();
  };
  board.addEventListener('pointerup', stop);
  board.addEventListener('pointercancel', stop);

  el.addEventListener('click', (e) => {
    const b = (e.target as HTMLElement).closest<HTMLElement>('[data-act]');
    if (!b || !ed) return;
    const act = b.dataset.act!;
    if (act === 'close') return closeEditor();
    if (act === 'piece') {
      ed.piece = b.dataset.ch!;
      return refreshPalette();
    }
    if (act === 'group') {
      ed.group = b.dataset.g!;
      return refreshPalette();
    }
    if (act === 'theme') {
      ed.draft.region = b.dataset.r as RegionId;
      saveDraft();
      el.querySelector('.ed-theme')!.innerHTML = themeHtml();
      setBackground();
      refreshPalette();
      return render();
    }
    if (act === 'size') return sizeModal();
    if (act === 'undo') {
      const prev = ed.undo.pop();
      if (!prev) return toast('Nada para desfazer.');
      ed.rows = prev;
      saveDraft();
      return render();
    }
    if (act === 'clear') return clearModal();
    if (act === 'rename') return renameModal();
    if (act === 'test') return testDraft();
    if (act === 'publish') return publishModal();
  });
  window.addEventListener('resize', onResize);
  render();
}

const onResize = () => (ed ? render() : undefined);

function setBackground() {
  if (!ed) return;
  $('#app').style.setProperty('--accent', REGIONS[ed.draft.region].accent);
  setBoardBackground(ed.draft.region, true);
}

function closeEditor(then: () => void = creativePage) {
  if (ed) saveDraft();
  ed = null;
  cancelAnimationFrame(raf);
  window.removeEventListener('resize', onResize);
  document.getElementById('editor')?.remove();
  boardScene().setFog(true);
  boardScene().setRendering(false);
  then();
}

function sizeModal() {
  if (!ed) return;
  const line = () => `<div class="size-row"><span>Largura</span><button data-act="w-">−</button><b data-w>${ed!.rows[0].length}</b><button data-act="w+">+</button></div>
     <div class="size-row"><span>Altura</span><button data-act="h-">−</button><b data-h>${ed!.rows.length}</b><button data-act="h+">+</button></div>`;
  const m = openModal(
    `<h2>Tamanho da caverna</h2><p class="muted small">De ${MIN_W}×${MIN_H} até ${MAX_W}×${MAX_H}, contando as paredes da borda.</p>
     <div class="size-box">${line()}</div>
     <button class="btn gold" data-act="ok" style="width:100%">Pronto</button>`,
    {
      ok: () => closeModal(),
      'w-': () => step(-1, 0),
      'w+': () => step(1, 0),
      'h-': () => step(0, -1),
      'h+': () => step(0, 1),
    },
  );
  function step(dw: number, dh: number) {
    resize(dw, dh);
    const box = m.querySelector<HTMLElement>('.size-box');
    if (box) box.innerHTML = line();
  }
}

function clearModal() {
  openModal(
    `<h2>Limpar a caverna?</h2><p class="muted">Volta para uma caverna cheia de terra, com Início e Saída. Dá para desfazer.</p>
     <div class="row"><button class="btn stone" data-act="no">Cancelar</button><button class="btn danger" data-act="yes">Limpar</button></div>`,
    {
      no: () => closeModal(),
      yes: () => {
        closeModal();
        if (!ed) return;
        pushUndo();
        ed.rows = blankRows(ed.rows[0].length, ed.rows.length).map((r) => [...r]);
        saveDraft();
        render();
      },
    },
  );
}

function renameModal() {
  if (!ed) return;
  const m = openModal(
    `<h2>Nome da caverna</h2>
     <input class="name-input" id="cave-name" maxlength="24" value="${esc(ed.draft.name)}" autocomplete="off" enterkeyhint="done">
     <div class="row"><button class="btn stone" data-act="no">Cancelar</button><button class="btn gold" data-act="ok">Salvar</button></div>`,
    {
      no: () => closeModal(),
      ok: () => {
        const v = m.querySelector<HTMLInputElement>('#cave-name')!.value.trim().slice(0, 24);
        if (!v) return toast('Dê um nome para a caverna.');
        if (!ed) return closeModal();
        ed.draft.name = v;
        saveDraft();
        const b = document.querySelector('#editor .ed-name b');
        if (b) b.textContent = v;
        closeModal();
      },
    },
  );
  setTimeout(() => m.querySelector<HTMLInputElement>('#cave-name')?.select(), 200);
}

function testDraft() {
  if (!ed) return;
  const rows = currentRows();
  const errs = problems(rows);
  if (errs.length) return toast(errs.join(' · '));
  saveDraft();
  const d = ed.draft;
  closeEditor(() => {
    playCreative(draftLevel(d), {
      kind: 'test',
      onLeave: () => openEditor(d),
      onWin: (moves) => {
        d.tested = { moves, key: rowsKey(d.rows) };
        persist();
        openEditor(d);
        openModal(
          `<small class="eyebrow">Teste concluído</small><h2>Você venceu em ${moves} movimentos!</h2>
           <p class="muted">Esse vira o recorde a bater. ${onlineEnabled() ? 'Publique para seus amigos e todo mundo jogarem.' : ''}</p>
           <div class="row"><button class="btn stone" data-act="no">Continuar editando</button>${onlineEnabled() ? '<button class="btn gold" data-act="pub">Publicar</button>' : ''}</div>`,
          {
            no: () => closeModal(),
            pub: () => {
              closeModal();
              publishModal();
            },
          },
        );
      },
    });
  });
}

function publishModal() {
  if (!ed) return;
  const d = ed.draft;
  if (!d.tested || d.tested.key !== rowsKey(currentRows())) return toast('Teste e vença a caverna antes de publicar.');
  if (!onlineEnabled()) return toast('Publicar precisa do jogo online.');
  openModal(
    `<h2>Publicar "${esc(d.name)}"?</h2>
     <p class="muted">Ela aparece no seu perfil para os amigos e na lista pública do Explorar. Depois de publicada, não dá para editar (só fazer uma cópia).</p>
     <p class="muted small">Você ganha 💎 ${CREATOR_REWARD} por pessoa que vencer (até 💎 ${CREATOR_DAY_CAP} por dia).</p>
     <div class="row"><button class="btn stone" data-act="no">Cancelar</button><button class="btn gold" data-act="yes">Publicar</button></div>`,
    {
      no: () => closeModal(),
      yes: async (b) => {
        b.setAttribute('disabled', '');
        b.textContent = 'Publicando…';
        const r = await publishCave({ name: d.name, region: d.region, rows: d.rows, par: d.tested!.moves });
        closeModal();
        if (r.error) return toast(r.error, 3200);
        save.creative.drafts = save.creative.drafts.filter((x) => x.id !== d.id);
        persist();
        sfx('win');
        haptic('success');
        toast('Publicada! Seus amigos já podem jogar.', 2600);
        tab = 'mine';
        ed = null;
        closeEditor();
      },
    },
  );
}
