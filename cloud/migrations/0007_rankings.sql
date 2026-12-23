-- Guild Board online, 0007: the rankings of Friends and Everyone (the online rankings' design of 2026-12-22; the plan of Results,
-- part 2, contract Q2). Applied once, after 0006, as postgres (cloud/README.md). Refusals are
-- `raise exception '<code>' using errcode = 'P0001'`, with one exception, which results_put explains; the core keeps the sentence
-- the player reads for each code.
--
-- A player who turns sharing on sends their best result of each team, with what HoYoLAB had for its characters. A client of its
-- own can send anything, so the server judges all of it, and a result of the map's Report page carries 16 digits that only the
-- map's server graph and this database can make (tools/report-check/). A player reads their own results, those of friends who
-- share with friends, and those shared with everyone whose digits were right. No answer holds a user_id or a UID.
--
-- Every statement here gives the same result when it runs again, so that a run that stopped part of the way can be run again whole.

-- ---------------------------------------------------------------------------------------------------- the check

-- The keys of the check, put in by the project's owner in the SQL editor (cloud/README.md), and in no file of the repository: what
-- make-key.mjs gives a map's graph, its 44 round keys and the state it begins with. A key is in force from from_at until
-- until_at; more than one may be, while an older published map still uses its own.
create table if not exists private.report_keys (
  id integer generated always as identity primary key,
  keys integer[] not null,
  start_x integer not null,
  start_y integer not null,
  from_at timestamptz not null default now(),
  until_at timestamptz,
  constraint report_keys_fit check (cardinality(keys) = 44 and array_position(keys, null) is null)
);

alter table private.report_keys enable row level security;
revoke all on table private.report_keys from public, anon, authenticated, service_role;

-- A result's numbers as the 28 words of tools/report-check/check.mjs, of a result results_put has already judged: every number
-- fits its bits. The map's graph knows a character by the game's id less 10000000. Every word is positive.
create or replace function private.report_words(p_result jsonb)
returns integer[]
language plpgsql
immutable
set search_path = ''
as $$
declare
  words integer[];
  card jsonb;
  cards integer := 0;
begin
  words := array[
    (1 << 27) | (p_result ->> 'minute')::integer,  -- 1 is the layout of the words
    (p_result ->> 'damage')::integer,
    (p_result ->> 'dps')::integer,
    ((p_result ->> 'seconds10')::integer << 16) | ((p_result ->> 'window')::integer << 9) | ((p_result ->> 'targets')::integer << 7)
      | ((p_result ->> 'whole')::boolean::integer << 6) | (p_result ->> 'mode')::integer
  ];
  for card in
    select c.value from pg_catalog.jsonb_array_elements(p_result -> 'characters') as c order by (c.value ->> 'id')::integer
  loop
    cards := cards + 1;
    words := words || array[
      (card ->> 'damage')::integer,
      (card ->> 'biggest_hit')::integer,
      (((card ->> 'id')::integer - 10000000) << 20) | (card ->> 'hits')::integer,
      ((card ->> 'crits')::integer << 18) | (card ->> 'max_hp')::integer,
      ((card ->> 'atk')::integer << 15) | (card ->> 'recharge10')::integer,
      ((card ->> 'crit_rate10')::integer << 16) | (card ->> 'crit_dmg10')::integer
    ];
  end loop;
  return words || pg_catalog.array_fill(0, array[6 * (4 - cards)]);
end
$$;

-- The 16 digits of the words with one key: check.mjs's checkOf, a CBC-MAC with SIMON 64/128. An integer's shift keeps its 32 bits
-- and a shift to the right keeps the sign, so a rotation masks what comes round; Postgres gives its bit operators one precedence,
-- so every step is in brackets.
create or replace function private.report_check(p_words integer[], p_keys integer[], p_start_x integer, p_start_y integer)
returns text
language plpgsql
immutable
set search_path = ''
as $$
declare
  x integer := p_start_x;
  y integer := p_start_y;
  t integer;
  size constant integer := pg_catalog.cardinality(p_words);
  block integer := 1;
  turns integer;
begin
  while block < size loop
    x := x # p_words[block];
    y := y # p_words[block + 1];
    turns := case when block + 2 <= size then 12 else 44 end;
    for i in 1..turns loop
      t := y
        # (((x << 1) | ((x >> 31) & 1)) & ((x << 8) | ((x >> 24) & 255)))
        # ((x << 2) | ((x >> 30) & 3))
        # p_keys[i];
      y := x;
      x := t;
    end loop;
    block := block + 2;
  end loop;
  return pg_catalog.lpad(((x & 2147483647) % 100000000)::text, 8, '0')
    || pg_catalog.lpad(((y & 2147483647) % 100000000)::text, 8, '0');
end
$$;

-- Whoever can run these can make the digits of any result: no player can.
revoke all on function private.report_words(jsonb) from public, anon, authenticated, service_role;
revoke all on function private.report_check(integer[], integer[], integer, integer) from public, anon, authenticated, service_role;

-- ---------------------------------------------------------------------------------------------------- the tables

