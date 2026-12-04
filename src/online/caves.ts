import type { RegionId } from '../core/types.ts';
import { authClient, ensureProfile } from './online.ts';

/**
 * Modo Criativo no servidor: cavernas publicadas, vitórias e denúncias.
 * Sem conexão, tudo devolve null/[] e o editor continua funcionando com os rascunhos locais.
 */

export interface PublishedCave {
  id: number;
  owner: string;
  ownerName: string;
  ownerSkin: string;
  name: string;
  region: RegionId;
  rows: string[];
  w: number;
  h: number;
  par: number;
  plays: number;
  wins: number;
  createdAt: string;
}

export interface CaveWinRow {
  userId: string;
  name: string;
  skin: string;
  moves: number;
  me: boolean;
}

/** Última mensagem de erro do servidor (aparece na tela para ajudar a descobrir o problema). */
export let lastError = '';

/** Quantas cavernas cada jogador pode ter publicadas ao mesmo tempo. */
export const MAX_PUBLISHED = 10;
/** Cavernas com tantas denúncias somem da lista pública. */
const HIDE_AT_REPORTS = 3;

type Raw = {
  id: number;
  owner: string;
  name: string;
  region: RegionId;
  rows: string[];
  w: number;
  h: number;
  par: number;
  plays: number;
  wins: number;
  created_at: string;
  profiles: { name: string; skin: string } | null;
};
// "!caves_owner_fkey": caves e profiles se ligam de dois jeitos (dono e, via cave_wins, quem venceu).
// Sem dizer qual, o servidor recusa ("more than one relationship").
const COLS = 'id,owner,name,region,rows,w,h,par,plays,wins,created_at,profiles!caves_owner_fkey(name,skin)';

const toCave = (r: Raw): PublishedCave => ({
  id: r.id,
  owner: r.owner,
  ownerName: r.profiles?.name ?? '???',
  ownerSkin: r.profiles?.skin ?? 'classic',
  name: r.name,
  region: r.region,
  rows: r.rows,
  w: r.w,
  h: r.h,
  par: r.par,
  plays: r.plays,
  wins: r.wins,
  createdAt: r.created_at,
});

async function ready() {
  const me = await ensureProfile();
  const c = authClient();
  return me && c ? { me, c } : null;
}

/** Cavernas publicadas por um jogador (as suas, ou as de um amigo). */
export async function cavesOf(ownerId?: string): Promise<PublishedCave[] | null> {
  const r = await ready();
  if (!r) return null;
  const { data, error } = await r.c
    .from('caves')
    .select(COLS)
    .eq('owner', ownerId ?? r.me.id)
    .order('created_at', { ascending: false });
  if (error) {
    lastError = error.message;
    return null;
  }
  return (data as unknown as Raw[]).map(toCave);
}

/** Lista pública: as mais vencidas ou as mais novas (sem as muito denunciadas). */
export async function exploreCaves(sort: 'top' | 'new', limit = 30): Promise<PublishedCave[] | null> {
  const r = await ready();
  if (!r) return null;
  let q = r.c.from('caves').select(COLS).lt('reports', HIDE_AT_REPORTS);
  q = sort === 'top' ? q.order('wins', { ascending: false }).order('plays', { ascending: false }) : q.order('created_at', { ascending: false });
  const { data, error } = await q.limit(limit);
  if (error) {
    lastError = error.message;
    return null;
  }
  return (data as unknown as Raw[]).map(toCave);
}

export async function publishCave(c: { name: string; region: RegionId; rows: string[]; par: number }): Promise<{ id?: number; error?: string }> {
  const r = await ready();
  if (!r) return { error: 'Sem conexão com o servidor agora (o perfil online não carregou).' };
  const { data, error } = await r.c
    .from('caves')
    .insert({ owner: r.me.id, name: c.name, region: c.region, rows: c.rows, w: c.rows[0].length, h: c.rows.length, par: c.par })
    .select('id')
    .single();
  if (error) {
    if (/row-level security|policy/i.test(error.message)) return { error: `Você já tem ${MAX_PUBLISHED} cavernas publicadas. Apague uma para publicar outra.` };
    if (/relation .* does not exist|schema cache/i.test(error.message)) return { error: 'O servidor ainda não tem o Modo Criativo. Rode o trecho novo do schema.sql no Supabase.' };
    console.warn('[criativo] publicar falhou:', error);
    return { error: `Não deu para publicar: ${error.message}` };
  }
  return { id: (data as { id: number }).id };
}

export async function deleteCave(id: number): Promise<boolean> {
  const r = await ready();
  if (!r) return false;
  const { error } = await r.c.from('caves').delete().eq('id', id);
  return !error;
}

/** Uma jogada começou (conta no "jogada X vezes" do criador). */
export async function countPlay(id: number) {
  const r = await ready();
  if (r) await r.c.rpc('cave_play', { cid: id });
}

/** Venceu: guarda o melhor número de movimentos (a 1ª vitória conta para o criador). */
export async function submitCaveWin(id: number, moves: number): Promise<boolean> {
  const r = await ready();
  if (!r) return false;
  const { error } = await r.c.rpc('cave_win', { cid: id, mv: moves });
  return !error;
}

export async function reportCave(id: number): Promise<boolean> {
  const r = await ready();
  if (!r) return false;
  const { error } = await r.c.rpc('cave_report', { cid: id });
  return !error;
}

/** Recordes de uma caverna (menos movimentos primeiro). */
export async function caveRecords(id: number, limit = 5): Promise<CaveWinRow[] | null> {
  const r = await ready();
  if (!r) return null;
  const { data, error } = await r.c.from('cave_wins').select('user_id,moves,profiles!cave_wins_user_id_fkey(name,skin)').eq('cave_id', id).order('moves', { ascending: true }).order('at', { ascending: true }).limit(limit);
  if (error) return null;
  return (data as unknown as { user_id: string; moves: number; profiles: { name: string; skin: string } | null }[]).map((w) => ({
    userId: w.user_id,
    name: w.profiles?.name ?? '???',
    skin: w.profiles?.skin ?? 'classic',
    moves: w.moves,
    me: w.user_id === r.me.id,
  }));
}
