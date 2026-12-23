-- Guild Board online, 0006: the phone's copy (the phone app's design of 2026-12-22, section 5). Applied once, after 0005, as postgres
-- (cloud/README.md). Refusals are `raise exception '<code>' using errcode = 'P0001'`; the core keeps the sentence the player reads
-- for each code.
--
-- A PC seals what its pages show with a key the server never has, and leaves it here for the player's phones. The server holds only
-- ciphertext, under names that are keyed hashes. A phone has no account: it shows 32 random bytes of its own, of which the server
-- keeps the SHA-256 alone, and it got here by a one-time code from the PC's screen.
--
-- Every statement here gives the same result when it runs again, so that a run that stopped part of the way can be run again whole.

-- The limits the project's owner changes in the SQL editor (cloud/README.md): how many players have a copy, what one copy holds, and
-- what all of them take on the disk.
alter table private.limits add column if not exists phone_seats integer not null default 60;
alter table private.limits add column if not exists phone_player_bytes bigint not null default 4194304;
alter table private.limits add column if not exists phone_total_bytes bigint not null default 100000000;

do $$
begin
  if not exists (
    select 1 from pg_catalog.pg_constraint
    where conrelid = 'private.limits'::regclass and conname = 'limits_phone_fits'
  ) then
    alter table private.limits add constraint limits_phone_fits
      check (phone_seats >= 0 and phone_player_bytes >= 1 and phone_total_bytes >= 1);
  end if;
end $$;

-- One copy for a player, and the PC it belongs to: copy_id is made anew each time Phone is turned on, and every call of a PC names it.
-- number is the last push's, 0 before the first. renewed_at is when a PC last pushed or turned it on.
create table if not exists private.phone_copies (
  user_id uuid primary key references public.profiles (user_id) on delete cascade,
  copy_id uuid not null,
  number integer not null default 0,
  manifest bytea,
  sent_at timestamptz,
  renewed_at timestamptz not null default now(),
  constraint phone_copies_manifest_fits check (octet_length(manifest) <= 262144)
);

-- The sealed rows. They go with the copy, as everything below does.
create table if not exists private.phone_rows (
  user_id uuid not null references private.phone_copies (user_id) on delete cascade,
  name text not null,
  body bytea not null,
  primary key (user_id, name),
  constraint phone_rows_name_fits check (char_length(name) = 64),
  constraint phone_rows_body_fits check (octet_length(body) <= 262144)
);

-- Ciphertext does not compress, so Postgres is not asked to try. The rows are written over and over: their dead ones are cleared
-- early, as the room they take counts towards the total.
alter table private.phone_rows alter column body set storage external;
alter table private.phone_copies alter column manifest set storage external;
alter table private.phone_rows set (
  autovacuum_vacuum_scale_factor = 0.05, toast.autovacuum_vacuum_scale_factor = 0.05
);

-- The phones, each known by the SHA-256 of its own 32 random bytes.
create table if not exists private.phone_devices (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references private.phone_copies (user_id) on delete cascade,
  token_hash bytea not null unique,
  name text not null,
  since timestamptz not null default now(),
  last_seen timestamptz not null default now(),
  constraint phone_devices_name_fits check (char_length(name) between 1 and 60)
);

create index if not exists phone_devices_user_id on private.phone_devices (user_id);

-- The code on a PC's screen, one at most for a player, by its SHA-256.
create table if not exists private.phone_pairs (
  user_id uuid primary key references private.phone_copies (user_id) on delete cascade,
  code_hash bytea not null unique,
  until timestamptz not null
);

-- What each player has pushed this hour. It hangs on the profile and not on the copy, so that turning Phone off and on starts no new
-- hour.
create table if not exists private.phone_log (
  user_id uuid primary key references public.profiles (user_id) on delete cascade,
  hour timestamptz not null,
  pushes integer not null,
  bytes bigint not null
);

-- No client reads or writes any of these: the functions below are the only way in. Row level security is on with no policy, as a
-- second lock.
alter table private.phone_copies enable row level security;
alter table private.phone_rows enable row level security;
alter table private.phone_devices enable row level security;
alter table private.phone_pairs enable row level security;
alter table private.phone_log enable row level security;
revoke all on table private.phone_copies from public, anon, authenticated, service_role;
revoke all on table private.phone_rows from public, anon, authenticated, service_role;
revoke all on table private.phone_devices from public, anon, authenticated, service_role;
revoke all on table private.phone_pairs from public, anon, authenticated, service_role;
revoke all on table private.phone_log from public, anon, authenticated, service_role;