-- The limits the project's owner changes in the SQL editor (cloud/README.md): the strongest team a result may name, the teams one
-- player holds, and what all the results together take on the disk. A player could otherwise send a result of a new team for as
-- long as they liked.
alter table private.limits add column if not exists results_top_dps integer not null default 30000000;
alter table private.limits add column if not exists results_player_teams integer not null default 200;
alter table private.limits add column if not exists results_total_bytes bigint not null default 100000000;

do $$
begin
  if not exists (
    select 1 from pg_catalog.pg_constraint
    where conrelid = 'private.limits'::regclass and conname = 'limits_results_fit'
  ) then
    alter table private.limits add constraint limits_results_fit
      check (results_top_dps >= 1 and results_player_teams >= 0 and results_total_bytes >= 0);
  end if;
end $$;

create or replace function private.results_limits()
returns table (top_dps integer, player_teams integer, total_bytes bigint)
language sql
stable
set search_path = ''
as $$
  select
    coalesce(l.results_top_dps, 30000000),
    coalesce(l.results_player_teams, 200),
    coalesce(l.results_total_bytes, 100000000::bigint)
  from (select 1) as one
  left join private.limits as l on true
$$;

-- A player's two switches, and what they have sent this hour and got wrong today. The row
-- stays when the switches go off, so that turning them off and on starts no count over.
create table if not exists private.result_sharing (
  user_id uuid primary key references public.profiles (user_id) on delete cascade,
  friends boolean not null default false,
  everyone boolean not null default false,
  put_hour timestamptz,
  puts integer not null default 0,
  wrong_day date,
  wrongs integer not null default 0
);

alter table private.result_sharing enable row level security;
revoke all on table private.result_sharing from public, anon, authenticated, service_role;

-- A player's best results of a team, as results_put judged them: the best with a right check and the best without one, so that a
-- stronger result with no check does not hide a checked one from everyone. team is the characters' ids in ascending order, joined by '-'; id
-- is the PC's own (private.result_id). checked: the map's digits were right. extra and matched are worked out from the builds.
create table if not exists private.results (
  user_id uuid not null references public.profiles (user_id) on delete cascade,
  team text not null,
  id text not null,
  day date,
  minute integer,
  check_digits text,
  checked boolean not null,
  seconds10 integer not null,
  damage bigint not null,
  dps integer not null,
  extra integer not null,
  matched boolean,
  characters jsonb not null,
  received_at timestamptz not null default now(),
  primary key (user_id, team, checked),
  constraint results_one_of_an_id unique (id)
);

-- Everyone's ranking of a team, already in its order; the teams' list reads all of it.
create index if not exists results_checked_by_team on private.results (team, dps desc, received_at, user_id) where checked;

alter table private.results enable row level security;
revoke all on table private.results from public, anon, authenticated, service_role;

-- The checks that were accepted, each with its account and what it was accepted for. A row stays after its result, and after its
-- account, so that a picture of a Report page is worth one player's result and no other's. Nothing then says whose it was: the same
-- person signed in again is refused as anyone else is. Neither does the row of a removed result.
create table if not exists private.used_checks (
  check_digits text primary key,
  user_id uuid references public.profiles (user_id) on delete set null,
  words_hash bytea not null,
  at timestamptz not null default now()
);

create index if not exists used_checks_user_id on private.used_checks (user_id);

alter table private.used_checks enable row level security;
revoke all on table private.used_checks from public, anon, authenticated, service_role;

-- The results the owner took down: the same one can't be sent again.
create table if not exists private.removed_results (
  id text primary key,
  at timestamptz not null default now()
);

alter table private.removed_results enable row level security;
revoke all on table private.removed_results from public, anon, authenticated, service_role;

-- The players the owner stopped, by the SHA-256 of their Discord id, with no link to the profile: deleting the online account and
-- signing in again does not lift a block.
create table if not exists private.result_blocks (
  identity bytea primary key,
  at timestamptz not null default now()
);

alter table private.result_blocks enable row level security;
revoke all on table private.result_blocks from public, anon, authenticated, service_role;

-- What a player is blocked by: the SHA-256 of their Discord id, and of their user id where they have none.
create or replace function private.result_identities(p_user uuid)
returns setof bytea
language sql
stable
set search_path = ''
as $$
  with discord as (
    select pg_catalog.sha256(pg_catalog.convert_to(i.provider_id, 'UTF8')) as identity
    from auth.identities as i
    where i.user_id = p_user and i.provider = 'custom:discord'
  )
  select d.identity from discord as d
  union all
  select pg_catalog.sha256(pg_catalog.convert_to(p_user::text, 'UTF8')) where not exists (select 1 from discord)
$$;

revoke all on function private.result_identities(uuid) from public, anon, authenticated, service_role;

-- ---------------------------------------------------------------------------------------------------- what a result must be

-- A whole number of jsonb from p_low to p_high, written as one: 2.0, 1e3 as a text and "2" are none. The case keeps the cast
-- from what it would fail on.
create or replace function private.is_whole(p_value jsonb, p_low bigint, p_high bigint)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select case
    when pg_catalog.jsonb_typeof(p_value) = 'number' and p_value::text ~ '^(0|[1-9][0-9]{0,11})$'
    then p_value::text::bigint between p_low and p_high
    else false
  end
$$;

