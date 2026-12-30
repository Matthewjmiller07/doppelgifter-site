-- crdgm is a paid game: hosting a room needs a key. Guests join with just the room code.
create table public.crdgm_keys (
  key text primary key, note text, active boolean not null default true,
  created_at timestamptz not null default now());
alter table public.crdgm_keys enable row level security;
revoke all on public.crdgm_keys from anon, authenticated;
insert into public.crdgm_keys (key, note) values (replace(gen_random_uuid()::text,'-',''), 'owner demo key');

drop function public.crdgm_create(text, int);
create function public.crdgm_create(p_name text, p_rounds int, p_key text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare c text; n text := public.crdgm_clean(p_name,16); t uuid;
  abc text := 'BCDFGHJKLMNPQRSTVWXZ'; -- no vowels, obviously
begin
  if not exists (select 1 from public.crdgm_keys where key = p_key and active) then
    raise exception 'That host key isn''t valid.'; end if;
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
revoke all on function public.crdgm_create(text,int,text) from public;
grant execute on function public.crdgm_create(text,int,text) to anon, authenticated;

-- Minting is a taster: 2 cards per visitor per day, 300 overall.
create or replace function public.crdgm_reserve_mint(p_ip text, p_name text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare i uuid;
begin
  perform pg_advisory_xact_lock(hashtext('crdgm_mint'));
  if (select count(*) from public.crdgm_mints where created_at > now() - interval '1 day') >= 300 then
    return jsonb_build_object('error','The mint has hit today''s budget. Back tomorrow.'); end if;
  if (select count(*) from public.crdgm_mints where ip_hash=p_ip and created_at > now() - interval '1 day') >= 2 then
    return jsonb_build_object('error','That''s your 2 taster cards for today. Join the waitlist for the full game.'); end if;
  insert into public.crdgm_mints (ip_hash, name) values (p_ip, p_name) returning id into i;
  return jsonb_build_object('id', i);
end $$;