-- The limits as the functions below read them, one row always, as private.sync_limits does it.
create or replace function private.phone_limits()
returns table (seats integer, player_bytes bigint, total_bytes bigint)
language sql
stable
set search_path = ''
as $$
  select
    coalesce(l.phone_seats, 60),
    coalesce(l.phone_player_bytes, 4194304::bigint),
    coalesce(l.phone_total_bytes, 100000000::bigint)
  from (select 1) as one
  left join private.limits as l on true
$$;

-- The hash a secret is known by: the SHA-256 of the 32 bytes that 64 hex digits stand for. Anything else has none, and so is found
-- nowhere, as a wrong one is.
create or replace function private.phone_hash(p_secret text)
returns bytea
language sql
immutable
set search_path = ''
as $$
  select case when p_secret ~ '^[0-9a-f]{64}$' then pg_catalog.sha256(pg_catalog.decode(p_secret, 'hex')) end
$$;

-- Bytes as base64 on one line, which encode() breaks every 76 letters.
create or replace function private.phone_text(p_bytes bytea)
returns text
language sql
immutable
set search_path = ''
as $$
  select pg_catalog.translate(pg_catalog.encode(p_bytes, 'base64'), E'\n', '')
$$;

-- What a copy holds: its rows and its manifest, and 200 bytes a row for its name, its header and its entries in two indexes.
-- octet_length reads a row's length without the row.
create or replace function private.phone_held(p_user uuid)
returns bigint
language sql
stable
set search_path = ''
as $$
  select
    coalesce((select pg_catalog.sum(pg_catalog.octet_length(r.body) + 200) from private.phone_rows as r where r.user_id = p_user), 0)::bigint
    + coalesce((select pg_catalog.octet_length(c.manifest) from private.phone_copies as c where c.user_id = p_user), 0)
$$;

-- Deletes copies that no PC has renewed for 90 days, 20 at most, so that no call pays for many. One that another call holds is left
-- for the next.
create or replace function private.phone_purge()
returns void
language sql
set search_path = ''
as $$
  delete from private.phone_copies as c
  where c.user_id in (
    select o.user_id
    from private.phone_copies as o
    where o.renewed_at < pg_catalog.now() - interval '90 days'
    order by o.renewed_at
    limit 20
    for update skip locked
  )
$$;

-- The player's own copy, held until the call ends, for a call of the PC it belongs to. Any other PC is refused with 'phone_moved', and
-- so is one whose copy is gone, with the detail 'no_copy': it was purged above, or turned off from here.
create or replace function private.phone_own(p_me uuid, p_copy uuid)
returns private.phone_copies
language plpgsql
set search_path = ''
as $$
declare
  kept private.phone_copies;
begin
  if p_me is null then
    raise exception 'not_signed_in' using errcode = 'P0001';
  end if;
  select * into kept from private.phone_copies as c where c.user_id = p_me for update;
  if not found then
    raise exception 'phone_moved' using errcode = 'P0001', detail = 'no_copy';
  end if;
  if kept.copy_id is distinct from p_copy then
    raise exception 'phone_moved' using errcode = 'P0001';
  end if;
  return kept;
end
$$;

revoke all on function private.phone_limits() from public, anon, authenticated, service_role;
revoke all on function private.phone_hash(text) from public, anon, authenticated, service_role;
revoke all on function private.phone_text(bytea) from public, anon, authenticated, service_role;
revoke all on function private.phone_held(uuid) from public, anon, authenticated, service_role;
revoke all on function private.phone_purge() from public, anon, authenticated, service_role;
revoke all on function private.phone_own(uuid, uuid) from public, anon, authenticated, service_role;

-- ------------------------------------------------------------------------------------------------------------- the player's PC

-- Turns Phone on for the PC that names p_copy. Again with the same id changes nothing. Where another PC's copy stands it is refused with
-- 'phone_elsewhere', until the player has said to take over (p_take): then that copy goes, with its phones. A player with no copy needs
-- a place, 'phone_no_place' when all are taken; the last place can go to two who ask at once, as with sync's places (0005).
create or replace function public.phone_on(p_copy uuid, p_take boolean)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  me constant uuid := auth.uid();
  kept private.phone_copies;