-- An object of exactly these keys.
create or replace function private.has_keys(p_value jsonb, p_keys text[])
returns boolean
language sql
immutable
set search_path = ''
as $$
  select case
    when pg_catalog.jsonb_typeof(p_value) = 'object'
    then p_value ?& p_keys
      and (select pg_catalog.count(*) from pg_catalog.jsonb_object_keys(p_value)) = pg_catalog.cardinality(p_keys)
    else false
  end
$$;

-- A weapon's or a set's name, which other players are shown: short, and with no markup, control characters or marks that turn
-- the text round or hide in it.
create or replace function private.is_name(p_value jsonb)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select case
    when pg_catalog.jsonb_typeof(p_value) = 'string'
    then pg_catalog.char_length(p_value #>> '{}') <= 80
      and (p_value #>> '{}') !~ '[[:cntrl:]<>\u200B-\u200F\u2028-\u202E\u2060-\u2069\uFEFF]'
    else false
  end
$$;

-- A character's build, as the PC keeps it (the plan of Results, part 1, R2).
create or replace function private.is_build(p_build jsonb)
returns boolean
language plpgsql
immutable
set search_path = ''
as $$
declare
  weapon constant jsonb := p_build -> 'weapon';
  piece jsonb;
begin
  if not private.has_keys(p_build, array['constellation', 'level', 'rarity', 'weapon', 'sets', 'matched']) then
    return false;
  end if;
  if not (private.is_whole(p_build -> 'constellation', 0, 6) and private.is_whole(p_build -> 'level', 1, 100)
      and private.is_whole(p_build -> 'rarity', 1, 5) and private.has_keys(weapon, array['name', 'rarity', 'refinement'])) then
    return false;
  end if;
  if not (private.is_name(weapon -> 'name') and private.is_whole(weapon -> 'rarity', 1, 5)
      and private.is_whole(weapon -> 'refinement', 0, 5)) then
    return false;
  end if;
  if pg_catalog.jsonb_typeof(p_build -> 'matched') not in ('boolean', 'null') then
    return false;
  end if;
  if pg_catalog.jsonb_typeof(p_build -> 'sets') <> 'array' then
    return false;
  end if;
  if pg_catalog.jsonb_array_length(p_build -> 'sets') > 5 then
    return false;
  end if;
  for piece in select s.value from pg_catalog.jsonb_array_elements(p_build -> 'sets') as s loop
    if not private.has_keys(piece, array['name', 'pieces']) then
      return false;
    end if;
    if not (private.is_name(piece -> 'name') and private.is_whole(piece -> 'pieces', 1, 5)) then
      return false;
    end if;
  end loop;
  return true;
end
$$;

-- R2's id (mapresults.result_id): the first 32 hex digits of the SHA-256 of day|window|targets|damage|dps|id:damage,... with the
-- characters by id, a day that could not be read written as nothing. Made here again, so that an id can't be chosen.
create or replace function private.result_id(p_result jsonb)
returns text
language sql
stable
set search_path = ''
as $$
  select pg_catalog.left(pg_catalog.encode(pg_catalog.sha256(pg_catalog.convert_to(
    pg_catalog.concat_ws('|', coalesce(p_result ->> 'day', ''), p_result ->> 'window', p_result ->> 'targets',
      p_result ->> 'damage', p_result ->> 'dps',
      (select pg_catalog.string_agg((c.value ->> 'id') || ':' || (c.value ->> 'damage'), ',' order by (c.value ->> 'id')::bigint)
       from pg_catalog.jsonb_array_elements(p_result -> 'characters') as c)),
    'UTF8')), 'hex'), 32)
$$;

-- Whether a result is one, by the contract's Q1: its fields and no others, each in its range, and its numbers in step with each
-- other. The ranges of the numbers are what the check's words have room for. It judges and never fails.
create or replace function private.result_fits(p_result jsonb, p_top_dps integer, p_today date)
returns boolean
language plpgsql
stable
set search_path = ''
as $$
declare
  card jsonb;
  ids bigint[] := '{}';
  said_day date;
  damage bigint;
  dps bigint;
  seconds10 bigint;
  total bigint := 0;
begin
  if p_result is null or pg_catalog.pg_column_size(p_result) > 16384 then
    return false;
  end if;
  if not private.has_keys(p_result, array[
      'id', 'team', 'day', 'minute', 'check', 'mode', 'window', 'targets', 'whole', 'seconds10', 'damage', 'dps', 'characters']) then
    return false;
  end if;
  if pg_catalog.jsonb_typeof(p_result -> 'id') <> 'string' or pg_catalog.jsonb_typeof(p_result -> 'team') <> 'string' then
    return false;
  end if;
  if pg_catalog.jsonb_typeof(p_result -> 'day') <> 'null' then
    if pg_catalog.jsonb_typeof(p_result -> 'day') <> 'string' or (p_result ->> 'day') !~ '^20[0-9]{2}-[0-9]{2}-[0-9]{2}$' then
      return false;
    end if;
    begin
      said_day := (p_result ->> 'day')::date;
    exception when others then
      return false;  -- no such day, such as 30 February
    end;
    -- A PC's day can be a day ahead of the server's UTC.
    if said_day < date '2020-01-01' or said_day > p_today + 1 then
      return false;
    end if;
  end if;
  if pg_catalog.jsonb_typeof(p_result -> 'minute') <> 'null' and not private.is_whole(p_result -> 'minute', 0, 134217727) then
    return false;
  end if;
  if pg_catalog.jsonb_typeof(p_result -> 'check') <> 'null'
     and (pg_catalog.jsonb_typeof(p_result -> 'check') <> 'string' or (p_result ->> 'check') !~ '^[0-9]{16}$') then
    return false;
  end if;
  -- The check covers the minute and not the day, so the day beside one is the minute's UTC date, or a day either side of it.
  if pg_catalog.jsonb_typeof(p_result -> 'check') <> 'null' and pg_catalog.jsonb_typeof(p_result -> 'minute') <> 'null'
     and pg_catalog.abs(said_day - (pg_catalog.to_timestamp((p_result ->> 'minute')::bigint * 60) at time zone 'UTC')::date) > 1 then
    return false;
  end if;
  if not (private.is_whole(p_result -> 'mode', 1, 1) and private.is_whole(p_result -> 'window', 60, 60)
      and private.is_whole(p_result -> 'targets', 1, 1) and p_result -> 'whole' = 'true'::jsonb
      and private.is_whole(p_result -> 'seconds10', 595, 605) and private.is_whole(p_result -> 'damage', 1, 2147483647)
      and private.is_whole(p_result -> 'dps', 1, p_top_dps)) then
    return false;
  end if;
  if pg_catalog.jsonb_typeof(p_result -> 'characters') <> 'array' then
    return false;
  end if;
  if pg_catalog.jsonb_array_length(p_result -> 'characters') not between 1 and 4 then
    return false;
  end if;
  for card in select c.value from pg_catalog.jsonb_array_elements(p_result -> 'characters') with ordinality as c order by c.ordinality
  loop
    if not private.has_keys(card, array['id', 'damage', 'biggest_hit', 'crits', 'hits', 'crit_rate10', 'crit_dmg10', 'atk', 'max_hp',
        'recharge10', 'build']) then
      return false;
    end if;
    if not (private.is_whole(card -> 'id', 10000002, 10000999) and private.is_whole(card -> 'damage', 0, 2147483647)
        and private.is_whole(card -> 'biggest_hit', 0, 2147483647) and private.is_whole(card -> 'hits', 0, 1048575)
        and private.is_whole(card -> 'crits', 0, 8191) and private.is_whole(card -> 'crit_rate10', 0, 16383)
        and private.is_whole(card -> 'crit_dmg10', 0, 65535) and private.is_whole(card -> 'atk', 0, 65535)
        and private.is_whole(card -> 'max_hp', 0, 262143) and private.is_whole(card -> 'recharge10', 0, 32767)) then
      return false;
    end if;
    if (card ->> 'crits')::bigint > (card ->> 'hits')::bigint
       or (card ->> 'biggest_hit')::bigint > (card ->> 'damage')::bigint then
      return false;
    end if;
    -- In ascending order, so none twice.
    if (card ->> 'id')::bigint <= coalesce(ids[pg_catalog.cardinality(ids)], 0) then
      return false;
    end if;
    if not private.is_build(card -> 'build') then
      return false;
    end if;
    ids := ids || (card ->> 'id')::bigint;
    total := total + (card ->> 'damage')::bigint;
  end loop;
  if p_result ->> 'team' <> pg_catalog.array_to_string(ids, '-') then
    return false;
  end if;
  damage := (p_result ->> 'damage')::bigint;
  dps := (p_result ->> 'dps')::bigint;
  seconds10 := (p_result ->> 'seconds10')::bigint;
  -- The characters' damage within 4 + 2 in a million of the team's, and the dps within 1% of damage over time.
  if pg_catalog.abs(total - damage) > 4 + damage * 2.0 / 1000000
     or pg_catalog.abs(dps * seconds10 - damage * 10) * 100 > damage * 10 then
    return false;
  end if;
  return p_result ->> 'id' = private.result_id(p_result);
end
$$;

revoke all on function private.results_limits() from public, anon, authenticated, service_role;
revoke all on function private.is_whole(jsonb, bigint, bigint) from public, anon, authenticated, service_role;
revoke all on function private.has_keys(jsonb, text[]) from public, anon, authenticated, service_role;
revoke all on function private.is_name(jsonb) from public, anon, authenticated, service_role;
revoke all on function private.is_build(jsonb) from public, anon, authenticated, service_role;
revoke all on function private.result_id(jsonb) from public, anon, authenticated, service_role;
revoke all on function private.result_fits(jsonb, integer, date) from public, anon, authenticated, service_role;

-- ---------------------------------------------------------------------------------------------------- sending

-- The two switches; a null leaves one as it is, so that a PC that changes one does not turn the other back on. Both off after
-- the call deletes the player's results. The update holds the player's row, so that a results_put under way
-- either ends first, and its result is deleted here, or waits and then finds the switches off.
create or replace function public.results_sharing(p_friends boolean, p_everyone boolean)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  me constant uuid := auth.uid();
  shares boolean;
begin
  if me is null then
    raise exception 'not_signed_in' using errcode = 'P0001';
  end if;
  perform 1 from public.profiles as p where p.user_id = me for key share;
  if not found then
    raise exception 'not_signed_in' using errcode = 'P0001';
  end if;
  insert into private.result_sharing (user_id) values (me) on conflict (user_id) do nothing;
  update private.result_sharing as s
  set friends = coalesce(p_friends, s.friends), everyone = coalesce(p_everyone, s.everyone)
  where s.user_id = me
  returning s.friends or s.everyone into shares;
  if not shares then
    delete from private.results as r where r.user_id = me;
  end if;
end
$$;

-- The player's best result of a team (Q1). The answer is one of:
--   'kept'             it is held, checked if it came with a check;
--   'unchecked'        it came with a check and a minute and is held without it: the minute is out of the day, or no key is in force;
--   'lower'            the account has a better one of that team in the class this one was judged in (checked or not);
--   'lower_unchecked'  it came with a check, was judged unchecked, and the unchecked one held is better;
--   'wrong_check'      the digits are not of these numbers.
-- One result is one row: sent again in the other class, it moves there. Another account's unchecked copy of a result does not
-- keep the checked one out: it goes.
--
-- 'wrong_check' is this function's answer and not a raise, as 0002's 'no_such_tag' is: a raise takes the whole call back, the
-- count of wrong checks with it. Don't "fix" it into a raise. What stands against guessing is the 16 digits; the count of wrong
-- ones is a help, and no wall: a new account starts its own. Every other refusal is a raise, and none of them counts towards the
-- 60 of an hour.
--
-- The count is written before anything is looked at, so that a call that may not write (a read-only one, as an rpc asked for with
-- GET) stops there and tells nothing of a check. A request that asks for its own work to be taken back (Prefer: tx=rollback,
-- max-affected) is refused at once, whatever the server's settings make of those: the answer would be read and the count not kept.
--
-- A check is looked at when its minute is within a day before the server's clock and 5 minutes after it. One that was accepted
-- before stays accepted for the same account and the same numbers, so that a result taken down by its own switches, or by the
-- eye, can come back as it was.
create or replace function public.results_put(p_result jsonb)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  me constant uuid := auth.uid();
  this_hour constant timestamptz := pg_catalog.date_trunc('hour', pg_catalog.now(), 'UTC');
  today constant date := (pg_catalog.now() at time zone 'UTC')::date;
  this_minute constant bigint := pg_catalog.floor(extract(epoch from pg_catalog.now()) / 60);
  asked constant text := coalesce(
    nullif(pg_catalog.current_setting('request.headers', true), '')::jsonb ->> 'prefer', '');
  sharer private.result_sharing;
  limits record;
  puts_now integer;
  wrongs_now integer;
  new_team text;
  new_id text;
  new_dps integer;
  digits text;
  said_minute integer;
  used private.used_checks;
  used_before boolean := false;
  words integer[];
  hashed bytea;
  agrees boolean;
  is_checked boolean := false;
  claimed boolean;  -- it came with a check and a minute
  kept private.results;
  moved_at timestamptz;
  extra_copies integer;
  all_match boolean;
begin
  if me is null then
    raise exception 'not_signed_in' using errcode = 'P0001';
  end if;
  if asked ~* '(tx|max-affected)\s*=' then
    raise exception 'bad_result' using errcode = 'P0001';
  end if;
  -- Held to the end, so that one player's calls count one after another.
  select * into sharer from private.result_sharing as s where s.user_id = me for update;
  if not found then
    perform 1 from public.profiles as p where p.user_id = me;
    if not found then
      raise exception 'not_signed_in' using errcode = 'P0001';
    end if;
    raise exception 'not_sharing' using errcode = 'P0001';
  end if;
  if exists (select 1 from private.result_blocks as b where b.identity in (select private.result_identities(me))) then
    raise exception 'results_blocked' using errcode = 'P0001';
  end if;
  if not (sharer.friends or sharer.everyone) then
    raise exception 'not_sharing' using errcode = 'P0001';
  end if;
  puts_now := case when sharer.put_hour = this_hour then sharer.puts else 0 end;
  wrongs_now := case when sharer.wrong_day = today then sharer.wrongs else 0 end;
  if puts_now >= 60 or wrongs_now >= 5 then
    raise exception 'too_many' using errcode = 'P0001';
  end if;
  update private.result_sharing as s set put_hour = this_hour, puts = puts_now + 1 where s.user_id = me;

  select * into limits from private.results_limits();
  if not private.result_fits(p_result, limits.top_dps, today) then
    raise exception 'bad_result' using errcode = 'P0001';
  end if;
  new_team := p_result ->> 'team';
  new_id := p_result ->> 'id';
  new_dps := (p_result ->> 'dps')::integer;
  digits := p_result ->> 'check';
  said_minute := (p_result ->> 'minute')::integer;
  if exists (select 1 from private.removed_results as g where g.id = new_id) then
    raise exception 'results_blocked' using errcode = 'P0001';
  end if;
  claimed := digits is not null and said_minute is not null;
  if digits is not null then
    select * into used from private.used_checks as u where u.check_digits = digits;
    used_before := found;
    if used_before and used.user_id is distinct from me then
      raise exception 'result_taken' using errcode = 'P0001';
    end if;
  end if;

  if claimed then
    words := private.report_words(p_result);
    hashed := pg_catalog.sha256(pg_catalog.convert_to(words::text, 'UTF8'));
    if used_before and used.words_hash = hashed then
      is_checked := true;
    elsif said_minute between this_minute - 1440 and this_minute + 5 then
      -- null with no key in force.
      select pg_catalog.bool_or(private.report_check(words, k.keys, k.start_x, k.start_y) = digits) into agrees
      from private.report_keys as k
      where k.from_at <= pg_catalog.now() and (k.until_at is null or k.until_at > pg_catalog.now());
      if not agrees then
        update private.result_sharing as s set wrong_day = today, wrongs = wrongs_now + 1 where s.user_id = me;
        return 'wrong_check';
      end if;
      is_checked := coalesce(agrees, false);
    end if;
    if is_checked then
      -- Waits for another account's call with these digits, and then finds it first.
      insert into private.used_checks (check_digits, user_id, words_hash) values (digits, me, hashed)
      on conflict (check_digits) do nothing;
      if exists (select 1 from private.used_checks as u where u.check_digits = digits and u.user_id is distinct from me) then
        raise exception 'result_taken' using errcode = 'P0001';
      end if;
    end if;
  end if;

  if exists (
    select 1 from private.results as r where r.id = new_id and r.user_id <> me and (r.checked or not is_checked)
  ) then
    raise exception 'result_taken' using errcode = 'P0001';
  end if;
  select * into kept from private.results as r where r.user_id = me and r.team = new_team and r.checked = is_checked;
  if found then
    if kept.dps > new_dps then
      return case when claimed and not is_checked then 'lower_unchecked' else 'lower' end;
    end if;
  elsif (
      not exists (select 1 from private.results as r where r.user_id = me and r.team = new_team)
      and (select pg_catalog.count(distinct r.team) from private.results as r where r.user_id = me) >= limits.player_teams
    ) or pg_catalog.pg_total_relation_size('private.results'::pg_catalog.regclass) + pg_catalog.pg_column_size(p_result)
      > limits.total_bytes then
    raise exception 'too_many' using errcode = 'P0001';
  end if;
  delete from private.results as r where r.user_id = me and r.id = new_id and r.checked <> is_checked
  returning r.received_at into moved_at;
  if is_checked then
    delete from private.results as r where r.id = new_id and r.user_id <> me and not r.checked;
  end if;

  select
    coalesce(pg_catalog.sum(
      case when (b.build ->> 'rarity')::integer = 5 then
        -- The Traveler's constellations come free in the story.
        case when b.id = 10000005 then 0 else (b.build ->> 'constellation')::integer end
        + case when (b.build #>> '{weapon,rarity}')::integer = 5
            then greatest((b.build #>> '{weapon,refinement}')::integer - 1, 0) else 0 end
      else 0 end
    ), 0),
    case
      when pg_catalog.bool_or(b.build -> 'matched' = 'false'::jsonb) then false
      when pg_catalog.bool_and(b.build -> 'matched' = 'true'::jsonb) then true
    end
  into extra_copies, all_match
  from (
    select (c.value ->> 'id')::bigint as id, c.value -> 'build' as build
    from pg_catalog.jsonb_array_elements(p_result -> 'characters') as c
  ) as b;

  begin
    insert into private.results as r (
      user_id, team, id, day, minute, check_digits, checked, seconds10, damage, dps, extra, matched, characters, received_at)
    values (
      me, new_team, new_id, (p_result ->> 'day')::date, said_minute, digits, is_checked, (p_result ->> 'seconds10')::integer,
      (p_result ->> 'damage')::bigint, new_dps, extra_copies, all_match, p_result -> 'characters',
      coalesce(moved_at, pg_catalog.now()))
    on conflict (user_id, team, checked) do update
    set id = excluded.id, day = excluded.day, minute = excluded.minute, check_digits = excluded.check_digits,
      seconds10 = excluded.seconds10, damage = excluded.damage, dps = excluded.dps,
      extra = excluded.extra, matched = excluded.matched, characters = excluded.characters,
      -- The same result sent again keeps its place among equals.
      received_at = case when r.id = excluded.id then r.received_at else excluded.received_at end;
  exception when unique_violation then
    raise exception 'result_taken' using errcode = 'P0001';  -- another account's call, this very moment
  end;
  return case when claimed and not is_checked then 'unchecked' else 'kept' end;
end
$$;

-- The player's own results of a team, both of them. Nothing to drop is no refusal.
create or replace function public.results_drop(p_team text)
returns void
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
  perform 1 from public.profiles as p where p.user_id = me;
  if not found then
    raise exception 'not_signed_in' using errcode = 'P0001';
  end if;
  delete from private.results as r where r.user_id = me and r.team = p_team;
end
$$;

-- ---------------------------------------------------------------------------------------------------- reading

-- Who may read a ranking: a signed-in player with a profile who shares in it. The player's id.
create or replace function private.results_reader(p_scope text)
returns uuid
language plpgsql
stable
set search_path = ''
as $$
declare
  me constant uuid := auth.uid();
  sharer private.result_sharing;
begin
  if me is null then
    raise exception 'not_signed_in' using errcode = 'P0001';
  end if;
  perform 1 from public.profiles as p where p.user_id = me;
  if not found then
    raise exception 'not_signed_in' using errcode = 'P0001';
  end if;
  if p_scope is null or p_scope not in ('friends', 'everyone') then
    raise exception 'bad_result' using errcode = 'P0001';
  end if;
  select * into sharer from private.result_sharing as s where s.user_id = me;
  if (case when p_scope = 'friends' then sharer.friends else sharer.everyone end) is not true then
    raise exception 'not_sharing' using errcode = 'P0001';
  end if;
  return me;
end
$$;

-- The player and their friends who share with friends.
create or replace function private.results_circle(p_me uuid)
returns uuid[]
language sql
stable
set search_path = ''
as $$
  select p_me || array(
    select s.user_id from private.result_sharing as s
    where s.friends and s.user_id in (select private.friend_ids())
  )
$$;

-- A result's characters as another player sees them.
create or replace function private.result_characters(p_characters jsonb)
returns jsonb
language sql
immutable
set search_path = ''
as $$
  select coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
    'id', c.value -> 'id',
    'damage', c.value -> 'damage',
    'constellation', c.value #> '{build,constellation}',
    'weapon', c.value #> '{build,weapon}'
  ) order by c.ordinality), '[]'::jsonb)
  from pg_catalog.jsonb_array_elements(p_characters) with ordinality as c
$$;

revoke all on function private.results_reader(text) from public, anon, authenticated, service_role;
revoke all on function private.results_circle(uuid) from public, anon, authenticated, service_role;
revoke all on function private.result_characters(jsonb) from public, anon, authenticated, service_role;

-- The teams of a ranking, the one with the best result first: the first 200, and after them the player's own that are further on. 'friends' is the player's own results and those of
-- friends who share with friends; 'everyone' those shared with everyone whose check was right. p_max_extra null is any;
-- p_matched_only leaves those whose stats match alone. A player has one result of a team in a ranking: in 'friends' the higher of
-- their two, of what the filters leave. Among equal results the one that came first is ahead.
create or replace function public.results_teams(p_scope text, p_max_extra integer, p_matched_only boolean default false)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  me constant uuid := private.results_reader(p_scope);
  circle constant uuid[] := case when p_scope = 'friends' then private.results_circle(me) end;
begin
  return (
    with shown as (
      (
        select distinct on (r.team, r.user_id) r.team, r.user_id, r.dps, r.received_at
        from private.results as r
        where p_scope = 'friends' and r.user_id = any (circle) and (p_max_extra is null or r.extra <= p_max_extra)
          and (p_matched_only is not true or r.matched is true)
        order by r.team, r.user_id, r.dps desc, r.checked desc
      )
      union all
      select r.team, r.user_id, r.dps, r.received_at
      from private.results as r
      join private.result_sharing as s on s.user_id = r.user_id and s.everyone
      where p_scope = 'everyone' and r.checked and (p_max_extra is null or r.extra <= p_max_extra)
        and (p_matched_only is not true or r.matched is true)
    ),
    ranked as (
      select n.team, n.user_id, n.dps,
        pg_catalog.row_number() over (partition by n.team order by n.dps desc, n.received_at, n.user_id) as place
      from shown as n
    ),
    teams as (
      select k.team, pg_catalog.count(*) as players, pg_catalog.max(k.dps) as best,
        pg_catalog.max(k.place) filter (where k.user_id = me) as my_place,
        pg_catalog.max(k.dps) filter (where k.user_id = me) as my_dps,
        pg_catalog.max(k.user_id::text) filter (where k.place = 1) as holder
      from ranked as k
      group by k.team
    ),
    listed as (
      select g.*, pg_catalog.row_number() over (order by g.best desc, g.team) as n from teams as g
    )
    select pg_catalog.jsonb_build_object('teams', coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
      'team', t.team,
      'characters', pg_catalog.to_jsonb(pg_catalog.string_to_array(t.team, '-')::bigint[]),
      'players', t.players,
      'best', pg_catalog.jsonb_build_object('dps', t.best, 'name', p.name, 'mine', p.user_id = me),
      'my_place', t.my_place,
      'my_dps', t.my_dps
    ) order by t.best desc, t.team), '[]'::jsonb))
    from listed as t
    join public.profiles as p on p.user_id = t.holder::uuid
    where t.n <= 200 or t.my_place is not null
  );
