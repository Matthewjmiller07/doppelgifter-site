-- Online play is open to anyone who leaves an email: 3 rounds from the online set.
-- A host key still unlocks the full deck and longer games.
-- Which cards are online is data: set crdgm_cards.online.
alter table public.crdgm_cards add column online boolean not null default false;
alter table public.crdgm_rooms add column full_deck boolean not null default false;

drop function public.crdgm_create(text, int, text);
create function public.crdgm_create(p_name text, p_rounds int, p_key text, p_email text) returns jsonb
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
      insert into public.crdgm_rooms (code, rounds, full_deck)
        values (c, case when paid and p_rounds in (3,5,8) then p_rounds else 3 end, paid);
      exit;
    exception when unique_violation then null; end;
  end loop;
  insert into public.crdgm_players (code, name, is_host) values (c, n, true) returning token into t;
  return jsonb_build_object('code', c, 'token', t);
end $$;
revoke all on function public.crdgm_create(text,int,text,text) from public;
grant execute on function public.crdgm_create(text,int,text,text) to anon, authenticated;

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
      card_ids=(select array_agg(id) from (select id from public.crdgm_cards
        where id <> all(r.card_ids) and (online or r.full_deck) order by random() limit r.rounds) x) where code=r.code;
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
