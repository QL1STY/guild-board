-- The online rankings (the plan of Results, part 2, contract Q2): the check of the map's 16 digits, what a result must be, who
-- reads what, and what a client of its own can't do.
-- Run on the real project in a transaction that never commits; it passes only when it ends in the error ALL PASSED (README.md here).
-- One transaction has one now(), and so one hour and one day: what a later time would do is proved by moving the rows' own times
-- back. The made-up characters are 10000901 to 10000908, which no player has, and their made-up results are stronger than any real
-- one, so that the real project's own results are none of what is counted here.
begin;

-- -------------------------------------------------------------------------------- the check, held to the example
do $$
declare
  -- tools/report-check/example.json's page as a result of Q1, whose ids are the game's less 10000000, in Q1's ascending order,
  -- and its key, a made-up one.
  page constant jsonb := '{"minute": 29867442, "damage": 15000000, "dps": 250000, "seconds10": 600, "window": 60, "targets": 1,
    "whole": true, "mode": 1, "characters": [
    {"id": 10000025, "damage": 4000000, "biggest_hit": 90000, "hits": 120, "crits": 70, "max_hp": 14000, "atk": 1400, "recharge10": 1805, "crit_rate10": 652, "crit_dmg10": 1500},
    {"id": 10000030, "damage": 1500000, "biggest_hit": 60000, "hits": 50, "crits": 25, "max_hp": 50000, "atk": 1000, "recharge10": 1200, "crit_rate10": 500, "crit_dmg10": 1000},
    {"id": 10000046, "damage": 9000000, "biggest_hit": 700000, "hits": 80, "crits": 60, "max_hp": 32000, "atk": 1500, "recharge10": 1100, "crit_rate10": 713, "crit_dmg10": 2405},
    {"id": 10000060, "damage": 500000, "biggest_hit": 20000, "hits": 40, "crits": 30, "max_hp": 28000, "atk": 900, "recharge10": 1602, "crit_rate10": 800, "crit_dmg10": 1800}]}';
  keys constant integer[] := array[50462976,117835012,185207048,252579084,-1184245750,181228020,1032421983,21327504,1224811970,
    1003477916,-2024496464,-1952122829,-652722968,-1770236965,-42625503,-508113163,-1719137262,283471956,-789235363,-1407922260,
    564391583,-1044682400,-1053248160,-156388230,-1903844997,1457035125,1284161346,768394845,-72624409,1126649817,-1274447670,
    697089184,-515269264,1089003251,716174327,-798944811,421584929,844708100,678371716,2107992112,-976993825,-182797416,85327514,
    1167005382];
  words integer[] := private.report_words(page);
begin
  if words is distinct from array[164085170,15000000,250000,39352513,4000000,90000,26214520,18364080,45877005,42730972,1500000,
    60000,31457330,6603600,32769200,32769000,9000000,700000,48234576,15760640,49153100,46729573,500000,20000,62914600,7892320,
    29492802,52430600] then
    raise exception 'the words: %', words;
  end if;
  if private.report_check(words, keys, -375758056, 147843891) is distinct from '4825260363229385' then
    raise exception 'the check: %', private.report_check(words, keys, -375758056, 147843891);
  end if;
  -- A team of one: the empty places are zeros.
  words := private.report_words(jsonb_set(page, '{characters}', jsonb_build_array(page -> 'characters' -> 0)));
  if cardinality(words) <> 28 or words[11:28] <> array_fill(0, array[18]) then
    raise exception 'a team of one: %', words;
  end if;
end $$;

-- The PC's id of a result (mapresults.result_id), which the server makes again.
do $$
declare
  page constant jsonb := '{"window": 60, "targets": 1, "damage": 15000000, "dps": 250000, "characters": [
    {"id": 10000046, "damage": 9000000}, {"id": 10000025, "damage": 4000000},
    {"id": 10000030, "damage": 1500000}, {"id": 10000060, "damage": 500000}]}';
begin
  if private.result_id(page || '{"day": "2026-12-20"}') <> '2652cdad0873f64dcebf892f67907aef'
     or private.result_id(page || '{"day": null}') <> '7ad23ca4a21d0d373153334f30ca3ddc' then
    raise exception 'the id is not the PC''s';
  end if;
end $$;

-- -------------------------------------------------------------------------------- made-up players, and what the file asks with
insert into auth.users (id, instance_id, aud, role, email)
select ('00000000-0000-0000-0000-00000000000' || l)::uuid, '00000000-0000-0000-0000-000000000000', 'authenticated',
  'authenticated', l || '@example.invalid'
from unnest(array['a', 'b', 'c', 'd']) as l;

-- d is signed in and has no profile. b is a's friend, c is a stranger to both.
insert into public.profiles (user_id, name, discriminator, uid, picture_url) values
  ('00000000-0000-0000-0000-00000000000a', 'Zzranka', '4101', 711111111, 'https://act-webstatic.hoyoverse.com/a.png'),
  ('00000000-0000-0000-0000-00000000000b', 'Zzrankb', '4102', 722222222, null),
  ('00000000-0000-0000-0000-00000000000c', 'Zzrankc', '4103', 733333333, null);
insert into public.friendships (user_a, user_b, status, requested_by) values
  ('00000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-00000000000b', 'accepted', '00000000-0000-0000-0000-00000000000a');

-- The example's key, alone in the table for this file: the file is rolled back, so a project's own key stays.
delete from private.report_keys;
insert into private.report_keys (keys, start_x, start_y) values (
  array[50462976,117835012,185207048,252579084,-1184245750,181228020,1032421983,21327504,1224811970,1003477916,-2024496464,
    -1952122829,-652722968,-1770236965,-42625503,-508113163,-1719137262,283471956,-789235363,-1407922260,564391583,-1044682400,
    -1053248160,-156388230,-1903844997,1457035125,1284161346,768394845,-72624409,1126649817,-1274447670,697089184,-515269264,
    1089003251,716174327,-798944811,421584929,844708100,678371716,2107992112,-976993825,-182797416,85327514,1167005382],
  -375758056, 147843891);

-- What the project holds already is not what this file is about.
update private.limits set results_total_bytes = 1000000000000;

create function public.test_as(p_letter text) returns void language plpgsql as $$
begin
  perform set_config(
    'request.jwt.claims', '{"sub":"00000000-0000-0000-0000-00000000000' || p_letter || '","role":"authenticated"}', true
  );
end $$;

create function public.test_refuses(p_call text, p_code text) returns void language plpgsql as $$
begin
  execute p_call;
  raise exception 'not refused with %: %', p_code, p_call;
exception when raise_exception then
  if sqlerrm <> p_code then
    raise;
  end if;
end $$;

create function public.test_forbids(p_call text) returns void language plpgsql as $$
begin
  execute p_call;
  raise exception 'this went through: %', p_call;
exception when insufficient_privilege then null;
end $$;

create function public.test_is(p_what text, p_got jsonb, p_want jsonb) returns void language plpgsql as $$
begin
  if p_got is distinct from p_want then
    raise exception '%: % and not %', p_what, p_got, p_want;
  end if;
end $$;
create function public.test_is(p_what text, p_got text, p_want text) returns void language plpgsql as $$
begin
  if p_got is distinct from p_want then
    raise exception '%: % and not %', p_what, p_got, p_want;
  end if;
end $$;

-- The Discord sign-in's name in auth.identities, which blocks and used checks go by. This is the one place the file writes it; the
-- real project's own names are read before 0007 is applied (cloud/README.md).
create function public.test_provider() returns text language sql as $$ select 'custom:discord' $$;
do $$ begin
  if position(quote_literal(public.test_provider()) in (select p.prosrc from pg_catalog.pg_proc as p
      where p.pronamespace = 'private'::regnamespace and p.proname = 'result_identities')) = 0 then
    raise exception 'the server does not look for the provider %', public.test_provider();
  end if;
  if exists (select 1 from auth.identities where provider like '%discord%' and provider <> public.test_provider()) then
    raise exception 'the project signs players in with Discord under another name than %', public.test_provider();
  end if;
end $$;