end
$$;

-- One team's ranking: the first 100 rows and the player's own with one on each side of it, and a dot for every player, 1,000 at
-- most, the highest first. A row is a name and a tag, never a user_id or a UID, and nothing of a picture, whose address at HoYoLAB
-- can hold the account's number.
create or replace function public.results_team(p_scope text, p_team text, p_max_extra integer, p_matched_only boolean default false)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  me constant uuid := private.results_reader(p_scope);
  circle constant uuid[] := case when p_scope = 'friends' then private.results_circle(me) end;
begin
  return (
    with shown as (
      (
        select distinct on (r.user_id) r.user_id, r.id, r.dps, r.extra, r.received_at
        from private.results as r
        where p_scope = 'friends' and r.team = p_team and r.user_id = any (circle)
          and (p_max_extra is null or r.extra <= p_max_extra) and (p_matched_only is not true or r.matched is true)
        order by r.user_id, r.dps desc, r.checked desc
      )
      union all
      select r.user_id, r.id, r.dps, r.extra, r.received_at
      from private.results as r
      join private.result_sharing as s on s.user_id = r.user_id and s.everyone
      where p_scope = 'everyone' and r.team = p_team and r.checked and (p_max_extra is null or r.extra <= p_max_extra)
        and (p_matched_only is not true or r.matched is true)
    ),
    ranked as materialized (
      select n.user_id, n.id, n.dps, n.extra, pg_catalog.row_number() over (order by n.dps desc, n.received_at, n.user_id) as place
      from shown as n
    ),
    mine as (
      select (select k.place from ranked as k where k.user_id = me) as place
    )
    select pg_catalog.jsonb_build_object(
      'team', p_team,
      'players', (select pg_catalog.count(*) from ranked),
      'my_place', (select m.place from mine as m),
      'rows', coalesce((
        select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
          'place', k.place,
          'name', p.name,
          'tag', p.discriminator,
          'mine', k.user_id = me,
          'dps', k.dps,
          'day', r.day,
          'extra', k.extra,
          'matched', r.matched,
          'checked', r.checked,
          'characters', private.result_characters(r.characters)
        ) order by k.place)
        from ranked as k
        join private.results as r on r.id = k.id
        join public.profiles as p on p.user_id = k.user_id
        where k.place <= 100 or k.place between (select m.place from mine as m) - 1 and (select m.place from mine as m) + 1
      ), '[]'::jsonb),
      'dots', coalesce((
        select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_array(k.dps, k.extra) order by k.place)
        from ranked as k
        where k.place <= 1000
      ), '[]'::jsonb)
    )
  );