begin
  if me is null then
    raise exception 'not_signed_in' using errcode = 'P0001';
  end if;
  if p_copy is null then
    raise exception 'bad_rows' using errcode = 'P0001';
  end if;
  -- Held, so that delete_my_account cannot take the profile between here and the foreign key's look at it.
  perform 1 from public.profiles as p where p.user_id = me for key share;
  if not found then
    raise exception 'not_signed_in' using errcode = 'P0001';
  end if;
  perform private.phone_purge();
  select * into kept from private.phone_copies as c where c.user_id = me for update;
  if found then
    if kept.copy_id = p_copy then
      update private.phone_copies as c set renewed_at = pg_catalog.now() where c.user_id = me;
      return pg_catalog.jsonb_build_object('ok', true);
    end if;
    if p_take is not true then
      raise exception 'phone_elsewhere' using errcode = 'P0001';
    end if;
    delete from private.phone_copies as c where c.user_id = me;
  elsif (select pg_catalog.count(*) from private.phone_copies) >= (select k.seats from private.phone_limits() as k) then
    raise exception 'phone_no_place' using errcode = 'P0001';
  end if;
  insert into private.phone_copies (user_id, copy_id) values (me, p_copy) on conflict (user_id) do nothing;
  if not found then  -- another PC of theirs turned it on in this same moment
    raise exception 'phone_elsewhere' using errcode = 'P0001';
  end if;
  return pg_catalog.jsonb_build_object('ok', true);
end
$$;