-- R2's id, written here a second time so that the file can make results as the player.
create function public.test_id(p jsonb) returns text language sql as $$
  select left(encode(sha256(convert_to(concat_ws('|', coalesce(p ->> 'day', ''), p ->> 'window', p ->> 'targets', p ->> 'damage',
    p ->> 'dps', (select string_agg((c ->> 'id') || ':' || (c ->> 'damage'), ',' order by (c ->> 'id')::numeric)
      from jsonb_array_elements(p -> 'characters') as c)), 'UTF8')), 'hex'), 32)
$$;

-- A build: a 5 star with p_constellation and a 5 star weapon of p_refinement, so its extra copies are both, the refinements above 1.
create function public.test_build(p_constellation integer default 0, p_refinement integer default 1, p_matched boolean default true)
returns jsonb language sql as $$
  select jsonb_build_object('constellation', p_constellation, 'level', 90, 'rarity', 5,
    'weapon', jsonb_build_object('name', 'Test Blade', 'rarity', 5, 'refinement', p_refinement),
    'sets', jsonb_build_array(jsonb_build_object('name', 'Test Set', 'pieces', 4)), 'matched', p_matched)
$$;

-- A result as Q1 has it, with no check: the team's characters (10000900 + each number), its DPS over 60 s, the damage shared
-- evenly. p_build is every character's.
create function public.test_result(p_team integer[], p_dps integer, p_build jsonb default null) returns jsonb
language plpgsql as $$
declare
  total bigint := p_dps::bigint * 60;
  n integer := cardinality(p_team);
  cards jsonb := '[]';
  made jsonb;
  i integer := 0;
  one integer;
begin
  for one in select t from unnest(p_team) as t order by t loop
    i := i + 1;
    cards := cards || jsonb_build_object('id', 10000900 + one,
      'damage', total / n + case when i = 1 then total % n else 0 end, 'biggest_hit', 1000, 'crits', 30, 'hits', 60,
      'crit_rate10', 700, 'crit_dmg10', 2000, 'atk', 2000, 'max_hp', 30000, 'recharge10', 1200,
      'build', coalesce(p_build, public.test_build()));
  end loop;
  made := jsonb_build_object('team', (select string_agg((10000900 + t)::text, '-' order by t) from unnest(p_team) as t),
    'day', ((now() at time zone 'UTC')::date)::text, 'minute', null, 'check', null, 'mode', 1, 'window', 60, 'targets', 1,
    'whole', true, 'seconds10', 600, 'damage', total, 'dps', p_dps, 'characters', cards);
  return made || jsonb_build_object('id', public.test_id(made));
end $$;

create function public.test_minute(p_ago integer default 0) returns integer language sql as $$
  select floor(extract(epoch from now()) / 60)::integer - p_ago
$$;

-- The result with the map's check of it, as the map's graph would make it. As the file's owner, since no player may run the check.
create function public.test_signed(p jsonb, p_ago integer default 0) returns jsonb language plpgsql security definer as $$
declare
  made jsonb := p || jsonb_build_object('minute', public.test_minute(p_ago));
begin
  if made ->> 'day' is not null then
    made := made || jsonb_build_object('day', ((to_timestamp(public.test_minute(p_ago) * 60.0) at time zone 'UTC')::date)::text);
    made := made || jsonb_build_object('id', public.test_id(made));
  end if;
  return made || jsonb_build_object('check', (
    select private.report_check(private.report_words(made), k.keys, k.start_x, k.start_y) from private.report_keys as k
    order by k.id desc limit 1
  ));
end $$;

-- A field of the result changed and its id made again, as a client of its own would.
create function public.test_with(p jsonb, p_path text[], p_value jsonb) returns jsonb language sql as $$
  select made || jsonb_build_object('id', public.test_id(made)) from (select jsonb_set(p, p_path, p_value) as made) as m
$$;

-- What the server holds, for the file to look at and to move about, as its owner.
create function public.test_held(p_letter text, p_team text) returns jsonb language sql security definer as $$
  select to_jsonb(r) from private.results as r
  where r.user_id = ('00000000-0000-0000-0000-00000000000' || p_letter)::uuid and r.team = p_team
  order by r.checked desc limit 1
$$;
-- A team's rows, each as [checked, dps], the checked one first.
create function public.test_rows(p_letter text, p_team text) returns jsonb language sql security definer as $$
  select coalesce(jsonb_agg(jsonb_build_array(r.checked, r.dps) order by r.checked desc), '[]') from private.results as r
  where r.user_id = ('00000000-0000-0000-0000-00000000000' || p_letter)::uuid and r.team = p_team
$$;
create function public.test_counts(p_letter text) returns jsonb language sql security definer as $$
  select jsonb_build_array(s.puts, s.wrongs) from private.result_sharing as s
  where s.user_id = ('00000000-0000-0000-0000-00000000000' || p_letter)::uuid
$$;
-- The made-up players' results, counts and used checks, all gone.
create function public.test_clear() returns void language sql security definer as $$
  delete from private.results where user_id::text like '00000000-0000-0000-0000-00000000000_';
  delete from private.used_checks where user_id::text like '00000000-0000-0000-0000-00000000000_' or (user_id is null and at = now());
  delete from private.removed_results where at = now();
  update private.result_sharing set puts = 0, wrongs = 0 where user_id::text like '00000000-0000-0000-0000-00000000000_';
$$;

grant execute on function
  public.test_as(text), public.test_refuses(text, text), public.test_forbids(text), public.test_is(text, jsonb, jsonb),
  public.test_is(text, text, text), public.test_id(jsonb), public.test_build(integer, integer, boolean),
  public.test_result(integer[], integer, jsonb), public.test_minute(integer), public.test_signed(jsonb, integer),
  public.test_with(jsonb, text[], jsonb), public.test_held(text, text), public.test_rows(text, text), public.test_counts(text), public.test_clear()
  to anon, authenticated;

-- -------------------------------------------------------------------------------- nothing is reached but through the functions
set local role authenticated;
do $$
declare
  held text;
begin
  perform public.test_as('a');
  foreach held in array array['results', 'result_sharing', 'report_keys', 'used_checks', 'removed_results', 'result_blocks', 'limits'] loop
    perform public.test_forbids(format('select * from private.%I', held));
    perform public.test_forbids(format('delete from private.%I', held));
  end loop;
  perform public.test_forbids('select private.report_check(array[1,2], array[1], 1, 1)');
  perform public.test_forbids('select private.report_words(''{}'')');
  perform public.test_forbids('select private.result_id(''{}'')');
  perform public.test_forbids('select private.result_identities(gen_random_uuid())');
  perform public.test_forbids('select private.results_block(''Zzrankb'', ''4102'')');
  perform public.test_forbids('select private.results_unblock(''Zzrankb'', ''4102'')');
  perform public.test_forbids('select private.results_remove(''Zzrankb'', ''4102'', ''1'')');
end $$;
reset role;
set local role anon;
do $$ begin
  perform set_config('request.jwt.claims', '{"role":"anon"}', true);
  perform public.test_forbids('select public.results_put(''{}'')');
  perform public.test_forbids('select public.results_sharing(true, true)');
  perform public.test_forbids('select public.results_drop(''1'')');
  perform public.test_forbids('select public.results_teams(''everyone'', null, false)');
  perform public.test_forbids('select public.results_team(''everyone'', ''1'', null, false)');
  perform public.test_forbids('select * from private.results');
end $$;
reset role;
do $$ begin
  -- No results_ function of the public schema is missing from the list above, and every table has row level security and no policy.
  if (select count(*) from pg_catalog.pg_proc where pronamespace = 'public'::regnamespace and proname like 'results\_%') <> 5 then
    raise exception 'the public schema has a results function this file does not know';
  end if;
  if (select count(*) from pg_catalog.pg_class where relnamespace = 'private'::regnamespace and relrowsecurity
      and relname in ('results', 'result_sharing', 'report_keys', 'used_checks', 'removed_results', 'result_blocks')) <> 6
     or exists (select 1 from pg_catalog.pg_policies where schemaname = 'private'
      and tablename in ('results', 'result_sharing', 'report_keys', 'used_checks', 'removed_results', 'result_blocks')) then
    raise exception 'a table of the results is not closed';
  end if;
