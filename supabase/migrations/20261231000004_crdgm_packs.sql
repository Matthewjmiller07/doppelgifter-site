-- Bonus packs. Every card belongs to a pack ('core' is the original deck) and a room
-- deals from whichever packs its host has switched on.
alter table public.crdgm_cards add column pack text not null default 'core';
alter table public.crdgm_rooms add column packs text[] not null default '{core}';

-- Keeps only real packs, and falls back to the core deck rather than an empty one.
create function public.crdgm_packs(p text[]) returns text[]
language sql stable set search_path = '' as $$
  select coalesce(array_agg(distinct pack order by pack), '{core}') from public.crdgm_cards where pack = any(p) $$;

-- Deals round-robin across packs so a mixed game really is mixed. Cards the room has just
-- seen go to the back of the queue, and only come up again when a small pack runs out.
create function public.crdgm_deal(p_packs text[], p_seen text[], p_full boolean, p_n int) returns text[]
language sql volatile set search_path = '' as $$
  select array_agg(id order by random()) from (
    select id from (
      select id, id = any(p_seen) as seen, random() as r,
        row_number() over (partition by pack, id = any(p_seen) order by random()) as turn
      from public.crdgm_cards where pack = any(p_packs) and (online or p_full)) c
    order by seen, turn, r limit p_n) d $$;
revoke all on function public.crdgm_packs(text[]), public.crdgm_deal(text[],text[],boolean,int) from public, anon, authenticated;

drop function public.crdgm_create(text, int, text, text);
create function public.crdgm_create(p_name text, p_rounds int, p_key text, p_email text, p_packs text[] default '{core}') returns jsonb
language plpgsql security definer set search_path = '' as $$
declare c text; n text := public.crdgm_clean(p_name,16); t uuid; paid boolean;
  abc text := 'BCDFGHJKLMNPQRSTVWXZ'; -- no vowels, obviously
begin
  if n = '' then raise exception 'You need a name.'; end if;
  paid := exists (select 1 from public.crdgm_keys where key = p_key and active);
  if not paid then perform public.crdgm_lead(p_email, n, 'Hosted online', false); end if;
  if (select count(*) from public.crdgm_rooms where created_at > now() - interval '1 hour') > 300 then
    raise exception 'Too many rooms right now. Try again soon.'; end if;
  delete from public.crdgm_rooms where created_at < now() - interval '1 day';
  loop
    select string_agg(substr(abc, 1 + floor(random()*20)::int, 1), '') into c from generate_series(1,4);
    begin
      insert into public.crdgm_rooms (code, rounds, full_deck, packs)
        values (c, case when paid and p_rounds in (3,5,8) then p_rounds else 3 end, paid, public.crdgm_packs(p_packs));
      exit;
    exception when unique_violation then null; end;
  end loop;
  insert into public.crdgm_players (code, name, is_host) values (c, n, true) returning token into t;
  return jsonb_build_object('code', c, 'token', t);
end $$;
revoke all on function public.crdgm_create(text,int,text,text,text[]) from public;
grant execute on function public.crdgm_create(text,int,text,text,text[]) to anon, authenticated;

create or replace function public.crdgm_act(p_token uuid, p_action text, p_round int, p_value text) returns jsonb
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
      card_ids=public.crdgm_deal(r.packs, r.card_ids, r.full_deck, r.rounds) where code=r.code;
  elsif p_action = 'packs' and r.phase in ('lobby','over') then
    if not me.is_host then raise exception 'Only the host can pick packs.'; end if;
    update public.crdgm_rooms set packs = public.crdgm_packs(string_to_array(p_value, ',')) where code=r.code;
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

create or replace function public.crdgm_state(p_token uuid) returns jsonb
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
    'packs', to_jsonb(r.packs), 'me', me.id, 'host', me.is_host,
    'card', case when k.id is null then null else jsonb_build_object('id',k.id,'pack',k.pack,'kind',k.kind,'name',k.name,'year',k.year,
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
