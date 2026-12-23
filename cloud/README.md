# The online project

Guild Board's online features run on one Supabase project. This folder holds what that project is made of:

- `migrations/`: the database, in order.
- `functions/`: the Edge Function behind an invite link.
- `tests/`: proof of every policy, run on the project itself ([`tests/README.md`](tests/README.md)).

The app reaches the project only through `netpolicy.fetch_cloud`, and only after the player signs in with Discord. Row level security decides who can read what.

## What Supabase keeps of a player

Guild Board signs in through a custom provider, `custom:discord`, that asks Discord for the `identify` scope alone, so Discord gives no e-mail address. Supabase's built-in Discord provider always asks for `email` too, which is why it is not used. Supabase keeps the player's Discord ID and name in its Auth tables, `auth.users` and `auth.identities`, where the project's owner sees them in the dashboard.

Discord names a user by `id` and Supabase looks for `sub`, so the provider's userinfo address is the Edge Function in `functions/discord-userinfo/`, which answers with those two fields and keeps nothing.

## Set up a project of your own

A fork for other people needs its own project. It takes about 15 minutes in the browser.

1. **The project.** At [supabase.com/dashboard](https://supabase.com/dashboard), make a new project, in Frankfurt (`eu-central-1`), on the free plan. Its address is `https://<project-ref>.supabase.co`. Copy its publishable key, which starts `sb_publishable_`.
2. **Discord.** At [discord.com/developers/applications](https://discord.com/developers/applications), New Application. Under OAuth2, Add Redirect: `https://<project-ref>.supabase.co/auth/v1/callback`, then Save Changes. Copy the Client ID. Reset Secret, then copy the Client Secret.
3. **The function.** Under Edge Functions, deploy `functions/discord-userinfo/index.ts` as `discord-userinfo`, then turn its JWT verification off: what reaches it is Discord's token, not one of the project's.
4. **Providers.** In the project, under Authentication, Sign In / Providers, leave the built-in Discord off. Add a new provider by manual configuration: identifier `discord`, which makes it `custom:discord`; Authorization URL `https://discord.com/oauth2/authorize`; Token URL `https://discord.com/api/oauth2/token`; Userinfo URL `https://<project-ref>.supabase.co/functions/v1/discord-userinfo`; the two values from Discord; Scopes `identify`; Allow users without email on. Open Email, turn it off, Save. On the same page, keep Allow anonymous sign-ins off: `ensure_profile` refuses an anonymous session anyway, so it would only make users with no profile.
5. **Addresses.** In the project, under Authentication, URL Configuration, set Site URL to `http://127.0.0.1` and Save. Add a Redirect URL: `http://127.0.0.1:*/auth/callback/*`.
6. **The database.** Apply the files in `migrations/` in order, `0001` first, each once, as `postgres`: with the Supabase tools, or in the project's SQL editor.
7. **The invite link.** Deploy `functions/invite` with `verify_jwt` off. A link is opened by a browser, which has no session to show.
8. **The two constants.** Put the project's host in `CLOUD_HOST` in `src/guildboard/netpolicy.py`, and its publishable key in `CLOUD_KEY` in `src/guildboard/cloud/__init__.py`. They are constants and not settings, because a settings file that could redirect the session would be a hole.
9. **Pin the host.** Put the same host in `test_the_only_addresses_outside_hoyoverse_are_the_list_the_updates_the_cloud_and_the_public_pictures`, in `tests/test_handsoff.py`.

Then run every file in `tests/` on the project.

The publishable key is public by design. The secret key and the database password never go into the app, the repository, a log or a chat, and Guild Board needs neither of them.

## A project that sleeps

A free project that goes a week without use is paused, and every request then fails. Guild Board treats that as being offline: everything local keeps working, and nothing queued is lost. A day's use keeps a project awake.

To wake one, open it at [supabase.com/dashboard](https://supabase.com/dashboard) and press Restore project.

## A project that goes read-only

A free project goes read-only when its database passes 500 MB. Reads go on working and every write is refused, so Guild Board keeps what it has queued and tries again every few minutes. `sync_push` limits how many players hold a copy (300 places), what a player holds (4 MiB and 20,000 rows) and what they write in an hour (16 MiB), and takes no more rows from anyone once `sync_rows` takes 350 MB of the disk (the next two sections). A flood of requests could still get there through `shared_stats`, and rows that were overwritten keep their space in the file: autovacuum lets later writes reuse it, and only a full vacuum gives it back.

To bring the size down, run these in the project's SQL Editor, one at a time. Each `vacuum full` locks its table while it runs.

```sql
set session characteristics as transaction read write;
vacuum full public.sync_rows;
vacuum full public.shared_stats;
set default_transaction_read_only = 'off';
```

## The project's total

Once `sync_rows` takes 350 MB on the disk, its indexes and the room of dead rows included, `sync_push` refuses every player's rows with `sync_full`, so that the rest of the 500 MB stays for everything else. The refusal's detail, `project_full`, tells it from an account that holds all it can. Guild Board keeps the changes on each PC, as it does for a full account, and sends them once there is room again. Once reached, the total stays reached until a `vacuum full` (above) gives back the room of dead rows, or the total is raised.

The total is a row of `private.limits`, which only the project's owner can change. On a paid plan it can be raised in the SQL Editor:

```sql
update private.limits set sync_total_bytes = 2000000000;
```

## The places

The copy of a player's data is limited by a number of places, `sync_seats` in `private.limits`, 300 to begin with. A place is held by an account that has any row in `sync_rows`. Past the limit, the first `sync_push` of an account with no rows is refused with `sync_seats_full`, and Guild Board tells the player that all the places are taken and that their data stays on their PC. An account that holds rows always keeps its place, and deleting the account (Delete my online data) frees it. Friends and stats are not limited by the places: they are small rows that every signed-in player has.

Two first calls at the limit can both find a place free and both be let in, so the places can pass the limit by a few. That is accepted, as a lock across the project would make every first call wait for every other.

The limits are one row of `private.limits`, which only the project's owner can change, in the SQL Editor, with no migration. Guild Board reads them each time, and shows each player how much room they use in Settings (`sync_usage`).

| Column | What it limits | Starts at |
| --- | --- | --- |
| `sync_seats` | the accounts that hold a copy | 300 |
| `player_rows` | the rows one account holds | 20,000 |
| `player_bytes` | the bytes one account holds, counted as `private.sync_held` counts them | 4,194,304 (4 MiB) |
| `sync_total_bytes` | what `sync_rows` takes on the disk, all accounts together (the previous section) | 350,000,000 |
| `phone_seats` | the players with a copy for their phones (the next section) | 60 |
| `phone_player_bytes` | the bytes one such copy holds, sealed | 4,194,304 (4 MiB) |
| `phone_total_bytes` | what `private.phone_rows` takes on the disk, all players together | 100,000,000 |
| `results_top_dps` | the strongest team a result may name (the results section) | 30,000,000 |
| `results_player_teams` | the teams one player has a result of | 200 |
| `results_total_bytes` | what `private.results` takes on the disk, all players together | 100,000,000 |

```sql
update private.limits set sync_seats = 500;
update private.limits set player_rows = 10000, player_bytes = 2097152;
```

A weekly look, read only: the places and bytes used, next to their limits, and what `sync_rows` takes on the disk.

```sql
select
  count(*) as places_used,
  (select sync_seats from private.limits) as places_limit,
  coalesce(sum(h.bytes_held), 0) as bytes_used,
  pg_total_relation_size('public.sync_rows') as sync_rows_on_disk,
  (select sync_total_bytes from private.limits) as disk_limit
from (select distinct user_id from public.sync_rows) as holders
cross join lateral private.sync_held(holders.user_id) as h;
```

## The phone's copy

A player who turns Phone on has a copy of what their pages show in four tables of the `private` schema (`0006_phone.sql`), for the phone app. Their PC seals each row before it leaves, with a key that only the PC and the phones have, and names it by a keyed hash. So the project's owner can see that a player has a copy, how large it is, when it was sent, and the model names of their phones, and nothing of what is in it.

A phone has no account. It asks with 32 random bytes of its own, of which the table keeps the SHA-256, and it got its place with a code from the PC's screen, good for ten minutes and once. The four functions a phone calls (`phone_claim`, `phone_manifest`, `phone_parts`, `phone_leave`) are therefore open to anyone, and each finds one row by such a hash or nothing.

A copy that no PC has renewed for 90 days is deleted by the next push or turning on of any player. `phone_rows` is written over and over, so its dead rows count towards `phone_total_bytes` until autovacuum clears them for reuse. If pushes are refused with `phone_full` and the detail `project_full` while the copies are small, `vacuum full private.phone_rows;` gives the room back.

## The results and their rankings

A player who turns sharing on sends their best result of each team of the map's DPS test (`0007_rankings.sql`): its numbers and what HoYoLAB had for its characters. The six tables are in the `private` schema with no policy, so a player reaches them only through `results_sharing`, `results_put`, `results_drop`, `results_teams` and `results_team`. A player has at most two results of a team, the best with a right check and the best without one. A player reads their own results, those of friends who share with friends, and those shared with everyone whose check was right. No answer holds a user ID or a UID.

**Before `0007` is applied**, read the names of the sign-in providers, which changes nothing:

```sql
select provider, count(*) from auth.identities group by 1;
```

The Discord one must be `custom:discord`, as in `private.result_identities`: a block goes by it, and by the user ID alone where no identity has that name.

The server cannot see the game. It refuses numbers that are out of range or out of step with each other, checks the map's 16 digits, and lets one check count for one account. The 16 digits are what stands against invented numbers; the limit of 5 wrong checks a day is a help and no more, as a new account starts its own count. A player's constellations, weapon and "Stats match" are what their PC says, and a changed game has a right check for a false result. The three commands below are for those cases.

### The key of the check

The map's Report page can carry 16 digits made with a key that only the map's server graph and this database hold (`tools/report-check/`). Until a key is in, every result is kept as not checked, and so only friends see it.

1. On your own PC, run `node tools/report-check/make-key.mjs`. It writes `report-check-key.json` (for the map) and `report-check-key.sql` into `.guildboard` in your home folder, and prints neither.
2. Open `report-check-key.sql`, paste its one statement into the project's SQL editor and run it. Do not send it through a chat, a tool or a file of the repository.

A new key is a new row, and both count while both are in force. To end one, for a leaked key or an old map: `update private.report_keys set until_at = now() where id = 1;`. A check accepted before stays accepted. A check comes with its date: the day of the result must be within a day of its minute.

### Taking a result down

In the SQL editor, by the name and tag the ranking shows:

```sql
select private.results_remove('Name', '1234', '10000046-10000089');  -- one team's results, which can't be sent again
select private.results_block('Name', '1234');                        -- all their results, and every one they send from now
select private.results_unblock('Name', '1234');
```

A block is kept by the Discord account (its SHA-256, in `private.result_blocks`), so deleting the online account and signing in again does not lift it. A removed result's check is refused under any day. The same Discord account signed in again may send its other checked results again.

The team is in `select team, dps, extra, checked, received_at from private.results where user_id = private.results_player('Name', '1234');`.

### When the room is full

`results_total_bytes` counts what `private.results` takes on the disk: its indexes and the room of dead rows too, not the live rows alone. Once it is reached, a result of a team or a class a player does not hold yet is refused with `too_many`; a better one of a row they hold is still written. Autovacuum lets later writes reuse dead rows' room but does not shrink the file. To give the room back, or to raise the limit:

```sql
vacuum full private.results;  -- locks the table while it runs
update private.limits set results_total_bytes = 200000000;
```

### Undoing 0007

By hand, in the SQL editor. It throws away every shared result, block, removal, used check and the check's key; `0001` to `0006` stay as they were.

```sql
drop function public.results_sharing(boolean, boolean);
drop function public.results_put(jsonb);
drop function public.results_drop(text);
drop function public.results_teams(text, integer, boolean);
drop function public.results_team(text, text, integer, boolean);
drop function private.results_block(text, text);
drop function private.results_unblock(text, text);
drop function private.results_remove(text, text, text);
drop function private.results_player(text, text);
drop function private.results_reader(text);
drop function private.results_circle(uuid);
drop function private.result_characters(jsonb);
drop function private.result_fits(jsonb, integer, date);
drop function private.result_id(jsonb);
drop function private.is_build(jsonb);
drop function private.is_name(jsonb);
drop function private.has_keys(jsonb, text[]);
drop function private.is_whole(jsonb, bigint, bigint);
drop function private.result_identities(uuid);
drop function private.results_limits();
drop function private.report_check(integer[], integer[], integer, integer);
drop function private.report_words(jsonb);
drop table private.results, private.result_sharing, private.result_blocks, private.removed_results, private.used_checks, private.report_keys;
alter table private.limits
  drop constraint limits_results_fit,
  drop column results_top_dps,
  drop column results_player_teams,
  drop column results_total_bytes;
```

### What a client can repeat for free

`results_put` answers `kept`, `unchecked`, `lower`, `lower_unchecked` or `wrong_check`. It takes 60 results an hour and 5 wrong checks a day from one player. A call that ends in a refusal is undone as a whole, its own count with it, so a client of its own can repeat `bad_result`, `not_sharing`, `result_taken`, `results_blocked` and `too_many` without a limit. Such a call writes nothing that stays and tells nothing about a check's digits; it costs the database some milliseconds of its time (about 1 to 11 ms on a local test, the most for a body of 1 MB). A wrong check is `results_put`'s answer and not a refusal, so that it is counted. Reading the rankings has no limit of its own, as reading friends has none.

## Many players

Sign-ups stay open: anyone with a Discord account can sign in to the project that Guild Board names, and the limits above carry the load. 300 players of the real player's size take about 225 MB, within the total of 350 MB; about 80 who each fill their 4 MiB reach the total first, and then sync waits for everyone (the project's total, above). Past the places, newcomers still sign in and have friends and stats, and wait for a place. A Guild Board given to many people needs the paid plan, or each group of friends running a fork on a project of its own (Set up a project of your own).