end $$;

-- -------------------------------------------------------------------------------- the switches, and nobody without them
set local role authenticated;
do $$ begin
  perform public.test_as('d');
  perform public.test_refuses('select public.results_sharing(true, true)', 'not_signed_in');
  perform public.test_refuses('select public.results_put(public.test_result(array[1], 100))', 'not_signed_in');
  perform public.test_refuses('select public.results_drop(''1'')', 'not_signed_in');
  perform public.test_refuses('select public.results_teams(''everyone'', null)', 'not_signed_in');
  perform public.test_refuses('select public.results_team(''everyone'', ''1'', null)', 'not_signed_in');

  perform public.test_as('a');
  perform public.test_refuses('select public.results_put(public.test_result(array[1], 100))', 'not_sharing');
  perform public.test_refuses('select public.results_teams(''friends'', null)', 'not_sharing');
  perform public.test_refuses('select public.results_team(''everyone'', ''1'', null)', 'not_sharing');
  -- A first call: a null for a switch never set is off.
  perform public.results_sharing(null, true);
  perform public.results_teams('everyone', null);
  perform public.test_refuses('select public.results_teams(''friends'', null)', 'not_sharing');
  -- A null leaves its switch as it is.
  perform public.results_sharing(true, null);
  perform public.results_teams('friends', null);
  perform public.results_teams('everyone', null);
  perform public.test_is('put', public.results_put(public.test_result(array[1], 100)), 'kept');
  perform public.results_sharing(null, false);
  perform public.results_teams('friends', null);
  perform public.test_refuses('select public.results_teams(''everyone'', null)', 'not_sharing');
  perform public.results_sharing(null, null);
  perform public.test_is('nothing changed', public.test_rows('a', '10000901'), '[[false, 100]]'::jsonb);
  -- Both off after the call, one of them by this one: the results go.
  perform public.results_sharing(false, null);
  perform public.test_is('both off', public.test_rows('a', '10000901'), '[]'::jsonb);
  perform public.test_clear();
  perform public.results_sharing(false, false);
  perform public.test_refuses('select public.results_put(public.test_result(array[1], 100))', 'not_sharing');
  perform public.results_sharing(null, null);
  perform public.test_refuses('select public.results_put(public.test_result(array[1], 100))', 'not_sharing');
  perform public.results_sharing(true, false);
  perform public.results_teams('friends', null);
  perform public.test_refuses('select public.results_teams(''everyone'', null)', 'not_sharing');
  perform public.test_refuses('select public.results_teams(''all'', null)', 'bad_result');
  perform public.test_refuses('select public.results_team(null, ''1'', null)', 'bad_result');
end $$;

-- -------------------------------------------------------------------------------- what a result must be
do $$
declare
  good constant jsonb := public.test_result(array[1, 2], 20000000);
  bad record;
