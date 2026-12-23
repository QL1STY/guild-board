-- The phone's copy: one PC of a player's writes it, their phones read it by a secret of their own, and nobody else sees that it is there.
-- Run on the real project in a transaction that never commits; it passes only when it ends in the error ALL PASSED (README.md here).
-- One transaction has one now(), so what a later time would do is proved by moving the rows' own times back, as postgres.
begin;

insert into auth.users (id, instance_id, aud, role, email) values
  ('00000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'a@example.invalid'),
  ('00000000-0000-0000-0000-00000000000b', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'b@example.invalid'),
  ('00000000-0000-0000-0000-00000000000c', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'c@example.invalid');

insert into public.profiles (user_id, name, discriminator) values
  ('00000000-0000-0000-0000-00000000000a', 'Zzphonola', '4001'),
  ('00000000-0000-0000-0000-00000000000b', 'Zzphoriley', '4002');

-- What the project holds already is not what this file is about: its places and its total are left open until the block that sets them.
update private.limits set phone_seats = 1000000, phone_total_bytes = 1000000000000;

create function public.test_as(p_letter text) returns void language plpgsql as $$
begin
  perform set_config(
    'request.jwt.claims', '{"sub":"00000000-0000-0000-0000-00000000000' || p_letter || '","role":"authenticated"}', true
  );
end $$;

-- A refusal with its code, and its detail where one is asked for.
create function public.test_refuses(p_call text, p_code text, p_detail text default '') returns void language plpgsql as $$
declare
  said text;
  detail text;
begin
  execute p_call;
  raise exception 'not refused with %: %', p_code, p_call;
exception when raise_exception then
  get stacked diagnostics said = message_text, detail = pg_exception_detail;
  if said <> p_code then
    raise;
  end if;
  if detail <> p_detail then
    raise exception '% has the detail "%" and not "%"', p_code, detail, p_detail;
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

-- 32 bytes made from a word, in hex: a row's name, a code, a phone's token.
create function public.test_hex(p_word text) returns text language sql as $$
  select encode(sha256(convert_to(p_word, 'UTF8')), 'hex')
$$;
-- What the server is told of a secret: the SHA-256 of its 32 bytes.
create function public.test_hash(p_word text) returns text language sql as $$
  select encode(sha256(decode(public.test_hex(p_word), 'hex')), 'hex')
$$;
-- A sealed value of p_bytes bytes, on one line of base64, as a PC sends it.
create function public.test_body(p_word text, p_bytes integer default 64) returns text language sql as $$
  select translate(encode(decode(rpad('', 2 * p_bytes, public.test_hex(p_word)), 'hex'), 'base64'), E'\n', '')
$$;
create function public.test_row(p_word text, p_bytes integer default 64) returns jsonb language sql as $$
  select jsonb_build_object('name', public.test_hex(p_word), 'body', public.test_body(p_word, p_bytes))
$$;

grant execute on function
  public.test_as(text), public.test_refuses(text, text, text), public.test_forbids(text), public.test_is(text, jsonb, jsonb),
  public.test_hex(text), public.test_hash(text), public.test_body(text, integer), public.test_row(text, integer)
  to anon, authenticated;

-- -------------------------------------------------------------------------------- turning it on, the first push, a code
set local role authenticated;
do $$
declare
  pc1 constant uuid := '10000000-0000-0000-0000-000000000001';
  pc2 constant uuid := '10000000-0000-0000-0000-000000000002';
  seen jsonb;
begin
  perform public.test_as('a');
  perform public.test_is('no copy yet', public.phone_overview(pc1),
    '{"copy": "none", "number": 0, "sent_at": null, "bytes": 0, "waiting": false, "phones": []}');
  perform public.test_refuses(format('select public.phone_begin(%L, %L)', pc1, public.test_hash('code-1')), 'phone_moved', 'no_copy');
  perform public.test_refuses(format('select public.phone_push(%L, 1, %L, ''[]'', ''[]'')', pc1, public.test_body('m')), 'phone_moved', 'no_copy');

  perform public.test_is('on', public.phone_on(pc1, false), '{"ok": true}');
  perform public.test_is('on again', public.phone_on(pc1, false), '{"ok": true}');
  perform public.test_refuses(format('select public.phone_on(%L, false)', pc2), 'phone_elsewhere');
  perform public.test_refuses(format('select public.phone_on(%L, null)', pc2), 'phone_elsewhere');
  perform public.test_refuses('select public.phone_on(null, true)', 'bad_rows');

  -- A code, a newer one in its place, the end of it, and one more for the phone below.
  seen := public.phone_begin(pc1, public.test_hash('code-0'));
  if (seen ->> 'until')::timestamptz <> now() + interval '10 minutes' then
    raise exception 'a code is good until %', seen;
  end if;
  perform public.test_is('a code waits', public.phone_overview(pc1) -> 'waiting', 'true');
  perform public.test_is('a code ended', public.phone_begin(pc1, null), '{"until": null}');
  perform public.test_is('no code waits', public.phone_overview(pc1) -> 'waiting', 'false');
  perform public.test_refuses(format('select public.phone_begin(%L, ''abc'')', pc1), 'bad_rows');
  perform public.phone_begin(pc1, public.test_hash('code-old'));
  perform public.phone_begin(pc1, public.test_hash('code-1'));

  -- Another player's calls that name this copy reach nothing.
  perform public.test_as('b');
  perform public.test_is('a stranger sees none', public.phone_overview(pc1) -> 'copy', '"none"');
  perform public.test_refuses(format('select public.phone_begin(%L, %L)', pc1, public.test_hash('code-b')), 'phone_moved', 'no_copy');
  perform public.test_refuses(format('select public.phone_push(%L, 9, %L, ''[]'', ''[]'')', pc1, public.test_body('m')), 'phone_moved', 'no_copy');
  perform public.test_is('a stranger turns off nothing', public.phone_off(pc1), '{"ok": true}');
  -- A session with no profile, and none at all.
  perform public.test_as('c');
  perform public.test_refuses(format('select public.phone_on(%L, false)', pc1), 'not_signed_in');
  perform set_config('request.jwt.claims', '', true);
  perform public.test_refuses(format('select public.phone_on(%L, false)', pc1), 'not_signed_in');
  perform public.test_refuses(format('select public.phone_overview(%L)', pc1), 'not_signed_in');
  perform public.test_refuses(format('select public.phone_off(%L)', pc1), 'not_signed_in');
  perform public.test_refuses(format('select public.phone_forget(%L, %L)', pc1, pc1), 'not_signed_in');
  perform public.test_refuses(format('select public.phone_begin(%L, null)', pc1), 'not_signed_in');
  perform public.test_refuses(format('select public.phone_push(%L, 1, %L, ''[]'', ''[]'')', pc1, public.test_body('m')), 'not_signed_in');
end $$;

-- ------------------------------------------------------------------------------------------------ the phone claims its place
reset role;
set local role anon;
do $$
declare
  claim constant text := 'select public.phone_claim(%L, %L, %L)';
begin
  perform set_config('request.jwt.claims', '{"role":"anon"}', true);
  -- Wrong, replaced, ended and malformed codes all say one thing.
  perform public.test_refuses(format(claim, public.test_hex('nonsense'), public.test_hash('phone-1'), 'X'), 'phone_code');
  perform public.test_refuses(format(claim, public.test_hex('code-old'), public.test_hash('phone-1'), 'X'), 'phone_code');
  perform public.test_refuses(format(claim, public.test_hex('code-0'), public.test_hash('phone-1'), 'X'), 'phone_code');
  perform public.test_refuses(format(claim, public.test_hash('code-1'), public.test_hash('phone-1'), 'X'), 'phone_code');  -- the hash is not the code
  perform public.test_refuses(format(claim, 'code-1', public.test_hash('phone-1'), 'X'), 'phone_code');
  perform public.test_refuses(format(claim, null, public.test_hash('phone-1'), 'X'), 'phone_code');
  perform public.test_refuses(format(claim, public.test_hex('code-1'), 'short', 'X'), 'phone_code');
  perform public.test_refuses(format(claim, public.test_hex('code-1'), null, 'X'), 'phone_code');

  perform public.test_is('claimed', public.phone_claim(public.test_hex('code-1'), public.test_hash('phone-1'), E' Pixel\n 9 '), '{"ok": true}');
  perform public.test_is('claimed, asked again', public.phone_claim(public.test_hex('code-1'), public.test_hash('phone-1'), 'X'), '{"ok": true}');
  perform public.test_refuses(format(claim, public.test_hex('code-1'), public.test_hash('phone-2'), 'X'), 'phone_code');  -- once only

  perform public.test_is('nothing sent yet', public.phone_manifest(public.test_hex('phone-1')) - 'now', '{"state": "none"}');
  perform public.test_is('no parts yet', public.phone_parts(public.test_hex('phone-1'), 1, array[public.test_hex('row-1')]), '{"state": "moved"}');
  perform public.test_is('a stranger is gone', public.phone_manifest(public.test_hex('phone-9')), '{"state": "gone"}');
  perform public.test_is('a hash is no token', public.phone_manifest(public.test_hash('phone-1')), '{"state": "gone"}');
  perform public.test_is('no token', public.phone_manifest(null), '{"state": "gone"}');
  perform public.test_is('a stranger has no parts', public.phone_parts(public.test_hex('phone-9'), 1, '{}'), '{"state": "gone"}');
end $$;

-- ------------------------------------------------------------------------------------------------------------- pushes
reset role;
set local role authenticated;
do $$
declare
  pc1 constant uuid := '10000000-0000-0000-0000-000000000001';
  pc2 constant uuid := '10000000-0000-0000-0000-000000000002';
  push constant text := 'select public.phone_push(%L, %s, %L, %L, %L)';
  m constant text := public.test_body('manifest-1');
  seen jsonb;
begin
  perform public.test_as('a');
  seen := public.phone_overview(pc1);
  perform public.test_is('one phone', seen -> 'phones' #- '{0,id}' #- '{0,since}' #- '{0,last_seen}', '[{"name": "Pixel 9"}]');

  perform public.test_is('the first push',
    public.phone_push(pc1, 1, m, jsonb_build_array(public.test_row('row-1'), public.test_row('row-2', 100)), '[]'),
    jsonb_build_object('bytes', 64 + 264 + 300));
  seen := public.phone_overview(pc1);
  perform public.test_is('the copy after it', seen - 'phones' - 'sent_at', '{"copy": "mine", "number": 1, "bytes": 628, "waiting": false}');
  if (seen ->> 'sent_at')::timestamptz <> now() then
    raise exception 'the first push was sent at %', seen ->> 'sent_at';
  end if;

  -- An older or the same number, another PC, and what is no push at all. None of it changes anything.
  perform public.test_refuses(format(push, pc1, 1, m, '[]', '[]'), 'phone_old');
  perform public.test_refuses(format(push, pc2, 2, m, '[]', '[]'), 'phone_moved');
  perform public.test_refuses(format(push, pc1, 0, m, '[]', '[]'), 'bad_rows');
  perform public.test_refuses(format(push, pc1, 'null', m, '[]', '[]'), 'bad_rows');
  perform public.test_refuses(format(push, pc1, 2, null, '[]', '[]'), 'bad_rows');
  perform public.test_refuses(format(push, pc1, 2, 'not base64!', '[]', '[]'), 'bad_rows');
  perform public.test_refuses(format(push, pc1, 2, public.test_body('m', 28), '[]', '[]'), 'bad_rows');
  perform public.test_refuses(format(push, pc1, 2, public.test_body('m', 262145), '[]', '[]'), 'bad_rows');
  perform public.test_refuses(format(push, pc1, 2, m, '{}', '[]'), 'bad_rows');
  perform public.test_refuses(format(push, pc1, 2, m, '[1]', '[]'), 'bad_rows');
  perform public.test_refuses(format(push, pc1, 2, m, '[]', '"x"'), 'bad_rows');
  perform public.test_refuses(format(push, pc1, 2, m, null, '[]'), 'bad_rows');
  perform public.test_refuses(format(push, pc1, 2, m, '[]', '[null]'), 'bad_rows');
  perform public.test_refuses(format(push, pc1, 2, m, '[]', '["/api/board"]'), 'bad_rows');
  perform public.test_refuses(format(push, pc1, 2, m, '[]', '[{}]'), 'bad_rows');
  perform public.test_refuses(format(push, pc1, 2, m, '[{}]', '[]'), 'bad_rows');
  perform public.test_refuses(format(push, pc1, 2, m, '[{"name": "/api/board", "body": "' || m || '"}]', '[]'), 'bad_rows');
  perform public.test_refuses(format(push, pc1, 2, m, '[{"name": "' || public.test_hex('row-1') || '", "body": "?"}]', '[]'), 'bad_rows');
  perform public.test_refuses(format(push, pc1, 2, m, jsonb_build_array(public.test_row('row-1', 28)), '[]'), 'bad_rows');
  perform public.test_refuses(format(push, pc1, 2, m, jsonb_build_array(public.test_row('row-1', 262145)), '[]'), 'bad_rows');
  perform public.test_refuses(format(push, pc1, 2, m, jsonb_build_array(public.test_row('row-1'), public.test_row('row-1')), '[]'), 'bad_rows');
  perform public.test_refuses(
    format(push, pc1, 2, m, (select jsonb_agg(public.test_row('many-' || i)) from generate_series(1, 501) as i), '[]'), 'bad_rows');
  perform public.test_is('refusals change nothing', public.phone_overview(pc1), seen);

  -- A row changed, a row gone, a row new; one name both gone and sent is sent. A number may leave some out.
  perform public.test_is('the second push', public.phone_push(
    pc1, 5, public.test_body('manifest-5', 80),
    jsonb_build_array(jsonb_build_object('name', public.test_hex('row-1'), 'body', public.test_body('changed')), public.test_row('row-3')),
    jsonb_build_array(public.test_hex('row-2'), public.test_hex('row-3'), public.test_hex('never there'))
  ), jsonb_build_object('bytes', 80 + 264 + 264));

  -- A code at the third phone and none at the fourth is proved below.
  perform public.phone_begin(pc1, public.test_hash('code-2'));
end $$;

-- ------------------------------------------------------------------------------------------------------- the phone reads
reset role;
set local role anon;
do $$
declare
  seen jsonb;
begin
  perform set_config('request.jwt.claims', '{"role":"anon"}', true);
  seen := public.phone_manifest(public.test_hex('phone-1'));
  perform public.test_is('the manifest', seen - 'now', jsonb_build_object('state', 'ok', 'number', 5, 'manifest', public.test_body('manifest-5', 80)));
  if (seen ->> 'now')::timestamptz <> now() then
    raise exception 'the server says it is %', seen ->> 'now';
  end if;
  seen := public.phone_parts(public.test_hex('phone-1'), 5, array[public.test_hex('row-1'), public.test_hex('row-2'), public.test_hex('row-3')]);
  perform public.test_is('the state of the parts', seen -> 'state', '"ok"');
  if jsonb_array_length(seen -> 'rows') <> 2
     or not seen -> 'rows' @> jsonb_build_array(jsonb_build_object('name', public.test_hex('row-1'), 'body', public.test_body('changed')))
     or not seen -> 'rows' @> jsonb_build_array(public.test_row('row-3')) then
    raise exception 'the parts are %', seen;
  end if;
  perform public.test_is('no names', public.phone_parts(public.test_hex('phone-1'), 5, '{}'), '{"state": "ok", "rows": []}');
  perform public.test_is('an older number', public.phone_parts(public.test_hex('phone-1'), 1, array[public.test_hex('row-1')]), '{"state": "moved"}');
  perform public.test_refuses(
    format('select public.phone_parts(%L, 5, array_fill(''x''::text, array[51]))', public.test_hex('phone-1')), 'bad_rows');
  perform public.test_refuses(format('select public.phone_parts(%L, 5, null)', public.test_hex('phone-1')), 'bad_rows');

  -- A name with nothing to show, and a very long one.
  perform public.phone_claim(public.test_hex('code-2'), public.test_hash('phone-2'), E'\n\t ');
end $$;

reset role;
set local role authenticated;
do $$
begin
  perform public.test_as('a');
  perform public.phone_begin('10000000-0000-0000-0000-000000000001', public.test_hash('code-3'));
end $$;
reset role;
set local role anon;
do $$
begin
  perform set_config('request.jwt.claims', '{"role":"anon"}', true);
  perform public.phone_claim(public.test_hex('code-3'), public.test_hash('phone-3'), repeat('n', 500));
end $$;

-- ------------------------------------------------------------------------------- three phones, a late code, disconnecting
reset role;
do $$ begin
  -- As a claim eleven minutes ago: the same token no longer gets a yes for a used code.
  update private.phone_devices set since = now() - interval '11 minutes', last_seen = now() - interval '11 minutes'
  where token_hash = decode(public.test_hash('phone-3'), 'hex');
end $$;
set local role authenticated;
do $$
declare
  pc1 constant uuid := '10000000-0000-0000-0000-000000000001';
  phones jsonb;
  second uuid;
begin
  perform public.test_as('a');
  phones := public.phone_overview(pc1) -> 'phones';
  if (select array_agg(p ->> 'name' order by char_length(p ->> 'name')) from jsonb_array_elements(phones) as p)
     is distinct from array['Phone', 'Pixel 9', repeat('n', 60)] then
    raise exception 'the phones are %', phones;
  end if;
  perform public.test_refuses(format('select public.phone_begin(%L, %L)', pc1, public.test_hash('code-4')), 'phone_many');
  select (p ->> 'id')::uuid into second from jsonb_array_elements(phones) as p where p ->> 'name' = 'Phone';
  perform public.test_refuses(format('select public.phone_forget(%L, %L)', '10000000-0000-0000-0000-000000000002', second), 'phone_moved');
  -- Another player who has a copy of their own cannot disconnect it.
  perform public.test_as('b');
  perform public.phone_on('20000000-0000-0000-0000-000000000001', false);
  perform public.test_is('not theirs', public.phone_forget('20000000-0000-0000-0000-000000000001', second), '{"ok": true}');
  perform public.test_as('a');
  perform public.test_is('still three', to_jsonb(jsonb_array_length(public.phone_overview(pc1) -> 'phones')), '3');
  perform public.test_is('forgotten', public.phone_forget(pc1, second), '{"ok": true}');
  perform public.test_is('forgotten again', public.phone_forget(pc1, second), '{"ok": true}');
  perform public.test_is('two left', to_jsonb(jsonb_array_length(public.phone_overview(pc1) -> 'phones')), '2');
  perform public.phone_begin(pc1, public.test_hash('code-late'));
end $$;
reset role;
update private.phone_pairs set until = now() where user_id = '00000000-0000-0000-0000-00000000000a';
set local role anon;
do $$
begin
  perform set_config('request.jwt.claims', '{"role":"anon"}', true);
  perform public.test_refuses(
    format('select public.phone_claim(%L, %L, ''X'')', public.test_hex('code-late'), public.test_hash('phone-4')), 'phone_code');
  perform public.test_refuses(
    format('select public.phone_claim(%L, %L, ''X'')', public.test_hex('code-3'), public.test_hash('phone-3')), 'phone_code');
  perform public.test_is('disconnected by the PC', public.phone_manifest(public.test_hex('phone-2')), '{"state": "gone"}');
  perform public.test_is('disconnected, no parts', public.phone_parts(public.test_hex('phone-2'), 5, '{}'), '{"state": "gone"}');
  perform public.test_is('the third still reads', public.phone_manifest(public.test_hex('phone-3')) -> 'state', '"ok"');
end $$;
reset role;
do $$
begin
  if (select last_seen from private.phone_devices where token_hash = decode(public.test_hash('phone-3'), 'hex')) <> now() then
    raise exception 'the time a phone was last here is not kept';
  end if;
end $$;
set local role anon;
do $$
begin
  perform public.test_is('it leaves', public.phone_leave(public.test_hex('phone-3')), '{"state": "gone"}');
  perform public.test_is('it leaves again', public.phone_leave(public.test_hex('phone-3')), '{"state": "gone"}');
  perform public.test_is('it left', public.phone_manifest(public.test_hex('phone-3')), '{"state": "gone"}');
  perform public.test_is('the first is untouched', public.phone_manifest(public.test_hex('phone-1')) -> 'state', '"ok"');
end $$;

-- ------------------------------------------------------------------------------------------------------------- the limits
reset role;
update private.limits set phone_player_bytes = 1000;
set local role authenticated;
do $$
declare
  pc1 constant uuid := '10000000-0000-0000-0000-000000000001';
  push constant text := 'select public.phone_push(%L, %s, %L, %L, %L)';
  m constant text := public.test_body('manifest', 80);
begin
  perform public.test_as('a');
  -- It holds two rows of 264. A third of 264 fits (872), one of 393 does not (1,001), and does when a row goes for it.
  perform public.test_refuses(format(push, pc1, 6, m, jsonb_build_array(public.test_row('row-4', 193)), '[]'), 'phone_full');
  -- A null among the gone names must not make the count forget the rows that stay.
  perform public.test_refuses(format(push, pc1, 6, m, jsonb_build_array(public.test_row('row-4', 193)), '[null]'), 'bad_rows');
  perform public.test_is('it fits to the byte', public.phone_push(pc1, 6, m, jsonb_build_array(public.test_row('row-4', 192)), '[]'), '{"bytes": 1000}');
  perform public.test_is('room made', public.phone_push(pc1, 7, m, jsonb_build_array(public.test_row('row-5', 192)),
    jsonb_build_array(public.test_hex('row-4'))), '{"bytes": 1000}');
end $$;
reset role;
update private.limits set phone_player_bytes = 4194304, phone_total_bytes = 1;
set local role authenticated;
do $$ begin
  perform public.test_refuses(
    format('select public.phone_push(%L, 8, %L, ''[]'', ''[]'')', '10000000-0000-0000-0000-000000000001', public.test_body('m')), 'phone_full', 'project_full');
end $$;
reset role;
update private.limits set phone_total_bytes = 1000000000000;
update private.phone_log set pushes = 90 where user_id = '00000000-0000-0000-0000-00000000000a';
set local role authenticated;
do $$ begin
  perform public.test_refuses(
    format('select public.phone_push(%L, 8, %L, ''[]'', ''[]'')', '10000000-0000-0000-0000-000000000001', public.test_body('m')), 'phone_busy');
end $$;
reset role;
do $$ begin
  if (select bytes from private.phone_log where user_id = '00000000-0000-0000-0000-00000000000a') <> 4 * 16384 then
    raise exception 'four small pushes are not counted as 16 KiB each';
  end if;
  update private.phone_log set pushes = 4, bytes = 25165824 - 16383 where user_id = '00000000-0000-0000-0000-00000000000a';
end $$;
set local role authenticated;
do $$ begin
  perform public.test_refuses(
    format('select public.phone_push(%L, 8, %L, ''[]'', ''[]'')', '10000000-0000-0000-0000-000000000001', public.test_body('m')), 'phone_busy');
end $$;
reset role;
update private.phone_log set hour = hour - interval '1 hour' where user_id = '00000000-0000-0000-0000-00000000000a';
set local role authenticated;
do $$ begin
  perform public.test_is('a new hour', public.phone_push(
    '10000000-0000-0000-0000-000000000001', 8, public.test_body('m'), '[]', '[]') - 'bytes', '{}');
end $$;
reset role;
do $$ begin
  if (select pushes from private.phone_log where user_id = '00000000-0000-0000-0000-00000000000a') <> 1 then
    raise exception 'a new hour does not start over';
  end if;
end $$;

-- -------------------------------------------------------------------------------- another PC takes over, off, places, 90 days
set local role authenticated;
do $$
declare
  pc1 constant uuid := '10000000-0000-0000-0000-000000000001';
  pc2 constant uuid := '10000000-0000-0000-0000-000000000002';
begin
  perform public.test_as('a');
  perform public.phone_begin(pc1, public.test_hash('code-5'));
  perform public.test_is('seen from the other PC', public.phone_overview(pc2) -> 'copy', '"other"');
  perform public.test_is('off from the other PC', public.phone_off(pc2), '{"ok": true}');
  perform public.test_is('which changes nothing', public.phone_overview(pc1) -> 'copy', '"mine"');
  perform public.test_is('taken over', public.phone_on(pc2, true), '{"ok": true}');
  perform public.test_is('it starts afresh', public.phone_overview(pc2),
    '{"copy": "mine", "number": 0, "sent_at": null, "bytes": 0, "waiting": false, "phones": []}');
  perform public.test_refuses(format('select public.phone_push(%L, 9, %L, ''[]'', ''[]'')', pc1, public.test_body('m')), 'phone_moved');
  perform public.phone_push(pc2, 1, public.test_body('m'), jsonb_build_array(public.test_row('row-1')), '[]');
end $$;
reset role;
set local role anon;
do $$ begin
  perform public.test_is('its phones went', public.phone_manifest(public.test_hex('phone-1')), '{"state": "gone"}');
  perform public.test_refuses(
    format('select public.phone_claim(%L, %L, ''X'')', public.test_hex('code-5'), public.test_hash('phone-5')), 'phone_code');
end $$;
reset role;
update private.limits set phone_seats = 0;
set local role authenticated;
do $$
declare
  pc2 constant uuid := '10000000-0000-0000-0000-000000000002';
begin
  perform public.test_as('a');
  perform public.test_is('a copy keeps its place', public.phone_on(pc2, false), '{"ok": true}');
  perform public.test_is('and its room', public.phone_push(pc2, 2, public.test_body('m'), '[]', '[]') -> 'bytes', '328');
  perform public.test_is('off', public.phone_off(pc2), '{"ok": true}');
  perform public.test_is('off again', public.phone_off(pc2), '{"ok": true}');
  perform public.test_is('nothing is left', public.phone_overview(pc2) -> 'copy', '"none"');
  perform public.test_refuses(format('select public.phone_on(%L, true)', pc2), 'phone_no_place');
end $$;
reset role;
do $$ begin
  if exists (select 1 from private.phone_rows where user_id = '00000000-0000-0000-0000-00000000000a')
     or exists (select 1 from private.phone_devices where user_id = '00000000-0000-0000-0000-00000000000a')
     or exists (select 1 from private.phone_pairs where user_id = '00000000-0000-0000-0000-00000000000a') then
    raise exception 'turning Phone off left something';
  end if;
  update private.limits set phone_seats = 1000000;
  -- b's copy was last renewed 91 days ago: any player's call clears it.
  update private.phone_copies set renewed_at = now() - interval '91 days' where user_id = '00000000-0000-0000-0000-00000000000b';
end $$;
set local role authenticated;
do $$ begin
  perform public.test_as('a');
  perform public.phone_on('10000000-0000-0000-0000-000000000003', false);
end $$;
reset role;
do $$ begin
  if exists (select 1 from private.phone_copies where user_id = '00000000-0000-0000-0000-00000000000b') then
    raise exception 'a copy of 91 days ago is still there';
  end if;
  -- A copy that is pushed to on its 91st day is renewed and not cleared.
  update private.phone_copies set renewed_at = now() - interval '91 days' where user_id = '00000000-0000-0000-0000-00000000000a';
end $$;
set local role authenticated;
do $$ begin
  perform public.phone_push('10000000-0000-0000-0000-000000000003', 1, public.test_body('m'), jsonb_build_array(public.test_row('row-1')), '[]');
  perform public.test_is('renewed', public.phone_overview('10000000-0000-0000-0000-000000000003') -> 'number', '1');
  -- Deleting the account takes the copy, the rows and the hour's count with it.
  perform public.delete_my_account();
end $$;
reset role;

-- ------------------------------------------------------------------------------------------------------- who may do what
do $$
declare
  item text;
  who text;
begin
  if exists (select 1 from private.phone_copies where user_id = '00000000-0000-0000-0000-00000000000a')
     or exists (select 1 from private.phone_rows where user_id = '00000000-0000-0000-0000-00000000000a')
     or exists (select 1 from private.phone_log where user_id = '00000000-0000-0000-0000-00000000000a') then
    raise exception 'deleting the account left something of the copy';
  end if;

  foreach item in array array['phone_copies', 'phone_rows', 'phone_devices', 'phone_pairs', 'phone_log'] loop
    foreach who in array array['anon', 'authenticated', 'service_role'] loop
      if has_table_privilege(who, 'private.' || item, 'select, insert, update, delete, truncate, references, trigger') then
        raise exception '% can reach private.%', who, item;
      end if;
    end loop;
    if not (select relrowsecurity from pg_catalog.pg_class where oid = ('private.' || item)::regclass) then
      raise exception 'private.% has no row level security', item;
    end if;
  end loop;

  -- The player's functions are for a signed-in player alone and the phone's for a phone alone, each as the owner and with no search_path.
  for item, who in
    select f.name, f.may
    from (values
      ('public.phone_on(uuid, boolean)', 'authenticated'), ('public.phone_begin(uuid, text)', 'authenticated'),
      ('public.phone_overview(uuid)', 'authenticated'), ('public.phone_forget(uuid, uuid)', 'authenticated'),
      ('public.phone_off(uuid)', 'authenticated'), ('public.phone_push(uuid, integer, text, jsonb, jsonb)', 'authenticated'),
      ('public.phone_claim(text, text, text)', 'anon'), ('public.phone_manifest(text)', 'anon'),
      ('public.phone_parts(text, integer, text[])', 'anon'), ('public.phone_leave(text)', 'anon'),
      ('private.phone_limits()', 'nobody'), ('private.phone_hash(text)', 'nobody'), ('private.phone_text(bytea)', 'nobody'),
      ('private.phone_held(uuid)', 'nobody'), ('private.phone_purge()', 'nobody'), ('private.phone_own(uuid, uuid)', 'nobody')
    ) as f(name, may)
  loop
    if (select array_agg(r.name order by r.name) from (values ('anon'), ('authenticated'), ('service_role'), ('public')) as r(name)
        where has_function_privilege(r.name, item, 'execute')) is distinct from (case when who <> 'nobody' then array[who] end) then
      raise exception '% can be run by others than %', item, who;
    end if;
    if (select proconfig from pg_catalog.pg_proc where oid = to_regprocedure(item)) is distinct from array['search_path=""'] then
      raise exception '% does not set an empty search_path', item;
    end if;
    if (select prosecdef from pg_catalog.pg_proc where oid = to_regprocedure(item)) <> (who <> 'nobody') then
      raise exception '% runs as the wrong role', item;
    end if;
  end loop;

  -- No phone_ function of the public schema is missing from the list above.
  if (select count(*) from pg_catalog.pg_proc where pronamespace = 'public'::regnamespace and proname like 'phone\_%') <> 10 then
    raise exception 'the public schema has a phone function this file does not know';
  end if;

  if (select array_agg(regexp_replace(column_default, '[^0-9]', '', 'g') order by column_name) from information_schema.columns
      where table_schema = 'private' and table_name = 'limits' and column_name like 'phone\_%')
     is distinct from array['4194304', '60', '100000000'] then
    raise exception 'the defaults of the phone''s limits are not 4194304 bytes, 60 players and 100000000 bytes in all';
  end if;
end $$;

-- The same from the outside: a phone's role cannot run a player's function, nor a signed-in player a phone's.
set local role anon;
do $$ begin
  perform public.test_forbids('select public.phone_overview(gen_random_uuid())');
  perform public.test_forbids('select public.phone_push(gen_random_uuid(), 1, '''', ''[]'', ''[]'')');
  perform public.test_forbids('select * from private.phone_rows');
end $$;
reset role;
set local role authenticated;
do $$ begin
  perform public.test_forbids('select public.phone_manifest('''')');
  perform public.test_forbids('select * from private.phone_devices');
end $$;
reset role;

do $$ begin raise exception 'ALL PASSED'; end $$;
rollback;
