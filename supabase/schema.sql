-- =====================================================================
-- ABISMO — placar do Puzzle do dia, amigos e desafios (Supabase)
--
-- Como usar: Supabase → SQL Editor → cole este arquivo inteiro → Run.
-- Depois: Authentication → Sign In / Providers → ative "Allow anonymous sign-ins".
-- Pode rodar de novo sem problema (tudo é idempotente).
-- =====================================================================

-- ---------- Perfis (um por jogador; login anônimo) ----------
create table if not exists public.profiles (
  id uuid primary key references auth.users on delete cascade,
  name text not null check (char_length(name) between 1 and 16),
  friend_code text not null unique check (friend_code ~ '^[A-Z2-9]{6}$'),
  skin text not null default 'classic',
  created_at timestamptz not null default now()
);

-- Perfil público (o que os amigos veem): picareta, nível e números do jogador.
-- O próprio jogo atualiza estes campos; rodar de novo não apaga nada.
alter table public.profiles add column if not exists pick text not null default 'basic';
alter table public.profiles add column if not exists level int not null default 1 check (level between 1 and 9999);
alter table public.profiles add column if not exists diamonds int not null default 0 check (diamonds between 0 and 99999999);
alter table public.profiles add column if not exists stars int not null default 0 check (stars between 0 and 9999);
alter table public.profiles add column if not exists infinite_best int not null default 0 check (infinite_best between 0 and 99999);
alter table public.profiles add column if not exists daily_wins int not null default 0 check (daily_wins between 0 and 99999);
alter table public.profiles add column if not exists weekly_wins int not null default 0 check (weekly_wins between 0 and 99999);
alter table public.profiles add column if not exists updated_at timestamptz not null default now();

-- ---------- Resultado de cada jogador no Puzzle do dia ----------
create table if not exists public.daily_results (
  day date not null,
  user_id uuid not null references public.profiles on delete cascade,
  won boolean not null,
  gestures int not null check (gestures between 0 and 999),
  time_ms int not null check (time_ms between 0 and 86400000),
  created_at timestamptz not null default now(),
  primary key (day, user_id)
);
create index if not exists daily_results_board on public.daily_results (day, won, gestures, time_ms);

-- ---------- Amizades (sempre nos dois sentidos) ----------
create table if not exists public.friends (
  user_id uuid not null references public.profiles on delete cascade,
  friend_id uuid not null references public.profiles on delete cascade,
  created_at timestamptz not null default now(),
  primary key (user_id, friend_id),
  check (user_id <> friend_id)
);

-- ---------- Desafios do Puzzle do dia ----------
create table if not exists public.challenges (
  id bigint generated always as identity primary key,
  day date not null,
  from_id uuid not null references public.profiles on delete cascade,
  to_id uuid not null references public.profiles on delete cascade,
  seen boolean not null default false,
  created_at timestamptz not null default now(),
  unique (day, from_id, to_id),
  check (from_id <> to_id)
);
create index if not exists challenges_inbox on public.challenges (to_id, seen, day);

-- ---------- Segurança (RLS) ----------
alter table public.profiles enable row level security;
alter table public.daily_results enable row level security;
alter table public.friends enable row level security;
alter table public.challenges enable row level security;

drop policy if exists "perfis visíveis" on public.profiles;
create policy "perfis visíveis" on public.profiles for select to authenticated using (true);
drop policy if exists "cria o próprio perfil" on public.profiles;
create policy "cria o próprio perfil" on public.profiles for insert to authenticated with check (id = auth.uid());
drop policy if exists "edita o próprio perfil" on public.profiles;
create policy "edita o próprio perfil" on public.profiles for update to authenticated using (id = auth.uid()) with check (id = auth.uid());

drop policy if exists "placar visível" on public.daily_results;
create policy "placar visível" on public.daily_results for select to authenticated using (true);
-- Uma tentativa por dia: só insere (sem update), para o próprio jogador, em datas próximas de hoje.
drop policy if exists "envia o próprio resultado" on public.daily_results;
create policy "envia o próprio resultado" on public.daily_results for insert to authenticated
  with check (user_id = auth.uid() and day between current_date - 1 and current_date + 1);

drop policy if exists "vê os próprios amigos" on public.friends;
create policy "vê os próprios amigos" on public.friends for select to authenticated using (user_id = auth.uid());
drop policy if exists "desfaz amizade" on public.friends;
create policy "desfaz amizade" on public.friends for delete to authenticated using (user_id = auth.uid() or friend_id = auth.uid());

drop policy if exists "vê os próprios desafios" on public.challenges;
create policy "vê os próprios desafios" on public.challenges for select to authenticated using (from_id = auth.uid() or to_id = auth.uid());
drop policy if exists "desafia amigos" on public.challenges;
create policy "desafia amigos" on public.challenges for insert to authenticated
  with check (
    from_id = auth.uid()
    and exists (select 1 from public.friends f where f.user_id = auth.uid() and f.friend_id = to_id)
  );
