-- =====================================================================
-- ABISMO — dificuldade das fases segundo a comunidade + melhor jogador de cada fase.
-- Cole no SQL Editor do Supabase e toque em Run (pode rodar de novo sem problema).
--
-- Guarda, por jogador e por fase das Fases: tentativas, mortes, em qual tentativa venceu
-- e o menor número de movimentos com que venceu (o "melhor jogador" é quem tem o menor).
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
alter table public.level_tries add column if not exists best_moves int;
alter table public.level_tries add column if not exists best_at timestamptz;
alter table public.level_tries enable row level security;

-- Soma uma tentativa, uma morte ou a vitória (no máximo 1 de cada por chamada).
drop function if exists public.track_level(text, int, int, boolean);
drop function if exists public.track_level(text, int, int, boolean, int);
create function public.track_level(p_level text, p_try int, p_death int, p_won boolean, p_moves int default null)
returns void language plpgsql security definer set search_path = public as $$
declare t int := least(greatest(coalesce(p_try, 0), 0), 1);
        d int := least(greatest(coalesce(p_death, 0), 0), 1);
        m int := case when p_won and p_moves between 1 and 2000 then p_moves end;
begin
  if auth.uid() is null then return; end if;
  insert into level_tries as lt (user_id, level_id, tries, deaths, won_tries, best_moves, best_at)
  values (auth.uid(), left(p_level, 40), greatest(t, case when p_won then 1 else 0 end), d, case when p_won then 1 end, m, case when m is not null then now() end)
  on conflict (user_id, level_id) do update set
    tries = lt.tries + t,
    deaths = lt.deaths + d,
    won_tries = coalesce(lt.won_tries, case when p_won then greatest(lt.tries + t, 1) end),
    best_at = case when m is not null and (lt.best_moves is null or m < lt.best_moves) then now() else lt.best_at end,
    best_moves = case when m is not null and (lt.best_moves is null or m < lt.best_moves) then m else lt.best_moves end,
    updated_at = now();
end $$;
revoke all on function public.track_level(text, int, int, boolean, int) from public, anon;
grant execute on function public.track_level(text, int, int, boolean, int) to authenticated;

-- As fases mais difíceis (mais tentativas por jogador até vencer) e quem venceu cada uma com menos movimentos.
drop function if exists public.hardest_levels(int);
create function public.hardest_levels(p_limit int default 15)
returns table (level_id text, players int, winners int, avg_tries numeric, deaths int, best_id uuid, best_name text, best_skin text, best_moves int)
language sql stable security definer set search_path = public as $$
  with agg as (
    select lt.level_id,
           count(*)::int as players,
           count(lt.won_tries)::int as winners,
           round(avg(coalesce(lt.won_tries, lt.tries))::numeric, 1) as avg_tries,
           sum(lt.deaths)::int as deaths
    from level_tries lt
    where lt.tries > 0
    group by lt.level_id
    having count(*) >= 2
  )
  select a.level_id, a.players, a.winners, a.avg_tries, a.deaths, b.user_id, p.name, p.skin, b.best_moves
  from agg a
  left join lateral (
    select x.user_id, x.best_moves from level_tries x
    where x.level_id = a.level_id and x.best_moves is not null
    order by x.best_moves asc, x.best_at asc
    limit 1
  ) b on true
  left join profiles p on p.id = b.user_id
  order by a.avg_tries desc, a.winners::float / a.players asc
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