-- Puts a code on the PC's screen: p_code_hash is the SHA-256 of its 32 bytes, in hex. It is good for ten minutes and for one phone, and
-- takes the place of the one before it. With no hash it only ends the one before, as when the player closes the code.
create or replace function public.phone_begin(p_copy uuid, p_code_hash text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  me constant uuid := auth.uid();
  good_until constant timestamptz := pg_catalog.now() + interval '10 minutes';
begin
  perform private.phone_own(me, p_copy);
  if p_code_hash is null then
    delete from private.phone_pairs as p where p.user_id = me;
    return pg_catalog.jsonb_build_object('until', null);
  end if;
  if p_code_hash !~ '^[0-9a-f]{64}$' then
    raise exception 'bad_rows' using errcode = 'P0001';
  end if;
  if (select pg_catalog.count(*) from private.phone_devices as d where d.user_id = me) >= 3 then
    raise exception 'phone_many' using errcode = 'P0001';
  end if;
  insert into private.phone_pairs as p (user_id, code_hash, until)
  values (me, pg_catalog.decode(p_code_hash, 'hex'), good_until)
  on conflict (user_id) do update set code_hash = excluded.code_hash, until = excluded.until;
  return pg_catalog.jsonb_build_object('until', good_until);
end
$$;

-- What the player sees of their copy and their phones, from whichever PC asks.
create or replace function public.phone_overview(p_copy uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  me constant uuid := auth.uid();
  kept private.phone_copies;
begin
  if me is null then
    raise exception 'not_signed_in' using errcode = 'P0001';
  end if;
  select * into kept from private.phone_copies as c where c.user_id = me;
  if not found then
    return pg_catalog.jsonb_build_object(
      'copy', 'none', 'number', 0, 'sent_at', null, 'bytes', 0, 'waiting', false, 'phones', '[]'::jsonb
    );
  end if;
  return pg_catalog.jsonb_build_object(
    'copy', case when kept.copy_id = p_copy then 'mine' else 'other' end,
    'number', kept.number,
    'sent_at', kept.sent_at,
    'bytes', private.phone_held(me),
    'waiting', exists (select 1 from private.phone_pairs as p where p.user_id = me and p.until > pg_catalog.now()),
    'phones', coalesce((
      select pg_catalog.jsonb_agg(
        pg_catalog.jsonb_build_object('id', d.id, 'name', d.name, 'since', d.since, 'last_seen', d.last_seen) order by d.since, d.id
      )
      from private.phone_devices as d
      where d.user_id = me
    ), '[]'::jsonb)
  );
end
$$;

-- Disconnects one phone: it is told 'gone' when it next asks. One that is not there is as good as disconnected.
create or replace function public.phone_forget(p_copy uuid, p_phone uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  me constant uuid := auth.uid();
begin
  perform private.phone_own(me, p_copy);
  delete from private.phone_devices as d where d.user_id = me and d.id = p_phone;
  return pg_catalog.jsonb_build_object('ok', true);
end
$$;

-- Turns Phone off for the PC the copy belongs to: the copy, its phones and a waiting code go. Another PC's copy stays as it is, as this
-- PC has none then.
create or replace function public.phone_off(p_copy uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  me constant uuid := auth.uid();
begin
  if me is null then
    raise exception 'not_signed_in' using errcode = 'P0001';
  end if;
  delete from private.phone_copies as c where c.user_id = me and c.copy_id = p_copy;
  return pg_catalog.jsonb_build_object('ok', true);
end
$$;

-- One push: the rows that changed, the names of those that are gone, and the manifest that says what the copy is now, all or nothing, so
-- that a phone never reads half of it. p_rows is an array of {"name", "body"}, 500 at most, a body in base64 and 262,144 bytes at most.
--
-- A push's number must be above the kept one's, or it is refused with 'phone_old': a push that arrives late cannot lay an older copy over
-- a newer. A copy that is full is 'phone_full', and the project's total is the same with the detail 'project_full', as sync_push has it.
-- 'phone_busy' is another push of the same player running now, or more than 90 pushes or 24 MiB in this hour: a call counts as what it
-- brings and at least 16 KiB. The core sends once a minute at most.
create or replace function public.phone_push(p_copy uuid, p_number integer, p_manifest text, p_rows jsonb, p_gone jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  me constant uuid := auth.uid();
  this_hour constant timestamptz := pg_catalog.date_trunc('hour', pg_catalog.now(), 'UTC');
  kept private.phone_copies;
  limits record;
  names text[];
  bodies bytea[];
  gone text[];
  sealed bytea;
  brought bigint;
  held bigint;
  counted bigint;
  pushes_before integer;
  bytes_before bigint;
begin
  if me is null then
    raise exception 'not_signed_in' using errcode = 'P0001';
  end if;
  if p_number is null or p_number < 1 or p_manifest is null
     or p_rows is null or pg_catalog.jsonb_typeof(p_rows) <> 'array' or p_gone is null or pg_catalog.jsonb_typeof(p_gone) <> 'array' then
    raise exception 'bad_rows' using errcode = 'P0001';
  end if;
  if pg_catalog.jsonb_array_length(p_rows) > 500 or pg_catalog.jsonb_array_length(p_gone) > 500 then
    raise exception 'bad_rows' using errcode = 'P0001';
  end if;
  begin
    select
      coalesce(pg_catalog.array_agg(n.name order by n.name), '{}'),
      coalesce(pg_catalog.array_agg(pg_catalog.decode(n.body, 'base64') order by n.name), '{}')
    into names, bodies
    from pg_catalog.jsonb_to_recordset(p_rows) as n(name text, body text);
    select coalesce(pg_catalog.array_agg(g.name), '{}') into gone from pg_catalog.jsonb_array_elements_text(p_gone) as g(name);
    sealed := pg_catalog.decode(p_manifest, 'base64');
  exception when data_exception then  -- a body that is not base64, or an element that is no object
    raise exception 'bad_rows' using errcode = 'P0001';
  end;
  -- A sealed value is 12 bytes of nonce, 16 of tag and what they are of. No name stands twice. A null among the gone names would make
  -- every comparison with them below unknown, and the rows that stay would not be counted.
  if pg_catalog.octet_length(sealed) not between 29 and 262144
     or exists (
       select 1 from unnest(names, bodies) as n(name, body)
       where n.name is null or n.name !~ '^[0-9a-f]{64}$' or n.body is null or pg_catalog.octet_length(n.body) not between 29 and 262144
     )
     or exists (select 1 from pg_catalog.unnest(gone) as g(name) where g.name is null or g.name !~ '^[0-9a-f]{64}$')
     or (select pg_catalog.count(distinct n.name) from pg_catalog.unnest(names) as n(name)) <> pg_catalog.cardinality(names) then
    raise exception 'bad_rows' using errcode = 'P0001';
  end if;
  begin
    select * into kept from private.phone_copies as c where c.user_id = me for update nowait;
  exception when lock_not_available then
    raise exception 'phone_busy' using errcode = 'P0001';
  end;
  if kept.user_id is null then
    raise exception 'phone_moved' using errcode = 'P0001', detail = 'no_copy';
  end if;
  if kept.copy_id is distinct from p_copy then
    raise exception 'phone_moved' using errcode = 'P0001';
  end if;
  if p_number <= kept.number then
    raise exception 'phone_old' using errcode = 'P0001';
  end if;
  select k.player_bytes, k.total_bytes into strict limits from private.phone_limits() as k;
  brought := pg_catalog.octet_length(sealed)
    + coalesce((select pg_catalog.sum(pg_catalog.octet_length(n.body) + 200) from pg_catalog.unnest(bodies) as n(body)), 0);
  held := brought + coalesce((
    select pg_catalog.sum(pg_catalog.octet_length(r.body) + 200)
    from private.phone_rows as r
    where r.user_id = me and r.name <> all (names) and r.name <> all (gone)
  ), 0);
  if held > limits.player_bytes then
    raise exception 'phone_full' using errcode = 'P0001';
  end if;
  if pg_catalog.pg_total_relation_size('private.phone_rows'::pg_catalog.regclass) + brought > limits.total_bytes then
    raise exception 'phone_full' using errcode = 'P0001', detail = 'project_full';
  end if;
  counted := greatest(brought, 16384);
  select l.pushes, l.bytes into pushes_before, bytes_before from private.phone_log as l where l.user_id = me and l.hour = this_hour;
  if coalesce(pushes_before, 0) >= 90 or coalesce(bytes_before, 0) + counted > 25165824 then
    raise exception 'phone_busy' using errcode = 'P0001';
  end if;
  insert into private.phone_log as l (user_id, hour, pushes, bytes)
  values (me, this_hour, coalesce(pushes_before, 0) + 1, coalesce(bytes_before, 0) + counted)
  on conflict (user_id) do update set hour = excluded.hour, pushes = excluded.pushes, bytes = excluded.bytes;
  delete from private.phone_rows as r where r.user_id = me and r.name = any (gone) and r.name <> all (names);
  insert into private.phone_rows as r (user_id, name, body)
  select me, n.name, n.body from unnest(names, bodies) as n(name, body)
  on conflict (user_id, name) do update set body = excluded.body;
  update private.phone_copies as c
  set number = p_number, manifest = sealed, sent_at = pg_catalog.now(), renewed_at = pg_catalog.now()
  where c.user_id = me;
  perform private.phone_purge();
  return pg_catalog.jsonb_build_object('bytes', held);
end
$$;

-- ----------------------------------------------------------------------------------------------------------------- the phone
-- A phone asks with no session, so anyone on the internet can call these four. Each finds one row by the hash of 32 random bytes, which
-- cannot be guessed, and tells nothing about any other.

-- Trades the code on the PC's screen for a place among the player's phones: p_code is the code itself, p_token_hash the SHA-256 of the
-- phone's own 32 bytes, both in hex. A wrong, a used and a late code are all 'phone_code'. A phone whose answer was lost on the way may
-- ask again with the same token within the ten minutes, and is told yes.
create or replace function public.phone_claim(p_code text, p_token_hash text, p_name text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  asked constant bytea := private.phone_hash(p_code);
  token bytea;
  owner uuid;
  shown_name text;
begin
  if asked is null or p_token_hash is null or p_token_hash !~ '^[0-9a-f]{64}$' then
    raise exception 'phone_code' using errcode = 'P0001';
  end if;
  token := pg_catalog.decode(p_token_hash, 'hex');
  if exists (
    select 1 from private.phone_devices as d where d.token_hash = token and d.since > pg_catalog.now() - interval '10 minutes'
  ) then
    return pg_catalog.jsonb_build_object('ok', true);
  end if;
  select p.user_id into owner from private.phone_pairs as p where p.code_hash = asked;
  -- The copy first and the code after it, in the order every call of the PC's takes them, so that no two wait for each other.
  perform 1 from private.phone_copies as c where c.user_id = owner for update;
  delete from private.phone_pairs as p where p.code_hash = asked and p.until > pg_catalog.now();
  if not found then
    raise exception 'phone_code' using errcode = 'P0001';
  end if;
  shown_name := coalesce(nullif(pg_catalog.btrim(pg_catalog.left(
    pg_catalog.regexp_replace(coalesce(p_name, ''), '[[:cntrl:]]', '', 'g'), 60
  )), ''), 'Phone');
  insert into private.phone_devices (user_id, token_hash, name) values (owner, token, shown_name);
  return pg_catalog.jsonb_build_object('ok', true);
end
$$;

-- What the copy is now. 'gone' is a phone the server does not know, and the one answer that makes a phone delete its key and its copy;
-- 'none' is a phone whose PC has sent nothing yet. The time it was here is written once a minute at most.
create or replace function public.phone_manifest(p_token text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  asked constant bytea := private.phone_hash(p_token);
  phone private.phone_devices;
  kept private.phone_copies;
begin
  select * into phone from private.phone_devices as d where d.token_hash = asked;
  if not found then
    return pg_catalog.jsonb_build_object('state', 'gone');
  end if;
  update private.phone_devices as d set last_seen = pg_catalog.now()
  where d.id = phone.id and d.last_seen < pg_catalog.now() - interval '1 minute';
  select * into kept from private.phone_copies as c where c.user_id = phone.user_id;
  if not found then  -- the copy went between the two looks, and the phone with it
    return pg_catalog.jsonb_build_object('state', 'gone');
  end if;
  if kept.number = 0 then
    return pg_catalog.jsonb_build_object('state', 'none', 'now', pg_catalog.now());
  end if;
  return pg_catalog.jsonb_build_object(
    'state', 'ok', 'now', pg_catalog.now(), 'number', kept.number, 'manifest', private.phone_text(kept.manifest)
  );
end
$$;

-- The rows of the copy that p_number names, 50 at most. 'moved' is a copy that has a newer number by now: the phone begins again with its
-- manifest. It is stable, so that all it reads is of one moment, and a push that lands meanwhile is not seen in part.
create or replace function public.phone_parts(p_token text, p_number integer, p_names text[])
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  asked constant bytea := private.phone_hash(p_token);
  owner uuid;
begin
  if p_names is null or pg_catalog.cardinality(p_names) > 50 then
    raise exception 'bad_rows' using errcode = 'P0001';
  end if;
  select d.user_id into owner from private.phone_devices as d where d.token_hash = asked;
  if not found then
    return pg_catalog.jsonb_build_object('state', 'gone');
  end if;
  if not exists (select 1 from private.phone_copies as c where c.user_id = owner and c.number = p_number) then
    return pg_catalog.jsonb_build_object('state', 'moved');
  end if;
  return pg_catalog.jsonb_build_object('state', 'ok', 'rows', coalesce((
    select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('name', r.name, 'body', private.phone_text(r.body)) order by r.name)
    from private.phone_rows as r
    where r.user_id = owner and r.name = any (p_names)
  ), '[]'::jsonb));
end
$$;

-- The phone disconnects itself.
create or replace function public.phone_leave(p_token text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  asked constant bytea := private.phone_hash(p_token);
begin
  delete from private.phone_devices as d where d.token_hash = asked;
  return pg_catalog.jsonb_build_object('state', 'gone');
end
$$;

revoke all on function public.phone_on(uuid, boolean) from public, anon, authenticated, service_role;
revoke all on function public.phone_begin(uuid, text) from public, anon, authenticated, service_role;
revoke all on function public.phone_overview(uuid) from public, anon, authenticated, service_role;
revoke all on function public.phone_forget(uuid, uuid) from public, anon, authenticated, service_role;
revoke all on function public.phone_off(uuid) from public, anon, authenticated, service_role;
revoke all on function public.phone_push(uuid, integer, text, jsonb, jsonb) from public, anon, authenticated, service_role;
revoke all on function public.phone_claim(text, text, text) from public, anon, authenticated, service_role;
revoke all on function public.phone_manifest(text) from public, anon, authenticated, service_role;
revoke all on function public.phone_parts(text, integer, text[]) from public, anon, authenticated, service_role;
revoke all on function public.phone_leave(text) from public, anon, authenticated, service_role;

grant execute on function public.phone_on(uuid, boolean) to authenticated;
grant execute on function public.phone_begin(uuid, text) to authenticated;
grant execute on function public.phone_overview(uuid) to authenticated;
grant execute on function public.phone_forget(uuid, uuid) to authenticated;
grant execute on function public.phone_off(uuid) to authenticated;
grant execute on function public.phone_push(uuid, integer, text, jsonb, jsonb) to authenticated;
grant execute on function public.phone_claim(text, text, text) to anon;
grant execute on function public.phone_manifest(text) to anon;
grant execute on function public.phone_parts(text, integer, text[]) to anon;
grant execute on function public.phone_leave(text) to anon;
