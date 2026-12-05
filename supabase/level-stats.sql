-- =====================================================================
-- ABISMO — dificuldade das fases segundo a comunidade.
-- Cole no SQL Editor do Supabase e toque em Run (pode rodar de novo sem problema).
--
-- Guarda, por jogador e por fase das Fases: tentativas, mortes e em qual tentativa venceu.
-- Ninguém lê a tabela direto: o jogo só soma (track_level) e lê os totais (hardest_levels, level_stat).
-- =====================================================================
create table if not exists public.level_tries (
  user_id uuid not null references public.profiles on delete cascade,
  level_id text not null check (char_length(level_id) <= 40),
  tries int not null default 0,
  deaths int not null default 0,
  won_tries int,
  updated_at timestamptz not null default now(),
  primary key (user_id, level_id)
);
alter table public.level_tries enable row level security;

-- Soma uma tentativa, uma morte ou a vitória (no máximo 1 de cada por chamada).
create or replace function public.track_level(p_level text, p_try int, p_death int, p_won boolean)
returns void language plpgsql security definer set search_path = public as $$
declare t int := least(greatest(coalesce(p_try, 0), 0), 1);
        d int := least(greatest(coalesce(p_death, 0), 0), 1);
begin
  if auth.uid() is null then return; end if;
  insert into level_tries as lt (user_id, level_id, tries, deaths, won_tries)
  values (auth.uid(), left(p_level, 40), greatest(t, case when p_won then 1 else 0 end), d, case when p_won then 1 end)
  on conflict (user_id, level_id) do update set
    tries = lt.tries + t,
    deaths = lt.deaths + d,
    won_tries = coalesce(lt.won_tries, case when p_won then greatest(lt.tries + t, 1) end),
    updated_at = now();
end $$;
revoke all on function public.track_level(text, int, int, boolean) from public, anon;
grant execute on function public.track_level(text, int, int, boolean) to authenticated;

-- As fases mais difíceis: mais tentativas por jogador até vencer (quem ainda não venceu conta as que já fez).
create or replace function public.hardest_levels(p_limit int default 15)
returns table (level_id text, players int, winners int, avg_tries numeric, deaths int)
language sql stable security definer set search_path = public as $$
  select level_id,
         count(*)::int,
         count(won_tries)::int,
         round(avg(coalesce(won_tries, tries))::numeric, 1),
         sum(deaths)::int
  from level_tries
  where tries > 0
  group by level_id
  having count(*) >= 2
  order by avg(coalesce(won_tries, tries)) desc, count(won_tries)::float / count(*) asc
  limit least(greatest(p_limit, 1), 50);
$$;
grant execute on function public.hardest_levels(int) to anon, authenticated;

-- Números de uma fase (para a ficha da fase).
create or replace function public.level_stat(p_level text)
returns table (players int, winners int, avg_tries numeric, deaths int)
language sql stable security definer set search_path = public as $$
  select count(*)::int, count(won_tries)::int, round(avg(coalesce(won_tries, tries))::numeric, 1), coalesce(sum(deaths), 0)::int
  from level_tries where level_id = p_level and tries > 0;
$$;
grant execute on function public.level_stat(text) to anon, authenticated;