begin
  perform public.test_as('a');
  for bad in select * from (values
    ('not an object', '[]'::jsonb),
    ('null', 'null'::jsonb),
    ('a key more', good || '{"uid": 1}'),
    ('a key less', good - 'day'),
    ('too large to read', good || jsonb_build_object('id', (select string_agg(md5(g::text), '') from generate_series(1, 1000) as g))),
    ('an id that is not this result''s', good || jsonb_build_object('id', repeat('a', 32))),
    ('a team not of its characters', public.test_with(good, '{team}', '"10000901-10000903"')),
    ('the mode', public.test_with(good, '{mode}', '2')),
    ('the window', public.test_with(good, '{window}', '30')),
    ('the targets', public.test_with(good, '{targets}', '3')),
    ('not whole', public.test_with(good, '{whole}', 'false')),
    ('seconds too few', public.test_with(good, '{seconds10}', '594')),
    ('seconds too many', public.test_with(good, '{seconds10}', '606')),
    ('a fraction', public.test_with(good, '{dps}', '20000000.5')),
    ('a number as text', public.test_with(good, '{dps}', '"20000000"')),
    ('an enormous number', public.test_with(good, '{damage}', '1e400')),
    ('a negative number', public.test_with(good, '{characters,0,atk}', '-1')),
    ('over the top', public.test_result(array[1, 2], 30000001)),
    ('dps off by more than 1%', public.test_with(good, '{dps}', '20300000')),
    ('damage not the sum', public.test_with(good, '{damage}', to_jsonb((good ->> 'damage')::bigint + 3000))),
    ('a day that is none', public.test_with(good, '{day}', '"2026-02-30"')),
    ('a day far ahead', public.test_with(good, '{day}', '"2099-01-01"')),
    ('a day in other words', public.test_with(good, '{day}', '"today"')),
    ('a minute too large', public.test_with(good, '{minute}', '134217728')),
    ('a short check', public.test_with(good, '{check}', '"123456789012345"')),
    ('a check with letters', public.test_with(good, '{check}', '"abcdefghijklmnop"')),
    ('no characters', public.test_with(good, '{characters}', '[]')),
    ('characters that are no list', public.test_with(good, '{team}', '"x"') || '{"characters": {}}'),
    ('five characters', public.test_result(array[1, 2, 3, 4, 5], 100000)),
    ('one twice', public.test_result(array[1, 1], 100000)),
    ('not in order', public.test_with(good, '{characters}', jsonb_build_array(good #> '{characters,1}', good #> '{characters,0}'))),
    ('an unknown character', public.test_result(array[1000], 100000)),
    ('more crits than hits', public.test_with(good, '{characters,0,crits}', '61')),
    ('a hit larger than the damage', public.test_with(good, '{characters,0,biggest_hit}', '2147483647')),
    ('HP past the check''s room', public.test_with(good, '{characters,0,max_hp}', '262144')),
    ('no build', public.test_with(good, '{characters,0,build}', 'null')),
    ('a build''s key more', public.test_with(good, '{characters,0,build,uid}', '1')),
    ('a seventh constellation', public.test_with(good, '{characters,0,build,constellation}', '7')),
    ('a sixth refinement', public.test_with(good, '{characters,0,build,weapon,refinement}', '6')),
    ('a long weapon name', public.test_with(good, '{characters,0,build,weapon,name}', to_jsonb(repeat('x', 81)))),
    ('markup in a weapon name', public.test_with(good, '{characters,0,build,weapon,name}', '"<img src=x>"')),
    ('a control character in a set name', public.test_with(good, '{characters,0,build,sets,0,name}', to_jsonb(E'a\nb'::text))),
    ('a reversed text in a name', public.test_with(good, '{characters,0,build,weapon,name}', to_jsonb(U&'a\202Eb'::text))),
    ('six sets', public.test_with(good, '{characters,0,build,sets}',
      (select jsonb_agg(jsonb_build_object('name', 's', 'pieces', 1)) from generate_series(1, 6)))),
    ('a set that is a number', public.test_with(good, '{characters,0,build,sets}', '[1]')),
    ('matched as text', public.test_with(good, '{characters,0,build,matched}', '"yes"'))
  ) as t(what, result) loop
    begin
      perform public.results_put(bad.result);
      raise exception 'taken';
    exception when others then
      if sqlerrm <> 'bad_result' then
        raise exception '%: %', bad.what, sqlerrm;
      end if;
    end;
  end loop;
  perform public.test_refuses('select public.results_put(null)', 'bad_result');
  -- With a check the day is the minute's UTC date, or a day either side of it.
  perform public.test_refuses(format('select public.results_put(%L)', public.test_with(public.test_signed(good, 4320), '{day}',
    to_jsonb(((now() at time zone 'UTC')::date)::text))), 'bad_result');
  perform public.test_refuses(format('select public.results_put(%L)', public.test_with(public.test_signed(good), '{day}',
    to_jsonb(((now() at time zone 'UTC')::date - 2)::text))), 'bad_result');
  perform public.test_is('a day before the minute', public.results_put(public.test_with(public.test_signed(good), '{day}',
    to_jsonb(((now() at time zone 'UTC')::date - 1)::text))), 'kept');
  perform public.test_is('no day', public.results_put(public.test_with(public.test_signed(public.test_result(array[2], 1000)), '{day}',
    'null')), 'kept');
  -- With no check the day says nothing about a minute.
  perform public.test_is('no check', public.results_put(public.test_with(public.test_result(array[4], 1000), '{minute}',
    to_jsonb(public.test_minute(4320)))), 'kept');
  perform public.test_clear();
  -- A raise takes its count back: nothing above was counted.
  perform public.test_is('counted', public.test_counts('a'), '[0, 0]');
  -- Within the allowances: the damages' sum 4 + 2 in a million apart, the dps within 1%, the ends of the seconds.
  perform public.test_is('the sum''s allowance', public.results_put(
    public.test_with(good, '{damage}', to_jsonb((good ->> 'damage')::bigint + 2404))), 'kept');
  perform public.test_is('595 seconds', public.results_put(
    public.test_with(public.test_result(array[1, 2], 20100000), '{seconds10}', '595')), 'kept');
  perform public.test_is('no day', public.results_put(public.test_with(public.test_result(array[3], 1000), '{day}', 'null')), 'kept');
  perform public.test_is('counted', public.test_counts('a'), '[3, 0]');
  perform public.test_clear();
end $$;

-- -------------------------------------------------------------------------------- kept, lower, the check
-- The extra copies (R2): the constellations of the 5 star characters but the Traveler's, and the refinements above 1 of their 5 star
-- weapons. A 4 star character adds nothing.
do $$
declare
  two constant jsonb := public.test_result(array[1, 2, 3], 1000000, public.test_build(6, 5));
  travels constant jsonb := public.test_with(public.test_with(
    jsonb_set(two, '{characters,0,id}', '10000005'), '{characters,2,build,rarity}', '4'), '{team}',
    '"10000005-10000902-10000903"');
begin
  perform public.test_as('a');
  perform public.results_put(travels);
  -- The Traveler's weapon counts (4), the second's both (6 + 4), the 4 star third's neither.
  perform public.test_is('extra', public.test_held('a', '10000005-10000902-10000903') -> 'extra', '14'::jsonb);
  perform public.test_clear();
end $$;

do $$
declare
  team constant text := '10000901-10000902-10000903-10000904';
  one constant jsonb := public.test_signed(public.test_result(array[1, 2, 3, 4], 25000000, public.test_build(2, 3)));
  weaker constant jsonb := public.test_result(array[1, 2, 3, 4], 24000000);
  held jsonb;
begin
  perform public.test_as('a');
  perform public.results_sharing(true, true);
  perform public.test_is('a right check', public.results_put(one), 'kept');
  perform public.test_is('again', public.results_put(one), 'kept');
  -- Without a check it is of the other class, which holds nothing of this team yet; 'lower' is within a class.
  perform public.test_is('a weaker one with no check', public.results_put(weaker), 'kept');
  perform public.test_is('weaker than that', public.results_put(public.test_result(array[1, 2, 3, 4], 23000000)), 'lower');
  perform public.test_is('two rows', public.test_rows('a', team), '[[true, 25000000], [false, 24000000]]'::jsonb);
  perform public.test_is('a weaker one, its check right', public.results_put(public.test_signed(weaker)), 'lower');
  perform public.test_is('a weaker one with a wrong check', public.results_put(
    public.test_signed(weaker) || '{"check": "0000000000000000"}'), 'wrong_check');
  -- One number changed, the check kept: the digits agree no more, though this check is the account's own.
  perform public.test_is('a changed number', public.results_put(public.test_with(one, '{characters,0,atk}', '2001')), 'wrong_check');
  held := public.test_held('a', team);
  perform public.test_is('what is held', jsonb_build_array(held -> 'checked', held -> 'dps', held -> 'extra', held -> 'matched',
    held #> '{characters,0,atk}'), '[true, 25000000, 16, true, 2000]');
  perform public.test_is('counted', public.test_counts('a'), '[7, 2]');
  perform public.results_drop(team);
  perform public.test_is('both dropped', public.test_rows('a', team), '[]'::jsonb);
  perform public.results_drop(team);
  perform public.test_is('weaker after a drop', public.results_put(weaker), 'kept');
  perform public.test_is('not checked', public.test_held('a', team) -> 'checked', 'false'::jsonb);
  perform public.test_clear();
end $$;

-- A checked best and an unchecked one of a team: friends see the higher, everyone the checked one.
do $$
declare
  team constant text := '10000901-10000902';
  checked constant jsonb := public.test_signed(public.test_result(array[1, 2], 25000000));
  higher constant jsonb := public.test_result(array[1, 2], 29000000, public.test_build(0, 1, false));
  seen jsonb;
begin
  perform public.test_as('a');
  perform public.results_sharing(true, true);
  perform public.test_is('the unchecked one first', public.results_put(higher), 'kept');
  perform public.test_is('then a lower checked one', public.results_put(checked), 'kept');
  perform public.test_is('both held', public.test_rows('a', team), '[[true, 25000000], [false, 29000000]]'::jsonb);
  seen := public.results_team('friends', team, null);
  perform public.test_is('friends: one row, the higher', jsonb_build_array(seen -> 'players', seen -> 'my_place',
    jsonb_array_length(seen -> 'rows'), seen #> '{rows,0,dps}', seen #> '{rows,0,checked}', seen -> 'dots'),
    '[1, 1, 1, 29000000, false, [[29000000, 0]]]');
  seen := public.results_team('everyone', team, null);
  perform public.test_is('everyone: the checked one', jsonb_build_array(seen -> 'players', seen #> '{rows,0,dps}',
    seen #> '{rows,0,checked}'), '[1, 25000000, true]');
  perform public.test_is('one team of one player', (select jsonb_agg(jsonb_build_array(t -> 'players', t -> 'my_dps'))
    from jsonb_array_elements(public.results_teams('friends', null) -> 'teams') as t where t ->> 'team' = team), '[[1, 29000000]]'::jsonb);
  -- Matched only: the higher of what is left, which is the lower one here.
  seen := public.results_team('friends', team, null, true);
  perform public.test_is('matched only', jsonb_build_array(seen -> 'players', seen #> '{rows,0,dps}', seen -> 'dots'),
    '[1, 25000000, [[25000000, 0]]]');
  perform public.test_is('matched only, teams', (select jsonb_agg(t #> '{best,dps}')
    from jsonb_array_elements(public.results_teams('friends', null, true) -> 'teams') as t where t ->> 'team' = team), '[25000000]'::jsonb);

  -- One result is one row: sent again with its check, it moves to the checked class.
  perform public.results_drop(team);
  perform public.results_put(public.test_result(array[1, 2], 26000000));
  perform public.test_is('now with its check', public.results_put(public.test_signed(public.test_result(array[1, 2], 26000000))), 'kept');
  perform public.test_is('one row', public.test_rows('a', team), '[[true, 26000000]]'::jsonb);
  -- Sent without it where the unchecked class holds a better one: nothing changes.
  perform public.results_put(higher);
  perform public.test_is('lower there', public.results_put(public.test_result(array[1, 2], 26000000)), 'lower');
  perform public.test_is('as they were', public.test_rows('a', team), '[[true, 26000000], [false, 29000000]]'::jsonb);
  perform public.test_clear();
end $$;

-- 5 wrong checks in a day, and the next day.
do $$
declare
  wrong constant jsonb := public.test_signed(public.test_result(array[1], 1000000)) || '{"check": "0000000000000000"}';
begin
  perform public.test_as('a');
  for i in 1..5 loop
    perform public.test_is('wrong ' || i, public.results_put(wrong), 'wrong_check');
  end loop;
  perform public.test_refuses(format('select public.results_put(%L)', wrong), 'too_many');
  perform public.test_refuses('select public.results_put(public.test_result(array[1], 1000000))', 'too_many');
  -- Turning sharing off and on starts no count over.
  perform public.results_sharing(false, false);
  perform public.results_sharing(true, true);
  perform public.test_refuses('select public.results_put(public.test_result(array[1], 1000000))', 'too_many');
end $$;
reset role;
do $$ begin
  update private.result_sharing set wrong_day = wrong_day - 1 where user_id::text like '00000000-%';
end $$;
set local role authenticated;
do $$ begin
  perform public.test_as('a');
  perform public.test_is('the next day', public.results_put(public.test_result(array[1], 1000000)), 'kept');
  perform public.test_is('the count of wrong ones began again', public.results_put(
    public.test_signed(public.test_result(array[1], 2000000)) || '{"check": "0000000000000000"}'), 'wrong_check');
  perform public.test_is('counted', public.test_counts('a') -> 1, '1'::jsonb);
  perform public.test_clear();
end $$;

-- 60 puts in an hour, and the next hour. A lower one and a wrong one count; a refusal that raises does not.
do $$
declare
  one constant jsonb := public.test_result(array[1], 1000000);
begin
  perform public.test_as('a');
  for i in 1..60 loop
    perform public.results_put(one);
  end loop;
  perform public.test_refuses(format('select public.results_put(%L)', one), 'too_many');
end $$;
reset role;
do $$ begin
  update private.result_sharing set put_hour = put_hour - interval '1 hour' where user_id::text like '00000000-%';
end $$;

-- -------------------------------------------------------------------------------- what a request's headers can't do
set local role authenticated;
do $$
declare
  asked text;
begin
  perform public.test_as('a');
  perform public.test_is('the next hour', public.results_put(public.test_result(array[1], 1000000)), 'kept');
  -- A request that asks for its own work to be taken back is refused before a check is looked at.
  foreach asked in array array['tx=rollback', 'handling=strict, max-affected=0', 'return=minimal,TX = rollback'] loop
    perform set_config('request.headers', jsonb_build_object('prefer', asked)::text, true);
    perform public.test_refuses(format('select public.results_put(%L)',
      public.test_signed(public.test_result(array[2], 1000000)) || '{"check": "0000000000000000"}'), 'bad_result');
  end loop;
  perform set_config('request.headers', '{"prefer": "return=representation"}', true);
  perform public.test_is('another preference', public.results_put(public.test_result(array[1], 1000000)), 'kept');
  perform set_config('request.headers', '', true);
end $$;
-- A read-only call (an rpc asked for with GET) can't count, so it is stopped before a check is looked at: a right one and a wrong
-- one answer alike, even where the result would be 'lower' and need no write.
do $$
declare
  lower_right constant jsonb := public.test_signed(public.test_result(array[1], 500000));
  asked jsonb;
  said text[] := '{}';
begin
  perform public.test_as('a');
  foreach asked in array array[lower_right, lower_right || '{"check": "0000000000000000"}'] loop
    begin
      set local transaction_read_only = on;
      said := said || public.results_put(asked);
    exception when read_only_sql_transaction then
      said := said || sqlerrm;
    end;
  end loop;
  if said[1] is distinct from said[2] or said[1] !~ 'read-only' then
    raise exception 'a read-only call tells a right check from a wrong one: %', said;
  end if;
  perform public.test_clear();
end $$;

-- -------------------------------------------------------------------------------- the day of a check, and another account
do $$
declare
  mine constant jsonb := public.test_signed(public.test_result(array[1, 2, 3, 4], 25000000));
begin
  perform public.test_as('a');
  perform public.test_is('older than a day', public.results_put(public.test_signed(public.test_result(array[5], 25000000), 1441)),
    'unchecked');
  perform public.test_is('ahead of the clock', public.results_put(public.test_signed(public.test_result(array[6], 25000000), -6)),
    'unchecked');
  -- A stale check lower than the unchecked row is not 'lower': no better checked one is up.
  perform public.test_is('stale and lower', public.results_put(public.test_signed(public.test_result(array[5], 24000000), 1441)),
    'lower_unchecked');
  perform public.test_is('stale and higher', public.results_put(public.test_signed(public.test_result(array[5], 26000000), 1441)),
    'unchecked');
  perform public.test_is('no check and lower', public.results_put(public.test_result(array[5], 100)), 'lower');
  perform public.test_is('a day old', public.results_put(public.test_signed(public.test_result(array[7], 25000000), 1440)), 'kept');
  perform public.test_is('a clock a little ahead', public.results_put(public.test_signed(public.test_result(array[4], 25000000), -5)), 'kept');
  perform public.test_is('no minute', public.results_put(
    public.test_result(array[8], 25000000) || '{"check": "1234123412341234"}'), 'kept');
  perform public.test_is('checked', concat_ws(' ', public.test_held('a', '10000905') ->> 'checked',
    public.test_held('a', '10000906') ->> 'checked', public.test_held('a', '10000907') ->> 'checked',
    public.test_held('a', '10000904') ->> 'checked', public.test_held('a', '10000908') ->> 'checked'), 'false false true true false');
  perform public.test_is('mine', public.results_put(mine), 'kept');

  perform public.test_as('b');
  perform public.results_sharing(true, true);
  perform public.test_refuses(format('select public.results_put(%L)', mine), 'result_taken');
  -- The same check with another team, with its minute or without: still the first account's.
  perform public.test_refuses(format('select public.results_put(%L)',
    public.test_result(array[2], 1000) || jsonb_build_object('check', mine -> 'check', 'minute', mine -> 'minute')), 'result_taken');
  perform public.test_refuses(format('select public.results_put(%L)',
    public.test_result(array[2], 1000) || jsonb_build_object('check', mine -> 'check')), 'result_taken');
  -- The same page without its check, while the first account holds it: the id is taken.
  perform public.test_refuses(format('select public.results_put(%L)', mine || '{"check": null, "minute": null}'), 'result_taken');
  -- And so it is where the second account has a better result of that team.
  perform public.test_is('b''s own', public.results_put(public.test_result(array[1, 2, 3, 4], 26000000)), 'kept');
  perform public.test_refuses(format('select public.results_put(%L)', mine || '{"check": null, "minute": null}'), 'result_taken');
  -- It stays the first account's after the result is gone.
  perform public.test_as('a');
  perform public.results_drop('10000901-10000902-10000903-10000904');
  perform public.test_as('b');
  perform public.test_refuses(format('select public.results_put(%L)', mine), 'result_taken');
  perform public.test_clear();
end $$;

-- Another account's unchecked copy of a result does not keep the checked one out.
do $$
declare
  signed constant jsonb := public.test_signed(public.test_result(array[1, 2], 25000000));
  copied constant jsonb := public.test_result(array[1, 2], 25000000);
begin
  perform public.test_as('b');
  perform public.test_is('copied first', public.results_put(copied), 'kept');
  perform public.test_as('a');
  -- Without a right check it is taken: with none, or with a stale one.
  perform public.test_refuses(format('select public.results_put(%L)', copied), 'result_taken');
  perform public.test_refuses(format('select public.results_put(%L)',
    copied || jsonb_build_object('minute', public.test_minute(-6), 'check', '1212121212121212')), 'result_taken');
  perform public.test_is('a wrong check takes nothing', public.results_put(signed || '{"check": "0000000000000000"}'), 'wrong_check');
  perform public.test_is('the other stays', public.test_rows('b', '10000901-10000902'), '[[false, 25000000]]'::jsonb);
  -- A lower one that is not kept takes nothing either.
  perform public.test_is('a better one', public.results_put(public.test_signed(public.test_result(array[1, 2], 26000000))), 'kept');
  perform public.test_is('lower', public.results_put(signed), 'lower');
  perform public.test_is('the other stays', public.test_rows('b', '10000901-10000902'), '[[false, 25000000]]'::jsonb);
  perform public.results_drop('10000901-10000902');
  perform public.test_is('the real one', public.results_put(signed), 'kept');
  perform public.test_is('the copy is gone', public.test_rows('b', '10000901-10000902'), '[]'::jsonb);
  perform public.test_is('the real one is checked', public.test_rows('a', '10000901-10000902'), '[[true, 25000000]]'::jsonb);
  -- A checked row is taken from everyone, a right check or not.
  perform public.test_as('b');
  perform public.test_refuses(format('select public.results_put(%L)', signed), 'result_taken');
  -- And with a right check of its own, of another minute, even where the sender holds a better one.
  perform public.test_is('b''s better one', public.results_put(public.test_signed(public.test_result(array[1, 2], 27000000))), 'kept');
  perform public.test_refuses(format('select public.results_put(%L)', public.test_signed(copied, 1)), 'result_taken');
  perform public.test_clear();
end $$;

-- -------------------------------------------------------------------------------- a check accepted once, and the keys
do $$
declare
  signed constant jsonb := public.test_signed(public.test_result(array[1, 2], 25000000), 100);
begin
  perform public.test_as('a');
  perform public.test_is('accepted', public.results_put(signed), 'kept');
  perform public.results_drop('10000901-10000902');
  perform set_config('test.signed', signed::text, true);
  perform set_config('test.fresh', public.test_signed(public.test_result(array[3], 25000000))::text, true);
end $$;
reset role;
do $$ begin
  -- The key's time is over. A second key begins later.
  update private.report_keys set until_at = now();
  insert into private.report_keys (keys, start_x, start_y, from_at)
  select keys, start_x, start_y, now() + interval '1 minute' from private.report_keys;
end $$;
set local role authenticated;
do $$
declare
  signed constant jsonb := current_setting('test.signed')::jsonb;
  fresh constant jsonb := current_setting('test.fresh')::jsonb;
begin
  perform public.test_as('a');
  perform public.test_is('accepted before, sent again', public.results_put(signed), 'kept');
  perform public.test_is('still checked', public.test_held('a', '10000901-10000902') -> 'checked', 'true'::jsonb);
  -- Its numbers changed, it is a check like any other, and there is no key to look at it with.
  perform public.test_is('changed', public.results_put(public.test_with(signed, '{characters,0,atk}', '2001')), 'unchecked');
  perform public.test_is('not checked', public.test_held('a', '10000901-10000902') -> 'checked', 'false'::jsonb);
  perform public.test_is('no key in force', public.results_put(fresh), 'unchecked');
  perform public.test_is('not checked', public.test_held('a', '10000903') -> 'checked', 'false'::jsonb);
  perform public.test_is('nothing counted', public.test_counts('a') -> 1, '0'::jsonb);
end $$;
reset role;
do $$ begin
  -- Two keys in force: the older one still counts.
  delete from private.report_keys where from_at > now();
  update private.report_keys set until_at = null;
  insert into private.report_keys (keys, start_x, start_y)
  select array_fill(7, array[44]), 1, 2;
end $$;
set local role authenticated;
do $$ begin
  perform public.test_as('a');
  perform public.test_is('either key', public.results_put(current_setting('test.fresh')::jsonb), 'kept');
  perform public.test_is('checked', public.test_held('a', '10000903') -> 'checked', 'true'::jsonb);
  perform public.test_clear();
end $$;
reset role;
do $$ begin
  delete from private.report_keys where start_x = 1;
end $$;

-- -------------------------------------------------------------------------------- who reads what, and the answers
set local role authenticated;
do $$
declare
  team constant text := '10000901-10000902';
  seen jsonb;
  today constant text := ((now() at time zone 'UTC')::date)::text;
begin
  perform public.test_as('a');
  perform public.results_sharing(true, true);
  perform public.test_is('a', public.results_put(public.test_signed(public.test_result(array[1, 2], 25000000, public.test_build(1, 1)))), 'kept');
  -- a's other team is not checked: friends see it, everyone does not.
  perform public.test_is('a other', public.results_put(public.test_result(array[3], 29000000)), 'kept');
  perform public.test_as('b');
  perform public.results_sharing(true, false);
  perform public.test_is('b', public.results_put(public.test_signed(public.test_result(array[1, 2], 26000000, public.test_build(6, 5)))), 'kept');
  perform public.test_as('c');
  perform public.results_sharing(false, true);
  perform public.test_is('c', public.results_put(public.test_signed(public.test_result(array[1, 2], 27000000, public.test_build(0, 1, false)))), 'kept');

  -- a's friends: a and b. c is a stranger.
  perform public.test_is('a team not checked is in no ranking of everyone', public.results_team('everyone', '10000903', null) -> 'players',
    '0'::jsonb);
  perform public.test_as('a');
  seen := public.results_team('friends', team, null);
  perform public.test_is('friends', (select jsonb_agg(jsonb_build_array(r -> 'place', r -> 'name', r -> 'mine', r -> 'dps', r -> 'extra',
    r -> 'matched', r -> 'checked')) from jsonb_array_elements(seen -> 'rows') as r),
    '[[1, "Zzrankb", false, 26000000, 20, true, true], [2, "Zzranka", true, 25000000, 2, true, true]]');
  perform public.test_is('players and place', jsonb_build_array(seen -> 'team', seen -> 'players', seen -> 'my_place', seen -> 'dots'),
    jsonb_build_array(team, 2, 2, '[[26000000, 20], [25000000, 2]]'::jsonb));
  perform public.test_is('a row, whole', seen #> '{rows,1}', jsonb_build_object(
    'place', 2, 'name', 'Zzranka', 'tag', '4101', 'mine', true, 'dps', 25000000, 'day', today, 'extra', 2,
    'matched', true, 'checked', true, 'characters', jsonb_build_array(
      jsonb_build_object('id', 10000901, 'damage', 750000000, 'constellation', 1,
        'weapon', jsonb_build_object('name', 'Test Blade', 'rarity', 5, 'refinement', 1)),
      jsonb_build_object('id', 10000902, 'damage', 750000000, 'constellation', 1,
        'weapon', jsonb_build_object('name', 'Test Blade', 'rarity', 5, 'refinement', 1)))));
  -- everyone: a and c, and not b, who shares with friends alone.
  seen := public.results_team('everyone', team, null);
  perform public.test_is('everyone', (select jsonb_agg(r -> 'name') from jsonb_array_elements(seen -> 'rows') as r),
    '["Zzrankc", "Zzranka"]');
  perform public.test_is('c is not matched', seen #> '{rows,0,matched}', 'false'::jsonb);
  -- Matched only: c's is not matched, and places, the count, the best and the dots are of what is left.
  seen := public.results_team('everyone', team, null, true);
  perform public.test_is('matched only, everyone', jsonb_build_array(seen -> 'players', seen -> 'my_place', seen #> '{rows,0,name}',
    seen -> 'dots'), '[1, 1, "Zzranka", [[25000000, 2]]]');
  perform public.test_is('matched only, the teams', (select jsonb_agg(jsonb_build_array(t -> 'players', t #> '{best,name}', t -> 'my_place'))
    from jsonb_array_elements(public.results_teams('everyone', null, true) -> 'teams') as t where t ->> 'team' = team),
    '[[1, "Zzranka", 1]]'::jsonb);
  perform public.test_is('null is not matched only', public.results_team('everyone', team, null, null) -> 'players', '2'::jsonb);
  -- The filter: places and the count are of what passes it.
  seen := public.results_team('everyone', team, 1);
  perform public.test_is('filtered', jsonb_build_array(seen -> 'players', seen -> 'my_place', seen #> '{rows,0,name}'),
    '[1, null, "Zzrankc"]');
  perform public.test_is('filtered away', public.results_team('everyone', team, -1),
    jsonb_build_object('team', team, 'players', 0, 'my_place', null, 'rows', '[]'::jsonb, 'dots', '[]'::jsonb));

  seen := public.results_teams('friends', null);
  perform public.test_is('the teams of friends', (select jsonb_agg(t) from jsonb_array_elements(seen -> 'teams') as t
    where t ->> 'team' like '1000090%'), jsonb_build_array(
    jsonb_build_object('team', '10000903', 'characters', '[10000903]'::jsonb, 'players', 1,
      'best', '{"dps": 29000000, "name": "Zzranka", "mine": true}'::jsonb, 'my_place', 1, 'my_dps', 29000000),
    jsonb_build_object('team', team, 'characters', '[10000901, 10000902]'::jsonb, 'players', 2,
      'best', '{"dps": 26000000, "name": "Zzrankb", "mine": false}'::jsonb, 'my_place', 2, 'my_dps', 25000000)));
  seen := public.results_teams('everyone', null);
  perform public.test_is('the teams of everyone', (select jsonb_agg(t) from jsonb_array_elements(seen -> 'teams') as t
    where t ->> 'team' like '1000090%'), jsonb_build_array(
    jsonb_build_object('team', team, 'characters', '[10000901, 10000902]'::jsonb, 'players', 2,
      'best', '{"dps": 27000000, "name": "Zzrankc", "mine": false}'::jsonb, 'my_place', 2, 'my_dps', 25000000)));
  perform public.test_is('a team nobody has', public.results_team('everyone', 'no such team', null) -> 'players', '0'::jsonb);

  -- No answer names an account or a UID.
  if (public.results_teams('friends', null)::text || public.results_team('friends', team, null)::text
      || public.results_teams('everyone', null)::text || public.results_team('everyone', team, null)::text)
     ~ '00000000-0000-0000-0000|711111111|722222222|733333333|user_id|uid|hoyoverse|picture' then
    raise exception 'an answer tells more than a name and a tag';
  end if;

  -- c, a stranger, sees nothing of b's, who shares with friends alone.
  perform public.test_as('c');
  seen := public.results_team('everyone', team, null);
  perform public.test_is('a stranger', (select jsonb_agg(r -> 'name') from jsonb_array_elements(seen -> 'rows') as r),
    '["Zzrankc", "Zzranka"]');
  perform public.results_sharing(true, true);
  perform public.test_is('a stranger''s friends', public.results_team('friends', team, null) -> 'players', '1'::jsonb);
  -- A friend's results are seen only while that friend shares with friends.
  perform public.test_as('b');
  perform public.results_sharing(false, true);
  perform public.test_as('a');
  perform public.test_is('b turned friends off', public.results_team('friends', team, null) -> 'players', '1'::jsonb);
  perform public.test_is('b shares with everyone now', public.results_team('everyone', team, null) -> 'players', '3'::jsonb);
  -- a stops sharing with everyone: taken down from there at once, kept for friends.
  perform public.results_sharing(true, false);
  perform public.test_as('c');
  perform public.test_is('a is gone from everyone', public.results_team('everyone', team, null) -> 'players', '2'::jsonb);
  -- Both off: nothing stays.
  perform public.test_as('a');
  perform public.results_sharing(false, false);
  perform public.test_is('nothing of a', public.test_held('a', team), null::jsonb);
  perform public.test_is('nothing of a', public.test_held('a', '10000903'), null::jsonb);
  perform public.test_is('b stays', public.test_held('b', team) -> 'dps', '26000000'::jsonb);
  perform public.test_clear();
end $$;

-- -------------------------------------------------------------------------------- the owner: taking down and blocking
do $$ begin
  perform public.test_as('a');
  perform public.results_sharing(true, true);
  perform public.test_as('b');
  perform public.results_sharing(true, true);
  perform public.results_put(public.test_result(array[1], 1000000));
  perform public.results_put(public.test_signed(public.test_result(array[1], 900000)));
  perform public.results_put(public.test_result(array[2], 1000000));
end $$;
reset role;
do $$ begin
  perform private.results_remove('zzRANKB', '4102', '10000901');
  perform public.test_refuses('select private.results_remove(''Zzrankb'', ''4102'', ''10000901'')', 'no_such_result');
  perform public.test_refuses('select private.results_remove(''Zzrankb'', ''9999'', ''10000902'')', 'no_such_tag');
end $$;
set local role authenticated;
do $$ begin
  perform public.test_as('b');
  perform public.test_is('both removed', public.test_rows('b', '10000901'), '[]'::jsonb);
  perform public.test_refuses('select public.results_put(public.test_signed(public.test_result(array[1], 900000)))', 'results_blocked');
  -- Another day is another id: the digits stay refused.
  perform public.test_refuses(format('select public.results_put(%L)', public.test_with(
    public.test_signed(public.test_result(array[1], 900000)), '{day}', to_jsonb(((now() at time zone 'UTC')::date - 1)::text))),
    'result_taken');
  perform public.test_is('the other stays', public.test_held('b', '10000902') -> 'dps', '1000000'::jsonb);
  perform public.test_refuses('select public.results_put(public.test_result(array[1], 1000000))', 'results_blocked');
  perform public.test_is('another of the team', public.results_put(public.test_result(array[1], 800000)), 'kept');
end $$;
reset role;
do $$ begin
  perform private.results_block('Zzrankb', '4102');
  perform public.test_refuses('select private.results_block(''Zzrankd'', ''4102'')', 'no_such_tag');
end $$;
set local role authenticated;
do $$ begin
  perform public.test_as('b');
  perform public.test_is('all gone', public.test_held('b', '10000902'), null::jsonb);
  perform public.test_refuses('select public.results_put(public.test_result(array[3], 1000000))', 'results_blocked');
  perform public.results_sharing(false, false);
  perform public.results_sharing(true, true);
  perform public.test_refuses('select public.results_put(public.test_result(array[3], 1000000))', 'results_blocked');
  perform public.results_teams('everyone', null);
end $$;
reset role;
do $$ begin
  perform private.results_unblock('Zzrankb', '4102');
end $$;
set local role authenticated;
do $$ begin
  perform public.test_as('b');
  perform public.test_is('unblocked', public.results_put(public.test_result(array[3], 1000000)), 'kept');
  perform public.test_clear();
end $$;

-- A block is kept by the Discord account, so that deleting the online account and signing in again does not lift it.
reset role;
do $$ begin
  insert into auth.users (id, instance_id, aud, role, email) values
    ('00000000-0000-0000-0000-00000000000e', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'e@example.invalid');
  insert into auth.identities (provider_id, user_id, identity_data, provider)
  values ('zz-rank-test', '00000000-0000-0000-0000-00000000000e', '{}', public.test_provider());
  insert into public.profiles (user_id, name, discriminator) values ('00000000-0000-0000-0000-00000000000e', 'Zzranke', '4105');
  perform private.results_block('Zzranke', '4105');
  if not exists (select 1 from private.result_blocks where identity = sha256(convert_to('zz-rank-test', 'UTF8'))) then
    raise exception 'the block is not kept by the Discord account';
  end if;
end $$;
set local role authenticated;
do $$ begin
  perform public.test_as('e');
  perform public.delete_my_account();
end $$;
reset role;
do $$ begin
  insert into auth.users (id, instance_id, aud, role, email) values
    ('00000000-0000-0000-0000-00000000000f', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'f@example.invalid');
  insert into auth.identities (provider_id, user_id, identity_data, provider)
  values ('zz-rank-test', '00000000-0000-0000-0000-00000000000f', '{}', public.test_provider());
  insert into public.profiles (user_id, name, discriminator) values ('00000000-0000-0000-0000-00000000000f', 'Zzrankf', '4106');
end $$;
set local role authenticated;
do $$ begin
  perform public.test_as('f');
  perform public.results_sharing(true, true);
  perform public.test_refuses('select public.results_put(public.test_result(array[1], 1000000))', 'results_blocked');
end $$;
reset role;
do $$ begin
  perform private.results_unblock('Zzrankf', '4106');
end $$;
set local role authenticated;
do $$ begin
  perform public.test_as('f');
  perform public.test_is('unblocked', public.results_put(public.test_result(array[1], 1000000)), 'kept');
  perform public.results_drop('10000901');
  perform public.test_clear();
end $$;

-- -------------------------------------------------------------------------------- the room on the disk
reset role;
do $$ begin
  update private.limits set results_player_teams = 2;
end $$;
set local role authenticated;
do $$ begin
  perform public.test_as('a');
  perform public.results_put(public.test_result(array[1], 1000000));
  perform public.results_put(public.test_signed(public.test_result(array[1], 900000)));
  -- One team of two rows: there is room for a second team.
  perform public.test_is('a second team', public.results_put(public.test_result(array[2], 1000000)), 'kept');
  perform public.test_refuses('select public.results_put(public.test_result(array[3], 1000000))', 'too_many');
  perform public.test_is('a team held is still written', public.results_put(public.test_result(array[2], 1100000)), 'kept');
  perform public.test_is('a team''s second row is no new team', public.results_put(public.test_signed(public.test_result(array[2], 900000))), 'kept');
  perform public.results_drop('10000901');
  perform public.test_is('room again', public.results_put(public.test_result(array[3], 1000000)), 'kept');
end $$;
reset role;
do $$ begin
  update private.limits set results_player_teams = 200, results_total_bytes = 1;
end $$;
set local role authenticated;
do $$ begin
  perform public.test_as('a');
  perform public.test_refuses('select public.results_put(public.test_result(array[4], 1000000))', 'too_many');
  perform public.test_is('a team held is still written', public.results_put(public.test_result(array[2], 1200000)), 'kept');
  perform public.test_clear();
end $$;
reset role;
do $$ begin
  update private.limits set results_total_bytes = 1000000000000, results_top_dps = 1000;
end $$;
set local role authenticated;
do $$ begin
  perform public.test_as('a');
  perform public.test_refuses('select public.results_put(public.test_result(array[4], 1001))', 'bad_result');
  perform public.test_is('at the top', public.results_put(public.test_result(array[4], 1000)), 'kept');
  perform public.test_clear();
end $$;
reset role;
do $$ begin
  update private.limits set results_top_dps = 30000000;
end $$;

-- -------------------------------------------------------------------------------- a long ranking
-- 1,200 made-up players of one team, the file's player a in the middle of them.
do $$ begin
  insert into auth.users (id, instance_id, aud, role, email)
  select ('00000000-0000-0000-0001-' || lpad(g::text, 12, '0'))::uuid, '00000000-0000-0000-0000-000000000000', 'authenticated',
    'authenticated', 'long' || g || '@example.invalid'
  from generate_series(1, 1200) as g;
  insert into public.profiles (user_id, name, discriminator)
  select ('00000000-0000-0000-0001-' || lpad(g::text, 12, '0'))::uuid, 'Zzlong ' || g, lpad(g::text, 4, '0')
  from generate_series(1, 1200) as g;
  insert into private.result_sharing (user_id, everyone)
  select ('00000000-0000-0000-0001-' || lpad(g::text, 12, '0'))::uuid, true from generate_series(1, 1200) as g;
  insert into private.results (user_id, team, id, checked, seconds10, damage, dps, extra, characters, received_at)
  select ('00000000-0000-0000-0001-' || lpad(g::text, 12, '0'))::uuid, '10000905', 'long ' || g, true, 600, 60 * (1000000 - g),
    1000000 - g, 0, '[]', now() - interval '1 hour'
  from generate_series(1, 1200) as g;
end $$;
set local role authenticated;
do $$
declare
  seen jsonb;
begin
  perform public.test_as('a');
  perform public.results_sharing(true, true);
  perform public.results_put(public.test_signed(public.test_result(array[5], 999500)));
  seen := public.results_team('everyone', '10000905', null);
  -- 999500 is beaten by 499 players; an equal one that came first is ahead.
  perform public.test_is('my place', jsonb_build_array(seen -> 'players', seen -> 'my_place'), '[1201, 501]');
  perform public.test_is('the rows: the first 100 and mine with one on each side', (select jsonb_agg(r -> 'place')
    from jsonb_array_elements(seen -> 'rows') as r), (select jsonb_agg(p) from (
      select p from generate_series(1, 100) as p union all values (500), (501), (502)) as s));
  perform public.test_is('dots', jsonb_build_array(jsonb_array_length(seen -> 'dots'), seen #> '{dots,0,0}', seen #> '{dots,500,0}',
    seen #> '{dots,999,0}'), '[1000, 999999, 999500, 999001]');
  perform public.results_drop('10000905');
  -- Among the first 100 nothing is repeated.
  perform public.results_put(public.test_signed(public.test_result(array[5], 999900)));
  perform public.test_is('near the top', to_jsonb(jsonb_array_length(public.results_team('everyone', '10000905', null) -> 'rows')),
    '102'::jsonb);
  perform public.results_drop('10000905');
  perform public.results_put(public.test_signed(public.test_result(array[5], 1000000)));
  perform public.test_is('first', to_jsonb(jsonb_array_length(public.results_team('everyone', '10000905', null) -> 'rows')),
    '100'::jsonb);
  perform public.test_clear();
end $$;

-- The teams' list ends at 200, and the player's own past that follow.
reset role;
do $$ begin
  insert into private.results (user_id, team, id, checked, seconds10, damage, dps, extra, characters)
  select '00000000-0000-0000-0001-000000000001', (10100000 + g)::text, 'many ' || g, true, 600, 60 * (29000000 + g), 29000000 + g, 0, '[]'
  from generate_series(1, 200) as g;
end $$;
set local role authenticated;
do $$
declare
  seen jsonb;
begin
  perform public.test_as('a');
  perform public.results_put(public.test_signed(public.test_result(array[7], 1000)));
  seen := public.results_teams('everyone', null) -> 'teams';
  perform public.test_is('200 and the own one', jsonb_build_array(jsonb_array_length(seen), seen #> '{0,team}', seen #> '{200,team}',
    seen #> '{200,my_place}'), '[201, "10100200", "10000907", 1]');
  perform public.test_as('c');
  perform public.test_is('200 for one who has none', to_jsonb(jsonb_array_length(public.results_teams('everyone', null) -> 'teams')),
    '200'::jsonb);
  perform public.test_clear();
end $$;

-- -------------------------------------------------------------------------------- the account's deletion
reset role;
do $$ begin
  insert into auth.identities (provider_id, user_id, identity_data, provider)
  values ('zz-rank-own', '00000000-0000-0000-0000-00000000000a', '{}', public.test_provider());
end $$;
set local role authenticated;
do $$ begin
  perform public.test_as('a');
  perform public.results_put(public.test_signed(public.test_result(array[6], 1000000)));
  perform set_config('test.signed', public.test_signed(public.test_result(array[6], 1000000))::text, true);
  perform public.delete_my_account();
end $$;
reset role;
do $$ begin
  if exists (select 1 from private.results where user_id = '00000000-0000-0000-0000-00000000000a')
     or exists (select 1 from private.result_sharing where user_id = '00000000-0000-0000-0000-00000000000a') then
    raise exception 'results are left of a deleted account';
  end if;
  if (select count(*) from private.used_checks where check_digits = current_setting('test.signed')::jsonb ->> 'check'
      and user_id is null) <> 1 then
    raise exception 'the check of a deleted account is not kept with no account';
  end if;
end $$;
set local role authenticated;
do $$ begin
  perform public.test_as('b');
  perform public.results_sharing(true, true);
  perform public.test_refuses(format('select public.results_put(%L)', current_setting('test.signed')), 'result_taken');
end $$;
-- Nothing says whose it was: the same Discord account, signed in again, is refused as well.
reset role;
do $$ begin
  insert into auth.users (id, instance_id, aud, role, email) values
    ('00000000-0000-0000-0000-000000000009', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'g@example.invalid');
  insert into auth.identities (provider_id, user_id, identity_data, provider)
  values ('zz-rank-own', '00000000-0000-0000-0000-000000000009', '{}', public.test_provider());
  insert into public.profiles (user_id, name, discriminator) values ('00000000-0000-0000-0000-000000000009', 'Zzrankg', '4107');
  if exists (select 1 from information_schema.columns where table_schema = 'private' and table_name = 'used_checks'
      and column_name not in ('check_digits', 'user_id', 'words_hash', 'at')) then
    raise exception 'a used check keeps more than it may';
  end if;
end $$;
set local role authenticated;
do $$ begin
  perform public.test_as('9');
  perform public.results_sharing(true, true);
  perform public.test_refuses(format('select public.results_put(%L)', current_setting('test.signed')), 'result_taken');
end $$;
reset role;

do $$ begin raise exception 'ALL PASSED'; end $$;
rollback;