drop policy if exists "marca desafio como visto" on public.challenges;
create policy "marca desafio como visto" on public.challenges for update to authenticated
  using (to_id = auth.uid()) with check (to_id = auth.uid());

-- ---------- Funções ----------

-- Adiciona um amigo pelo código (cria a amizade nos dois sentidos).
create or replace function public.add_friend(code text)
returns table (id uuid, name text)
language plpgsql security definer set search_path = public as $$
declare
  other public.profiles;
begin
  if auth.uid() is null then raise exception 'sem login'; end if;
  select * into other from public.profiles p where p.friend_code = upper(trim(code));
  if other.id is null then raise exception 'código não encontrado'; end if;
  if other.id = auth.uid() then raise exception 'esse é o seu código'; end if;
  insert into public.friends (user_id, friend_id) values (auth.uid(), other.id), (other.id, auth.uid())
    on conflict do nothing;
  return query select other.id, other.name;
end $$;
revoke all on function public.add_friend(text) from public, anon;
grant execute on function public.add_friend(text) to authenticated;

-- Posição do jogador no placar geral do dia (só vitórias contam).
create or replace function public.daily_rank(d date)
returns int
language sql stable security definer set search_path = public as $$
  -- Sem vitória hoje: nenhuma linha, e a função devolve null.
  select (
    select count(*)::int + 1 from public.daily_results r
    where r.day = d and r.won
      and (r.gestures < me.gestures or (r.gestures = me.gestures and r.time_ms < me.time_ms))
  )
  from public.daily_results me
  where me.day = d and me.user_id = auth.uid() and me.won;
$$;
revoke all on function public.daily_rank(date) from public, anon;
grant execute on function public.daily_rank(date) to authenticated;

-- Progresso na nuvem (v7.7): um save por conta Google. Contas anônimas não usam.
create table if not exists public.saves (user_id uuid primary key references auth.users (id) on delete cascade, data jsonb not null, saved_at bigint not null default 0, updated_at timestamptz not null default now());
alter table public.saves enable row level security;
drop policy if exists saves_select on public.saves;
drop policy if exists saves_insert on public.saves;
drop policy if exists saves_update on public.saves;
create policy saves_select on public.saves for select to authenticated using (auth.uid() = user_id);
create policy saves_insert on public.saves for insert to authenticated with check (auth.uid() = user_id);
create policy saves_update on public.saves for update to authenticated using (auth.uid() = user_id);

-- Modo Criativo (v7.9): cavernas criadas pelos jogadores, vitórias e denúncias.
create table if not exists public.caves (id bigint generated always as identity primary key, owner uuid not null references public.profiles (id) on delete cascade, name text not null check (char_length(name) between 1 and 24), region text not null, rows jsonb not null check (jsonb_array_length(rows) between 5 and 16), w smallint not null, h smallint not null, par smallint not null, plays int not null default 0, wins int not null default 0, reports int not null default 0, created_at timestamptz not null default now());
create index if not exists caves_owner_idx on public.caves (owner);
alter table public.caves enable row level security;
drop policy if exists caves_select on public.caves;
drop policy if exists caves_insert on public.caves;
drop policy if exists caves_delete on public.caves;
create policy caves_select on public.caves for select to authenticated using (true);
create policy caves_insert on public.caves for insert to authenticated with check (auth.uid() = owner and (select count(*) from public.caves c where c.owner = auth.uid()) < 10);
create policy caves_delete on public.caves for delete to authenticated using (auth.uid() = owner);
create table if not exists public.cave_wins (cave_id bigint not null references public.caves (id) on delete cascade, user_id uuid not null references public.profiles (id) on delete cascade, moves smallint not null, at timestamptz not null default now(), primary key (cave_id, user_id));
alter table public.cave_wins enable row level security;
drop policy if exists cave_wins_select on public.cave_wins;
create policy cave_wins_select on public.cave_wins for select to authenticated using (true);
create table if not exists public.cave_reports (cave_id bigint not null references public.caves (id) on delete cascade, user_id uuid not null references auth.users (id) on delete cascade, primary key (cave_id, user_id));
alter table public.cave_reports enable row level security;
create or replace function public.cave_play(cid bigint) returns void language sql security definer set search_path = public as $$ update public.caves set plays = plays + 1 where id = cid and owner <> auth.uid(); $$;
create or replace function public.cave_win(cid bigint, mv int) returns void language plpgsql security definer set search_path = public as $$ begin if auth.uid() is null then raise exception 'sem login'; end if; if exists (select 1 from public.caves where id = cid and owner = auth.uid()) then return; end if; if exists (select 1 from public.cave_wins where cave_id = cid and user_id = auth.uid()) then update public.cave_wins set moves = least(moves, mv), at = now() where cave_id = cid and user_id = auth.uid(); else insert into public.cave_wins (cave_id, user_id, moves) values (cid, auth.uid(), mv); update public.caves set wins = wins + 1 where id = cid; end if; end $$;
create or replace function public.cave_report(cid bigint) returns void language plpgsql security definer set search_path = public as $$ begin if auth.uid() is null then return; end if; insert into public.cave_reports (cave_id, user_id) values (cid, auth.uid()) on conflict do nothing; if found then update public.caves set reports = reports + 1 where id = cid; end if; end $$;
revoke all on function public.cave_play(bigint) from public, anon;
revoke all on function public.cave_win(bigint, int) from public, anon;
revoke all on function public.cave_report(bigint) from public, anon;
grant execute on function public.cave_play(bigint) to authenticated;
grant execute on function public.cave_win(bigint, int) to authenticated;
grant execute on function public.cave_report(bigint) to authenticated;


