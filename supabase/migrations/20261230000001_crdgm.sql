-- The deck itself is paid content: it lives only in public.crdgm_cards, not in this repo.
-- crdgm: party game rooms, leads and mint log. All access goes through the
-- security-definer functions below; the tables have RLS on and no policies.
create table public.crdgm_cards (
  id text primary key, kind text not null check (kind in ('name','pivot')),
  name text not null, truth text not null, decoys text[] not null, fact text not null, year int not null);
create table public.crdgm_rooms (
  code text primary key, created_at timestamptz not null default now(),
  phase text not null default 'lobby' check (phase in ('lobby','write','vote','reveal','over')),
  round int not null default 0, rounds int not null default 5,
  card_ids text[] not null default '{}', deadline timestamptz);
create table public.crdgm_players (
  id uuid primary key default gen_random_uuid(), token uuid not null unique default gen_random_uuid(),
  code text not null references public.crdgm_rooms on delete cascade,
  name text not null, score int not null default 0, is_host boolean not null default false,
  joined_at timestamptz not null default now(), last_seen timestamptz not null default now());
create unique index crdgm_players_name on public.crdgm_players (code, lower(name));
create table public.crdgm_answers (
  id uuid primary key default gen_random_uuid(),
  code text not null references public.crdgm_rooms on delete cascade, round int not null,
  player_id uuid references public.crdgm_players on delete cascade,
  kind text not null check (kind in ('truth','bluff','house')), body text not null,
  unique (code, round, player_id));
create index crdgm_answers_player on public.crdgm_answers (player_id);
create table public.crdgm_votes (
  code text not null references public.crdgm_rooms on delete cascade, round int not null,
  player_id uuid not null references public.crdgm_players on delete cascade,
  answer_id uuid not null references public.crdgm_answers on delete cascade,
  primary key (code, round, player_id));
create index crdgm_votes_answer on public.crdgm_votes (answer_id);
create index crdgm_votes_player on public.crdgm_votes (player_id);
create table public.crdgm_leads (
  id uuid primary key default gen_random_uuid(), created_at timestamptz not null default now(),
  email text not null unique, name text, plays_with text, marketing_ok boolean not null default false);
create table public.crdgm_mints (
  id uuid primary key default gen_random_uuid(), created_at timestamptz not null default now(),
  ip_hash text not null, name text not null, status text not null default 'pending',
  est_cost_cents numeric not null default 1, art_url text);
create index crdgm_mints_recent on public.crdgm_mints (created_at desc, ip_hash);

alter table public.crdgm_cards enable row level security;
alter table public.crdgm_rooms enable row level security;
alter table public.crdgm_players enable row level security;
alter table public.crdgm_answers enable row level security;
alter table public.crdgm_votes enable row level security;
alter table public.crdgm_leads enable row level security;
alter table public.crdgm_mints enable row level security;
revoke all on public.crdgm_cards, public.crdgm_rooms, public.crdgm_players, public.crdgm_answers,
  public.crdgm_votes, public.crdgm_leads, public.crdgm_mints from anon, authenticated;

create function public.crdgm_clean(t text, n int) returns text
language sql immutable set search_path = '' as $$
  select left(btrim(regexp_replace(coalesce(t,''), '[[:cntrl:][:space:]]+', ' ', 'g')), n) $$;

create function public.crdgm_lead(p_email text, p_name text, p_plays_with text, p_ok boolean) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare e text := lower(btrim(coalesce(p_email,'')));
begin
  if length(e) > 200 or e !~ '^[^\s@]+@[^\s@]+\.[^\s@]{2,}$' then
    raise exception 'That email doesn''t look right.'; end if;
  if (select count(*) from public.crdgm_leads where created_at > now() - interval '1 hour') > 500 then
    raise exception 'The waitlist is busy. Try again in an hour.'; end if;
  insert into public.crdgm_leads (email, name, plays_with, marketing_ok)
  values (e, nullif(public.crdgm_clean(p_name,60),''), nullif(public.crdgm_clean(p_plays_with,40),''), coalesce(p_ok,false))
  on conflict (email) do nothing;
  return jsonb_build_object('ok', true);
end $$;