end
$$;

-- ---------------------------------------------------------------------------------------------------- the owner's

-- For the project's owner in the SQL editor (cloud/README.md), and for nobody else.
create or replace function private.results_player(p_name text, p_tag text)
returns uuid
language plpgsql
stable
set search_path = ''
as $$
declare
  them uuid;
begin
  select p.user_id into them
  from public.profiles as p
  where pg_catalog.lower(p.name) = pg_catalog.lower(p_name) and p.discriminator = p_tag;
  if them is null then
    raise exception 'no_such_tag' using errcode = 'P0001';
  end if;
  return them;
end
$$;

-- Takes all of a player's results down and refuses every one they send, until results_unblock.
create or replace function private.results_block(p_name text, p_tag text)
returns void
language plpgsql
set search_path = ''
as $$
declare
  them constant uuid := private.results_player(p_name, p_tag);
begin
  insert into private.result_blocks (identity) select private.result_identities(them) on conflict (identity) do nothing;
  -- Waits for a results_put of theirs under way, whose result then goes too.
  perform 1 from private.result_sharing as s where s.user_id = them for update;
  delete from private.results as r where r.user_id = them;
end
$$;

create or replace function private.results_unblock(p_name text, p_tag text)
returns void
language plpgsql
set search_path = ''
as $$
declare
  them constant uuid := private.results_player(p_name, p_tag);