-- =====================================================================
-- Notificações da versão instalada na tela inicial (Web Push)
-- Cada aparelho guarda a inscrição dele e quando tocar cada lembrete.
-- A função send-push (supabase/functions/send-push) roda a cada 5 minutos e manda o que venceu.
-- =====================================================================
create table if not exists public.push_subs (
  endpoint text primary key,
  user_id uuid not null references public.profiles on delete cascade,
  p256dh text not null,
  auth text not null,
  energy_at timestamptz,
  reward_at timestamptz,
  puzzle_at timestamptz,
  active_at timestamptz not null default now(),
  created_at timestamptz not null default now()
);
create index if not exists push_subs_user on public.push_subs (user_id);
alter table public.push_subs enable row level security;
drop policy if exists "vê as próprias inscrições" on public.push_subs;
create policy "vê as próprias inscrições" on public.push_subs for select to authenticated using (user_id = auth.uid());
drop policy if exists "inscreve o aparelho" on public.push_subs;
create policy "inscreve o aparelho" on public.push_subs for insert to authenticated with check (user_id = auth.uid());
drop policy if exists "atualiza a inscrição" on public.push_subs;
create policy "atualiza a inscrição" on public.push_subs for update to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());
drop policy if exists "remove a inscrição" on public.push_subs;
create policy "remove a inscrição" on public.push_subs for delete to authenticated using (user_id = auth.uid());

-- Desafio já avisado por push (para não avisar duas vezes).
alter table public.challenges add column if not exists pushed boolean not null default false;


-- =====================================================================
-- Pedidos de amizade (pelo ranking geral / perfil de outros jogadores)
-- Quem pede grava a linha; quem recebe aceita (vira amizade nos dois sentidos) ou recusa.
-- =====================================================================
create table if not exists public.friend_requests (
  from_id uuid not null references public.profiles on delete cascade,
  to_id uuid not null references public.profiles on delete cascade,
  created_at timestamptz not null default now(),
  primary key (from_id, to_id),
  check (from_id <> to_id)
);
create index if not exists friend_requests_to on public.friend_requests (to_id);
alter table public.friend_requests enable row level security;
drop policy if exists "vê os próprios pedidos" on public.friend_requests;
create policy "vê os próprios pedidos" on public.friend_requests for select to authenticated using (from_id = auth.uid() or to_id = auth.uid());
drop policy if exists "pede amizade" on public.friend_requests;
create policy "pede amizade" on public.friend_requests for insert to authenticated with check (from_id = auth.uid());
drop policy if exists "atualiza o próprio pedido" on public.friend_requests;
create policy "atualiza o próprio pedido" on public.friend_requests for update to authenticated using (from_id = auth.uid()) with check (from_id = auth.uid());
drop policy if exists "recusa ou cancela" on public.friend_requests;
create policy "recusa ou cancela" on public.friend_requests for delete to authenticated using (from_id = auth.uid() or to_id = auth.uid());

create or replace function public.accept_friend_request(from_user uuid)
returns void language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then raise exception 'sem login'; end if;
  if not exists (select 1 from public.friend_requests where from_id = from_user and to_id = auth.uid()) then
    raise exception 'pedido não encontrado';
  end if;
  insert into public.friends (user_id, friend_id) values (auth.uid(), from_user), (from_user, auth.uid()) on conflict do nothing;
  delete from public.friend_requests where (from_id = from_user and to_id = auth.uid()) or (from_id = auth.uid() and to_id = from_user);
end $$;
revoke all on function public.accept_friend_request(uuid) from public, anon;
grant execute on function public.accept_friend_request(uuid) to authenticated;

-- ---------- Dificuldade das fases (comunidade) ----------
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