create function public.crdgm_join(p_code text, p_name text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare r public.crdgm_rooms; n text := public.crdgm_clean(p_name,16); t uuid;
begin
  if n = '' then raise exception 'You need a name.'; end if;
  select * into r from public.crdgm_rooms where code = upper(btrim(p_code)) for update;
  if not found then raise exception 'No room with that code.'; end if;
  if r.phase = 'over' then raise exception 'That game has finished.'; end if;
  if (select count(*) from public.crdgm_players where code = r.code) >= 10 then
    raise exception 'That room is full (10 players).'; end if;
  if exists (select 1 from public.crdgm_players where code = r.code and lower(name) = lower(n)) then
    raise exception 'Someone in there is already called that.'; end if;
  insert into public.crdgm_players (code, name) values (r.code, n) returning token into t;
  return jsonb_build_object('code', r.code, 'token', t);
end $$;

create function public.crdgm_create(p_name text, p_rounds int) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare c text; n text := public.crdgm_clean(p_name,16); t uuid;
  abc text := 'BCDFGHJKLMNPQRSTVWXZ'; -- no vowels, obviously
begin
  if n = '' then raise exception 'You need a name.'; end if;
  if (select count(*) from public.crdgm_rooms where created_at > now() - interval '1 hour') > 300 then
    raise exception 'Too many rooms right now. Try again soon.'; end if;
  delete from public.crdgm_rooms where created_at < now() - interval '1 day';
  loop
    select string_agg(substr(abc, 1 + floor(random()*20)::int, 1), '') into c from generate_series(1,4);
    begin
      insert into public.crdgm_rooms (code, rounds)
        values (c, case when p_rounds in (3,5,8) then p_rounds else 5 end);
      exit;
    exception when unique_violation then null; end;
  end loop;
  insert into public.crdgm_players (code, name, is_host) values (c, n, true) returning token into t;
  return jsonb_build_object('code', c, 'token', t);
end $$;

-- Moves a (locked) room on when everyone present is done or the clock runs out.
create function public.crdgm_tick(p_code text) returns void
language plpgsql security definer set search_path = '' as $$
declare r public.crdgm_rooms; late boolean; waiting int; n int; k public.crdgm_cards;
begin
  select * into r from public.crdgm_rooms where code = p_code for update;
  late := r.deadline < now();
  if r.phase = 'write' then
    select count(*) into waiting from public.crdgm_players p
      where p.code = r.code and p.last_seen > now() - interval '30 seconds'
      and not exists (select 1 from public.crdgm_answers a where a.code=r.code and a.round=r.round and a.player_id=p.id);
    if waiting > 0 and not late then return; end if;
    select * into k from public.crdgm_cards where id = r.card_ids[r.round];
    select count(*) into n from public.crdgm_answers where code=r.code and round=r.round;
    insert into public.crdgm_answers (code, round, kind, body) values (r.code, r.round, 'truth', k.truth);
    insert into public.crdgm_answers (code, round, kind, body)
      select r.code, r.round, 'house', d from unnest(k.decoys) d order by random() limit greatest(1, 3 - n);
    update public.crdgm_rooms set phase='vote', deadline = now() + interval '60 seconds' where code=r.code;
  elsif r.phase = 'vote' then
    select count(*) into waiting from public.crdgm_players p
      where p.code = r.code and p.last_seen > now() - interval '30 seconds'
      and not exists (select 1 from public.crdgm_votes v where v.code=r.code and v.round=r.round and v.player_id=p.id);
    if waiting > 0 and not late then return; end if;
    update public.crdgm_players p set score = score
      + 2 * (select count(*) from public.crdgm_votes v join public.crdgm_answers a on a.id=v.answer_id
             where v.code=r.code and v.round=r.round and v.player_id=p.id and a.kind='truth')
      + (select count(*) from public.crdgm_votes v join public.crdgm_answers a on a.id=v.answer_id
             where v.code=r.code and v.round=r.round and a.player_id=p.id)
      where p.code = r.code;
    update public.crdgm_rooms set phase='reveal', deadline=null where code=r.code;
  end if;
end $$;

create function public.crdgm_act(p_token uuid, p_action text, p_round int, p_value text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare me public.crdgm_players; r public.crdgm_rooms; b text;
begin
  select * into me from public.crdgm_players where token = p_token;
  if not found then raise exception 'You are not in this room any more.'; end if;
  select * into r from public.crdgm_rooms where code = me.code for update;
  update public.crdgm_players set last_seen = now() where id = me.id;
  if p_round is distinct from r.round then return jsonb_build_object('ok', false); end if;

  if p_action = 'start' and r.phase in ('lobby','over') then
    if not me.is_host then raise exception 'Only the host can start.'; end if;
    if (select count(*) from public.crdgm_players where code=r.code and last_seen > now() - interval '30 seconds') < 2 then
      raise exception 'You need at least 2 players.'; end if;
    delete from public.crdgm_votes where code=r.code;
    delete from public.crdgm_answers where code=r.code;
    update public.crdgm_players set score=0 where code=r.code;
    -- replays avoid the cards this room just saw
    update public.crdgm_rooms set phase='write', round=1, deadline=now()+interval '90 seconds',
      card_ids=(select array_agg(id) from (select id from public.crdgm_cards
        where id <> all(r.card_ids) order by random() limit r.rounds) x) where code=r.code;
  elsif p_action = 'write' and r.phase = 'write' then
    b := rtrim(public.crdgm_clean(p_value,90), '. ');
    if length(b) < 3 then raise exception 'Give us a bit more than that.'; end if;
    insert into public.crdgm_answers (code, round, player_id, kind, body) values (r.code, r.round, me.id, 'bluff', b)
      on conflict (code, round, player_id) do update set body = excluded.body;
    perform public.crdgm_tick(r.code);
  elsif p_action = 'vote' and r.phase = 'vote' then
    if not exists (select 1 from public.crdgm_answers where id::text = p_value and code=r.code and round=r.round
                   and player_id is distinct from me.id) then raise exception 'You can''t vote for that one.'; end if;
    insert into public.crdgm_votes (code, round, player_id, answer_id) values (r.code, r.round, me.id, p_value::uuid)
      on conflict do nothing;
    perform public.crdgm_tick(r.code);
  elsif p_action = 'next' and r.phase = 'reveal' then
    if r.round >= r.rounds then update public.crdgm_rooms set phase='over' where code=r.code;
    else update public.crdgm_rooms set phase='write', round=round+1, deadline=now()+interval '90 seconds' where code=r.code;
    end if;
  end if;
  return jsonb_build_object('ok', true);
end $$;

create function public.crdgm_state(p_token uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare me public.crdgm_players; r public.crdgm_rooms; k public.crdgm_cards; shown boolean;
begin
  update public.crdgm_players set last_seen = now() where token = p_token returning * into me;
  if not found then raise exception 'You are not in this room any more.'; end if;
  select * into r from public.crdgm_rooms where code = me.code;
  if r.phase in ('write','vote') then
    perform public.crdgm_tick(r.code);
    select * into r from public.crdgm_rooms where code = me.code;
  end if;
  if r.round > 0 then select * into k from public.crdgm_cards where id = r.card_ids[r.round]; end if;
  shown := r.phase in ('reveal','over');
  return jsonb_build_object(
    'code', r.code, 'phase', r.phase, 'round', r.round, 'rounds', r.rounds,
    'secs', greatest(0, ceil(extract(epoch from r.deadline - now()))),
    'me', me.id, 'host', me.is_host,
    'card', case when k.id is null then null else jsonb_build_object('id',k.id,'kind',k.kind,'name',k.name,'year',k.year,
      'fact', case when shown then k.fact end) end,
    'mine', (select body from public.crdgm_answers where code=r.code and round=r.round and player_id=me.id),
    'myvote', (select answer_id from public.crdgm_votes where code=r.code and round=r.round and player_id=me.id),
    'players', (select jsonb_agg(jsonb_build_object('id',p.id,'name',p.name,'score',p.score,'host',p.is_host,
        'here', p.last_seen > now() - interval '30 seconds',
        'done', case r.phase when 'write' then exists(select 1 from public.crdgm_answers a where a.code=r.code and a.round=r.round and a.player_id=p.id)
                when 'vote' then exists(select 1 from public.crdgm_votes v where v.code=r.code and v.round=r.round and v.player_id=p.id) else false end)
        order by p.score desc, p.joined_at) from public.crdgm_players p where p.code=r.code),
    'answers', case when r.phase in ('vote','reveal','over') then
      (select jsonb_agg(jsonb_build_object('id',a.id,'body',a.body,'mine',a.player_id is not distinct from me.id,
        'kind', case when shown then a.kind end,
        'by', case when shown then (select name from public.crdgm_players where id=a.player_id) end,
        'voters', case when shown then (select coalesce(jsonb_agg(p.name),'[]') from public.crdgm_votes v
            join public.crdgm_players p on p.id=v.player_id where v.answer_id=a.id) end) order by a.id)
       from public.crdgm_answers a where a.code=r.code and a.round=r.round) end);
end $$;

-- Reserves one mint, enforcing the spend caps atomically. Service role only.
create function public.crdgm_reserve_mint(p_ip text, p_name text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare i uuid;
begin
  perform pg_advisory_xact_lock(hashtext('crdgm_mint'));
  if (select count(*) from public.crdgm_mints where created_at > now() - interval '1 day') >= 300 then
    return jsonb_build_object('error','The mint has hit today''s budget. Back tomorrow.'); end if;
  if (select count(*) from public.crdgm_mints where ip_hash=p_ip and created_at > now() - interval '1 day') >= 8 then
    return jsonb_build_object('error','That''s 8 cards today. Come back tomorrow for more.'); end if;
  insert into public.crdgm_mints (ip_hash, name) values (p_ip, p_name) returning id into i;
  return jsonb_build_object('id', i);
end $$;

revoke all on function public.crdgm_tick(text), public.crdgm_reserve_mint(text,text), public.crdgm_clean(text,int),
  public.crdgm_lead(text,text,text,boolean), public.crdgm_join(text,text), public.crdgm_create(text,int),
  public.crdgm_act(uuid,text,int,text), public.crdgm_state(uuid) from public, anon, authenticated;
grant execute on function public.crdgm_lead(text,text,text,boolean), public.crdgm_join(text,text),
  public.crdgm_create(text,int), public.crdgm_act(uuid,text,int,text), public.crdgm_state(uuid) to anon, authenticated;
grant execute on function public.crdgm_reserve_mint(text,text) to service_role;