begin
  delete from private.result_blocks as b where b.identity in (select private.result_identities(them));
end
$$;

-- Takes a team's results down, for good: they can't be sent again.
create or replace function private.results_remove(p_name text, p_tag text, p_team text)
returns void
language plpgsql
set search_path = ''
as $$
declare
  them constant uuid := private.results_player(p_name, p_tag);
begin
  with gone as (
    delete from private.results as r where r.user_id = them and r.team = p_team returning r.id, r.check_digits
  ),
  spent as (
    -- Its digits are nobody's from now, so that they can't be sent again under another day, which would be another id.
    update private.used_checks as u set user_id = null from gone as g where u.check_digits = g.check_digits
  )
  insert into private.removed_results (id) select g.id from gone as g on conflict (id) do nothing;
  if not found then
    raise exception 'no_such_result' using errcode = 'P0001';
  end if;
end
$$;

revoke all on function private.results_player(text, text) from public, anon, authenticated, service_role;
revoke all on function private.results_block(text, text) from public, anon, authenticated, service_role;
revoke all on function private.results_unblock(text, text) from public, anon, authenticated, service_role;
revoke all on function private.results_remove(text, text, text) from public, anon, authenticated, service_role;

revoke all on function public.results_sharing(boolean, boolean) from public, anon, authenticated, service_role;
revoke all on function public.results_put(jsonb) from public, anon, authenticated, service_role;
revoke all on function public.results_drop(text) from public, anon, authenticated, service_role;
revoke all on function public.results_teams(text, integer, boolean) from public, anon, authenticated, service_role;
revoke all on function public.results_team(text, text, integer, boolean) from public, anon, authenticated, service_role;
grant execute on function public.results_sharing(boolean, boolean) to authenticated;
grant execute on function public.results_put(jsonb) to authenticated;
grant execute on function public.results_drop(text) to authenticated;
grant execute on function public.results_teams(text, integer, boolean) to authenticated;
grant execute on function public.results_team(text, text, integer, boolean) to authenticated;
