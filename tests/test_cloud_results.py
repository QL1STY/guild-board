"""The online rankings' core (the plan of the Results page, part 2, Q4): what goes up and when, what is taken down, what is
said when that cannot be done, and what is made of the server's answers. The server is a stand-in by Q2's contract."""
import asyncio
import hashlib
import json
import time

import pytest
from fastapi.testclient import TestClient

from cloud_fakes import USER_ID, FakeCloud, answer
from guildboard import core as core_module
from guildboard.api.app import create_app
from guildboard.cloud.models import OnlineRefused
from guildboard.cloud.session import CloudSession, CloudStore
from guildboard.config import AppPaths
from guildboard.core import Core
from support import AccountSource, FakeSleep
from test_api_results import PORT, BASE, TEAM, builds, report

TEAM_KEY = "-".join(str(ident) for ident in TEAM)
PROFILE_ROW = {
    "name": "Nova", "discriminator": "5120", "uid": None, "ar": None, "picture_url": None, "find_by_uid": False, "pins": [],
    "sharing": [],
}
MINUTE, CHECK = 29867442, "4825260363229385"
SHARING, PUT, DROP = "results_sharing", "results_put", "results_drop"


class Server(FakeCloud):
    """The rankings' functions as Q2 has them: one row a team, the better kept. `fails` holds outcomes for a function's next
    calls, in place of what it would do."""

    def __init__(self) -> None:
        super().__init__({
            ("GET", "/rest/v1/profiles"): answer(200, [PROFILE_ROW]),
            ("POST", "/rest/v1/rpc/friends_overview"): answer(200, {"friends": [], "incoming": [], "outgoing": []}),
        })
        self.rows: dict[tuple[str, bool], dict] = {}  # one of each class: with a check, and without
        self.switches = (False, False)
        self.calls: list[tuple[str, dict]] = []
        self.fails: dict[str, list] = {}
        self.answers_to: dict[str, object] = {}  # results_teams and results_team
        self.delay = 0.0

    def __call__(self, path, *, method="GET", headers=None, body=None, timeout=20.0, max_bytes=4_000_000):
        name = path.removeprefix("/rest/v1/rpc/")
        if not name.startswith("results_"):
            return super().__call__(path, method=method, headers=headers, body=body)
        args = json.loads(body)
        self.calls.append((name, args))
        self.requests.append((method, path, dict(headers or {}), body))
        time.sleep(self.delay)
        if self.fails.get(name):
            outcome = self.fails[name].pop(0)
            if isinstance(outcome, BaseException):
                raise outcome
            status, said = outcome
            return status, json.dumps(said).encode()
        said = None
        if name == SHARING:
            self.switches = tuple(was if to is None else to for was, to in zip(self.switches, (args["p_friends"], args["p_everyone"])))
            if not any(self.switches):
                self.rows.clear()
        elif name == PUT:
            result = args["p_result"]
            key = (result["team"], result["check"] is not None and result["minute"] is not None)
            held = self.rows.get(key)
            if held is not None and held["dps"] > result["dps"]:
                said = "lower"
            else:
                self.rows[key] = result
                said = "kept"
        elif name == DROP:
            self.rows = {key: row for key, row in self.rows.items() if key[0] != args["p_team"]}
        else:
            said = self.answers_to.get(name, {"teams": []} if name == "results_teams" else {})
        return 200, b"" if said is None else json.dumps(said).encode()

    def names(self) -> list[str]:
        return [name for name, _ in self.calls]

    def held(self) -> list[int]:
        return sorted(row["dps"] for row in self.rows.values())


def refused(code: str, status: int = 400):
    return status, {"message": code, "code": "P0001"}


def signed_in(paths, clock, user: str = USER_ID) -> None:
    CloudStore(paths.cloud_path).save(
        CloudSession("ACCESS-0123456789", "REFRESH-0123456789", clock.now().timestamp() + 10**7, user, "Nova", "5120")
    )


@pytest.fixture
def server():
    return Server()


@pytest.fixture
def paths(tmp_path):
    paths = AppPaths(tmp_path / "data")
    paths.ensure()
    return paths


@pytest.fixture
def core(paths, clock, server):
    signed_in(paths, clock)
    core = Core(paths, demo=False, clock=clock, source=AccountSource(), sleep=FakeSleep(clock), process_lister=lambda: set(),
                cloud_fetch=server, open_browser=lambda address: None)
    builds(core)
    yield core
    core.store.close()


async def share(core, friends=True, everyone=True) -> None:
    await core.change_settings({"results_share_friends": friends, "results_share_everyone": everyone})
    await core.online.results_turn()


async def keep(core, dps, **changes) -> str:
    core.keep_result(report(dps, **changes))
    await core.online.results_turn()
    return next(row.id for row in core.store.map_results() if row.dps == dps)


def why(core) -> list[dict]:
    return core.results_model()["sharing"]["refused"]


# ---------------------------------------------------------------------------------------------- what goes up


async def test_with_both_switches_off_nothing_of_a_result_leaves_the_pc(core, server):
    await keep(core, 10000)
    await core.online.results_turn()
    await core.online.turn()
    assert server.calls == []
    assert not any("results" in path for _, path, _, _ in server.requests)


async def test_what_goes_up_is_q1s_fields_and_no_more(core, server):
    core.keep_result(report(10000, minute=29867442, check="4825260363229385"))
    await share(core)
    assert server.calls[0] == (SHARING, {"p_friends": True, "p_everyone": True})
    (name, args), = server.calls[1:]
    row = core.store.map_results()[0]
    card = {
        "damage": 300000, "biggest_hit": 500, "crits": 5, "hits": 10, "crit_rate10": 794, "crit_dmg10": 1765, "atk": 2000,
        "max_hp": 20000, "recharge10": 1227,
    }
    builds_of = {c["id"]: c["build"] for c in row.characters}
    assert name == PUT and set(args) == {"p_result"}
    assert args["p_result"] == {
        "id": row.id, "team": TEAM_KEY, "day": "2026-12-19", "minute": 29867442, "check": "4825260363229385", "mode": 1,
        "window": 60, "targets": 1, "whole": True, "seconds10": 600, "damage": 600000, "dps": 10000,
        "characters": [{"id": ident, **card, "build": builds_of[ident]} for ident in sorted(TEAM)],
    }
    assert set(builds_of[TEAM[0]]) == {"constellation", "level", "rarity", "matched", "weapon", "sets"}
    await core.online.results_turn()
    assert server.names() == [SHARING, PUT]  # nothing has changed: nothing goes


async def test_a_better_result_goes_up_and_a_lower_one_does_not(core, server):
    await share(core)
    await keep(core, 10000)
    await keep(core, 12000)
    await keep(core, 11000)
    assert server.names() == [SHARING, PUT, PUT] and server.held() == [12000]


async def test_a_hidden_best_leaves_the_server_for_the_next_one(core, server):
    await share(core)
    await keep(core, 10000)
    best = await keep(core, 12000)
    core.hide_result(best, True)
    await core.online.results_turn()
    assert server.names()[-2:] == [DROP, PUT] and server.held() == [10000]
    core.hide_result(best, False)
    await core.online.results_turn()
    assert server.held() == [12000]


async def test_a_drop_that_fails_puts_nothing_and_the_next_turn_does_both(core, server, clock):
    await share(core)
    await keep(core, 10000)
    best = await keep(core, 12000)
    server.fails[DROP] = [OSError("away")]
    core.hide_result(best, True)
    await core.online.results_turn()
    assert server.names()[-1] == DROP and server.held() == [12000]
    assert core.results_model()["sharing"]["state"] == "on"
    clock.advance(minutes=6)
    await core.online.results_turn()
    assert server.names()[-2:] == [DROP, PUT] and server.held() == [10000]


async def test_a_team_with_no_result_left_is_taken_down(core, server):
    await share(core)
    ident = await keep(core, 10000)
    core.remove_result(ident)
    await core.online.results_turn()
    assert server.names()[-1] == DROP and server.rows == {}


async def test_only_a_result_that_counts_is_shown_and_has_its_builds_goes_up(core, server):
    core.keep_result(report(20000, window=30))
    core.keep_result(report(21000))
    core.hide_result(next(row.id for row in core.store.map_results() if row.dps == 21000), True)
    await share(core)
    assert server.names() == [SHARING]
    core.store.set_latest_doc("characters", core.clock.now(), {"builds": None})
    await keep(core, 9000)
    assert server.names() == [SHARING]  # no build: it cannot go


@pytest.mark.parametrize("said", [(200, "wrong_check"), refused("wrong_check"), refused("bad_result"), refused("result_taken"),
                                  refused("results_blocked")])
async def test_a_refused_result_is_said_and_not_tried_again_until_it_changes(core, server, said):
    server.fails[PUT] = [said]
    await share(core)
    ident = await keep(core, 10000)
    await core.online.results_turn()
    assert server.names() == [SHARING, PUT]
    (entry,) = why(core)
    assert entry["id"] == ident and entry["why"].endswith(".") and "_" not in entry["why"]
    core.hide_result(ident, True)
    await core.online.results_turn()
    core.hide_result(ident, False)
    await core.online.results_turn()
    # Nothing is known to be up for the team, so it is taken down too, in case the server holds more than this PC knows.
    assert server.names() == [SHARING, PUT, DROP, PUT] and why(core) == []


async def test_too_many_waits_an_hour_and_marks_nothing(core, server, clock):
    server.fails[PUT] = [refused("too_many")]
    await share(core)
    await keep(core, 10000)
    clock.advance(minutes=59)
    await core.online.results_turn()
    assert server.names() == [SHARING, PUT] and why(core) == []
    clock.advance(minutes=2)
    await core.online.results_turn()
    assert server.held() == [10000]


async def test_what_was_turned_off_on_another_pc_goes_off_here_and_is_never_turned_on_again(core, server):
    await share(core, friends=True)
    server.fails[PUT] = [refused("not_sharing")]
    await keep(core, 10000)
    assert (core.settings.results_share_friends, core.settings.results_share_everyone) == (False, False)
    assert core.results_model()["sharing"]["state"] == "off"
    asked = len(server.calls)
    await keep(core, 11000)
    assert len(server.calls) == asked and server.held() == []


async def test_a_best_without_a_check_goes_up_only_for_friends(core, server):
    await share(core, friends=False)  # with everyone alone, whose ranking takes no result without a check
    await keep(core, 10000)
    await keep(core, 9000, check=CHECK, minute=MINUTE)
    assert server.held() == [9000]
    await share(core, friends=True)
    assert server.held() == [9000, 10000]
    await share(core, friends=False)
    assert server.held() == [9000]


async def test_a_result_read_again_with_its_check_goes_up_again_with_it(core, server):
    await share(core, friends=True)
    ident = await keep(core, 10000)
    assert [key[1] for key in server.rows] == [False]
    server.rows.clear()  # the server moves the row to the other class by its id
    said = core.keep_result(report(10000, check=CHECK, minute=MINUTE))
    assert said["outcome"] == "known"
    await core.online.results_turn()
    assert [key[1] for key in server.rows] == [True] and core.store.map_result(ident).check_digits == CHECK


async def test_a_result_whose_new_check_is_refused_leaves_the_server(core, server):
    await share(core)
    ident = await keep(core, 10000)
    server.fails[PUT] = [(200, "wrong_check")]
    core.keep_result(report(10000, check=CHECK, minute=MINUTE))
    await core.online.results_turn()
    assert server.held() == [] and [one["id"] for one in why(core)] == [ident]


async def test_a_put_refused_after_one_that_was_never_answered_leaves_nothing_behind(core, server, clock):
    await share(core)
    real = server.__class__.__call__

    def lost(self, path, **kwargs):
        answered = real(self, path, **kwargs)
        if path.endswith(PUT):
            raise OSError("the answer never came")
        return answered

    server.__class__.__call__ = lost
    try:
        ident = await keep(core, 10000)
    finally:
        server.__class__.__call__ = real
    assert server.held() == [10000]
    server.fails[PUT] = [refused("too_many")]
    clock.advance(minutes=10)
    await core.online.results_turn()  # taken down first, and then refused
    assert server.held() == []
    core.hide_result(ident, True)
    clock.advance(minutes=70)
    await core.online.results_turn()
    assert server.held() == []


async def test_what_another_pc_hid_before_a_sign_out_is_taken_down_at_the_next_sign_in(core, server, paths, clock):
    await share(core)
    ident = await keep(core, 10000)
    core.store.set_map_result_hidden(ident, True)  # as a row that sync brought: no press here
    server.answers[("POST", "/auth/v1/logout")] = answer(204)
    await core.online.sign_out()
    assert server.held() == [10000]
    signed_in(paths, clock)
    core.online._store.save(CloudStore(paths.cloud_path).load())
    await core.online.results_turn()
    assert server.held() == []


async def test_a_result_hidden_under_another_account_is_taken_down_in_the_first_ones(core, server):
    await share(core)
    ident = await keep(core, 10000)
    results = core.online._results
    other = "11111111-1111-1111-1111-111111111111"
    results.forget()
    await results.tell(other, True, True)  # another account signs in here and shares as well
    core.hide_result(ident, True)
    assert set(results._all()) == {USER_ID, other} and all(TEAM_KEY in one["down"] for one in results._all().values())
    results.forget()
    await results.reconcile(USER_ID)
    assert server.held() == [] and results._of(USER_ID)["down"] == {} and set(results._of(other)["down"]) == {TEAM_KEY}


async def test_a_result_the_server_kept_without_our_hearing_of_it_is_taken_down_when_hidden(core, server):
    await share(core)
    await keep(core, 9000)
    real = server.__class__.__call__

    def lost(self, path, **kwargs):
        answered = real(self, path, **kwargs)
        if path.endswith(PUT):
            raise OSError("the answer never came")
        return answered

    server.__class__.__call__ = lost
    try:
        ident = await keep(core, 10000)
    finally:
        server.__class__.__call__ = real
    assert server.held() == [10000]
    core.hide_result(ident, True)
    core.clock.advance(minutes=10)
    await core.online.results_turn()
    assert server.held() == [9000]


async def test_a_result_sent_with_an_answer_that_cannot_be_read_is_taken_down_when_hidden(core, server, clock):
    await share(core)
    server.fails[PUT] = [(200, {"what": 1})]
    ident = await keep(core, 10000)
    core.hide_result(ident, True)
    clock.advance(minutes=10)
    await core.online.results_turn()
    assert server.names()[-1] == DROP


async def test_what_one_account_shares_is_not_forgotten_through_another(core, server):
    await share(core)
    results = core.online._results
    assert results.turned_off_elsewhere("11111111-1111-1111-1111-111111111111") is False
    assert results.told(USER_ID) == (True, True) and core.settings.results_share_everyone is True


OTHER = "11111111-1111-1111-1111-111111111111"


async def test_switches_turned_off_under_another_account_go_to_the_first_at_its_next_sign_in(core, server):
    await share(core)
    await keep(core, 10000)
    results = core.online._results
    results.forget()
    await results.tell(OTHER, True, True)
    await results.tell(OTHER, False, False)  # the player turned both off while the other account was signed in
    core.update_settings({"results_share_friends": False, "results_share_everyone": False})
    server.switches = (True, True)  # the first account's own, on the server
    assert results.has_work(USER_ID) and not results.has_work(OTHER)
    await core.online.results_turn()
    assert server.calls[-1] == (SHARING, {"p_friends": False, "p_everyone": False}) and server.held() == []
    assert not results.has_work(USER_ID)


async def test_a_deleted_account_leaves_what_is_to_be_taken_down_in_another(core, server):
    await share(core)
    ident = await keep(core, 10000)
    results = core.online._results
    results.forget()
    await results.tell(OTHER, True, True)
    core.hide_result(ident, True)
    results.forget_account(OTHER)
    assert set(results._all()) == {USER_ID} and TEAM_KEY in results._of(USER_ID)["down"]


async def test_a_result_hidden_while_it_is_being_sent_is_taken_down(core, server):
    await share(core)
    results = core.online._results
    rpc, seen = results._rpc, []

    async def hides_meanwhile(name, args):
        answered = await rpc(name, args)
        if name == PUT and not seen:
            seen.append(args["p_result"]["id"])
            core.hide_result(seen[0], True)
        return answered

    results._rpc = hides_meanwhile
    core.keep_result(report(10000))
    await core.online.results_turn()
    assert seen and server.held() == [] and server.names()[-1] == DROP
    assert results._of(USER_ID)["down"] == {} and results._of(USER_ID)["up"] == {}


async def test_a_refused_best_leaves_the_next_one_standing(core, server):
    await share(core)
    await keep(core, 11000, check=CHECK, minute=MINUTE)
    await keep(core, 12000)
    server.fails[PUT] = [(200, "wrong_check")]
    ident = await keep(core, 15000, check=CHECK[::-1], minute=MINUTE)
    assert server.held() == [11000, 12000] and [one["id"] for one in why(core)] == [ident]


async def test_a_check_the_server_did_not_take_keeps_no_fresh_one_out(core, server):
    await share(core)
    server.fails[PUT] = [(200, "unchecked")]  # more than a day old: held with those that have none
    old = await keep(core, 12000, check=CHECK, minute=MINUTE)
    assert core.results_model()["sharing"]["unchecked"] == [old] and why(core) == []
    await keep(core, 11000, check=CHECK[::-1], minute=MINUTE + 3000)
    assert server.held() == [11000] and [name for name in server.names()] == [SHARING, PUT, PUT]


async def test_a_check_not_taken_under_a_better_result_without_one_is_not_tried_again(core, server):
    await share(core)
    await keep(core, 12000)
    server.fails[PUT] = [(200, "lower_unchecked")]
    old = await keep(core, 11000, check=CHECK, minute=MINUTE)
    asked = len(server.calls)
    await core.online.results_turn()
    assert len(server.calls) == asked and core.results_model()["sharing"]["unchecked"] == [old]
    await keep(core, 10000, check=CHECK[::-1], minute=MINUTE + 3000)
    assert server.held() == [10000, 12000]


async def test_a_switch_is_sent_alone_so_that_it_undoes_nothing_of_another_pcs(core, server):
    await share(core)
    server.switches = (True, False)  # another PC turned Everyone off, and this one has not noticed
    await core.change_settings({"results_share_friends": False})
    assert server.calls[-1] == (SHARING, {"p_friends": False, "p_everyone": None}) and server.switches == (False, False)


async def test_a_switch_that_is_off_here_is_said_to_be_off(core, server):
    server.switches = (False, True)  # another PC shares with everyone; this one shows it as off
    await share(core, everyone=False)
    assert server.calls[0] == (SHARING, {"p_friends": True, "p_everyone": False}) and server.switches == (True, False)


@pytest.mark.parametrize("held", ["[]", "nonsense", '{"x": 1}', '{"%s": {"up": {"t": 5}, "down": [], "friends": 1}}' % USER_ID])
async def test_a_record_of_another_form_is_read_as_none(core, server, held):
    core.store.set_meta("results_online", held)
    await share(core)
    await keep(core, 10000)
    assert server.held() == [10000]


async def test_a_server_without_the_functions_loses_nothing_and_shows_no_error(core, server, clock):
    missing = (404, {"code": "PGRST202", "message": "Could not find the function public.results_sharing in the schema cache"})
    server.fails[SHARING] = [missing]
    server.fails["results_teams"] = [missing]
    await share(core)
    ident = await keep(core, 10000)
    assert server.names() == [SHARING] and why(core) == []
    assert await core.online.results_ranking("everyone", None) == {"state": "offline", "teams": []}
    assert [row.id for row in core.store.map_results()] == [ident]
    clock.advance(minutes=6)
    await core.online.results_turn()
    assert server.held() == [10000]


async def test_another_game_accounts_results_do_not_go_up(core, server):
    server.answers[("GET", "/rest/v1/profiles")] = answer(200, [{**PROFILE_ROW, "uid": 800000001}])
    core.store.set_meta("account_uid", "700000001")
    await share(core)
    await keep(core, 10000)
    assert server.names() == [SHARING]


CHECKED = {"minute": 29867442, "check": "4825260363229385"}


async def test_a_lower_result_with_a_check_goes_up_beside_a_best_without(core, server):
    await share(core)
    await keep(core, 12000)
    await keep(core, 10000, **CHECKED)
    assert server.names() == [SHARING, PUT, PUT] and server.held() == [10000, 12000]
    await keep(core, 9000, **CHECKED)
    await core.online.results_turn()
    assert server.names() == [SHARING, PUT, PUT]


async def test_after_a_drop_both_that_should_be_there_are_put(core, server):
    await share(core)
    await keep(core, 9000, **CHECKED)
    await keep(core, 10000, **CHECKED)
    await keep(core, 11000)
    best = await keep(core, 12000)
    assert server.held() == [10000, 12000]
    core.hide_result(best, True)
    await core.online.results_turn()
    assert server.names()[-3:] == [DROP, PUT, PUT] and server.held() == [10000, 11000]


async def test_a_checked_best_leaves_no_old_one_without_a_check(core, server):
    await share(core)
    await keep(core, 10000)
    await keep(core, 12000, **CHECKED)
    assert server.names()[-2:] == [DROP, PUT] and server.held() == [12000]


@pytest.mark.parametrize("day", ["2026-12-19", None])
async def test_the_id_is_the_one_the_server_works_out(core, server, day):
    # 0007's private.result_id: concat_ws over the day (an unread one an empty string), window, targets, damage, dps and
    # each character's id and damage by id.
    await share(core)
    core.keep_result(report(10000, day=day))
    await core.online.results_turn()
    sent = server.calls[-1][1]["p_result"]
    cards = ",".join(f"{c['id']}:{c['damage']}" for c in sorted(sent["characters"], key=lambda c: c["id"]))
    text = "|".join([sent["day"] or "", str(sent["window"]), str(sent["targets"]), str(sent["damage"]), str(sent["dps"]), cards])
    assert sent["id"] == hashlib.sha256(text.encode()).hexdigest()[:32]


async def test_a_read_that_says_not_sharing_turns_that_switch_off_here_and_no_other(core, server):
    await share(core, friends=True)
    server.fails["results_teams"] = [refused("not_sharing")]
    assert (await core.online.results_ranking("everyone", None))["state"] == "not_sharing"
    assert (core.settings.results_share_friends, core.settings.results_share_everyone) == (True, False)
    assert server.names().count(SHARING) == 1  # nothing was turned on again


# ---------------------------------------------------------------------------------------------- the switches


def client_of(core) -> TestClient:
    client = TestClient(create_app(core, PORT), base_url=BASE)
    client.get("/launch", params={"k": core.launch_secret}, follow_redirects=False)
    return client


def test_a_switch_turned_off_goes_at_once(core, server):
    client = client_of(core)
    assert client.put("/api/settings", json={"results_share_friends": True, "results_share_everyone": True}).status_code == 200
    core.keep_result(report(10000))
    asyncio.run(core.online.results_turn())
    assert server.held() == [10000]
    assert client.put("/api/settings", json={"results_share_everyone": False}).status_code == 200
    assert server.calls[-1] == (SHARING, {"p_friends": None, "p_everyone": False}) and server.held() == [10000]
    assert client.put("/api/settings", json={"results_share_friends": False}).status_code == 200
    assert server.calls[-1] == (SHARING, {"p_friends": False, "p_everyone": False}) and server.rows == {}
    assert core.store.meta("results_online") is None


async def test_a_switch_that_cannot_be_turned_off_stays_on_and_says_so(core, server, clock):
    await share(core)
    server.fails[SHARING] = [OSError("away")]
    with pytest.raises(OnlineRefused) as raised:
        await core.change_settings({"results_share_everyone": False, "notifications": False})
    assert raised.value.status == 503 and "not taken down" in raised.value.sentence
    assert core.settings.results_share_everyone is True and core.settings.notifications is True


def test_the_refusal_of_a_switch_is_the_routes_answer(core, server):
    client = client_of(core)
    client.put("/api/settings", json={"results_share_everyone": True})
    asyncio.run(core.online.results_turn())
    server.fails[SHARING] = [OSError("away")]
    refusal = client.put("/api/settings", json={"results_share_everyone": False})
    assert refusal.status_code == 503 and "not taken down" in refusal.json()["error"]
    assert client.get("/api/settings").json()["results_share_everyone"] is True


async def test_signed_out_a_switch_that_shared_cannot_be_turned_off(core, server):
    await share(core, friends=False)
    server.answers[("POST", "/auth/v1/logout")] = answer(204)
    await core.online.sign_out()
    assert core.results_model()["sharing"] == {"state": "signed_out", "friends": False, "everyone": True, "refused": [], "unchecked": []}
    with pytest.raises(OnlineRefused) as raised:
        await core.change_settings({"results_share_everyone": False})
    assert "signed out" in raised.value.sentence and core.settings.results_share_everyone is True


async def test_a_switch_never_told_is_turned_off_without_a_request(core, server):
    core.update_settings({"results_share_everyone": True})
    await core.change_settings({"results_share_everyone": False})
    assert server.calls == [] and core.settings.results_share_everyone is False


async def test_a_sign_out_forgets_what_went_up_and_a_sign_in_sends_it_again(core, server, paths, clock):
    await share(core)
    await keep(core, 10000)
    server.answers[("POST", "/auth/v1/logout")] = answer(204)
    await core.online.sign_out()
    assert core.online._results._of(USER_ID)["up"] == {}
    signed_in(paths, clock)
    core.online._store.save(CloudStore(paths.cloud_path).load())  # as a finished sign-in leaves the running core
    await core.online.results_turn()
    assert server.names() == [SHARING, PUT, PUT]


async def test_a_best_hidden_while_signed_out_leaves_the_server_at_the_next_sign_in(core, server, paths, clock):
    await share(core)
    await keep(core, 10000)
    best = await keep(core, 12000)
    server.answers[("POST", "/auth/v1/logout")] = answer(204)
    await core.online.sign_out()
    core.hide_result(best, True)
    signed_in(paths, clock)
    core.online._store.save(CloudStore(paths.cloud_path).load())
    await core.online.results_turn()
    assert server.names()[-2:] == [DROP, PUT] and server.held() == [10000]
    await core.online.results_turn()
    assert server.names()[-2:] == [DROP, PUT]


async def test_a_result_removed_while_nothing_was_ever_shared_asks_nothing(core, server):
    ident = await keep(core, 10000)
    core.remove_result(ident)
    await core.online.results_turn()
    assert server.calls == []


# ---------------------------------------------------------------------------------------------- the rankings


def row(**changes) -> dict:
    return {
        "place": 1, "name": "Paper Sparrow", "tag": "0617", "has_picture": True, "mine": False, "dps": 250000,
        "day": "2026-12-19", "extra": 2, "matched": True, "checked": True,
        "characters": [{"id": TEAM[0], "damage": 9, "constellation": 2,
                        "weapon": {"name": "Favonius Lance", "rarity": 4, "refinement": 5}, "user_id": "x"}],
        "user_id": "secret", "uid": 1, **changes,
    }


async def test_the_states_of_a_ranking(core, server, clock):
    assert await core.online.results_ranking("everyone", None) == {"state": "not_sharing", "teams": []}
    await share(core, friends=True, everyone=False)
    assert (await core.online.results_ranking("everyone", None))["state"] == "not_sharing"
    assert await core.online.results_ranking("friends", None) == {"state": "ok", "teams": []}
    server.fails["results_teams"] = [OSError("away")]
    clock.advance(minutes=2)
    assert await core.online.results_ranking("friends", None) == {"state": "offline", "teams": []}
    server.answers[("POST", "/auth/v1/logout")] = answer(204)
    await core.online.sign_out()
    assert await core.online.results_ranking("friends", None) == {"state": "signed_out", "teams": []}
    assert await core.online.results_ranking_team("friends", TEAM_KEY, None) == {
        "state": "signed_out", "team": TEAM_KEY, "players": 0, "my_place": None, "rows": [], "dots": []}


async def test_the_teams_are_checked_and_kept_for_a_minute(core, server, clock):
    good = {
        "team": TEAM_KEY, "characters": TEAM, "players": 3, "best": {"dps": 5, "name": "Paper Sparrow", "mine": False},
        "my_place": 2, "my_dps": 4,
    }
    bad = [
        None, {**good, "team": "1-2"}, {**good, "characters": [TEAM[0]]}, {**good, "players": "3"},
        {**good, "best": {"dps": -1, "name": "A", "mine": False}}, {**good, "best": {"dps": 5, "name": "a\nb"}},
    ]
    server.answers_to["results_teams"] = {"teams": [good, *bad, {**good, "my_place": "first", "my_dps": 1.5}]}
    await share(core)
    model = await core.online.results_ranking("everyone", 3)
    assert server.calls[-1] == ("results_teams", {"p_scope": "everyone", "p_max_extra": 3, "p_matched_only": False})
    first, second = model["teams"]
    assert [c["name"] for c in first["characters"]] == ["Sandrone", "Odette"]
    assert set(first["characters"][0]) == {"id", "name", "element", "rarity", "icon"}
    assert (first["my_place"], first["my_dps"], second["my_place"], second["my_dps"]) == (2, 4, None, None)
    count = len(server.calls)
    await core.online.results_ranking("everyone", 3)
    assert len(server.calls) == count
    clock.advance(seconds=61)
    await core.online.results_ranking("everyone", 3)
    assert len(server.calls) == count + 1


async def test_a_teams_rows_are_checked_and_carry_no_picture(core, server):
    rows = [
        row(), row(place=2, name="Quiet Pebble", tag="1111"), row(place=3, mine=True, name="Nova", tag="5120"),
        row(name="a" * 41), row(tag="12"), row(dps="1"), row(day="yesterday"), row(place=0), row(characters=[]),
        row(characters=[{"id": 1}]), row(place=4, matched="yes", checked="yes", extra=-1),
    ]
    server.answers_to["results_team"] = {
        "team": TEAM_KEY, "players": 4, "my_place": 3, "rows": rows,
        "dots": [[250000, 2], [1, None], ["2", 1], [3], "x"],
    }
    await share(core)
    model = await core.online.results_ranking_team("everyone", TEAM_KEY, None, True)
    assert server.calls[-1] == (
        "results_team", {"p_scope": "everyone", "p_team": TEAM_KEY, "p_max_extra": None, "p_matched_only": True})
    assert (model["state"], model["players"], model["my_place"]) == ("ok", 4, 3)
    assert [r["place"] for r in model["rows"]] == [1, 2, 3, 4]
    assert model["dots"] == [[250000, 2], [1, None]]
    assert set(model["rows"][0]) == {
        "place", "name", "tag", "mine", "dps", "day", "extra", "matched", "checked", "characters"}
    assert set(model["rows"][0]["characters"][0]) == {
        "id", "name", "element", "rarity", "icon", "damage", "constellation", "weapon"}
    assert (model["rows"][3]["matched"], model["rows"][3]["checked"], model["rows"][3]["extra"]) == (None, False, None)
    assert "secret" not in json.dumps(model) and "user_id" not in json.dumps(model)


def test_the_routes_of_the_rankings(core, server):
    client = client_of(core)
    assert client.get("/api/results/ranking?scope=everyone&max=").json() == {"state": "not_sharing", "teams": []}
    assert client.get("/api/results/ranking/team", params={"scope": "friends", "team": TEAM_KEY}).json()["state"] == "not_sharing"
    assert client.get("/api/results/ranking?scope=everyone&max=&matched=1").status_code == 200
    for url in ("/api/results/ranking?scope=friends&matched=yes", "/api/results/ranking?scope=mine", "/api/results/ranking?scope=friends&max=-1",
                "/api/results/ranking?scope=friends&max=x", "/api/results/ranking/team?scope=friends&team=a"):
        assert client.get(url).status_code == 422
    assert TestClient(create_app(core, PORT), base_url=BASE).get("/api/results/ranking?scope=friends").status_code == 401


# ---------------------------------------------------------------------------------------------- the place in the message


def events(queue) -> list[dict]:
    seen = []
    while not queue.empty():
        seen.append(queue.get_nowait())
    return [event for event in seen if event["type"] == "map_result"]


async def test_the_message_says_the_place_among_everyone(core, server):
    server.answers_to["results_team"] = {"team": TEAM_KEY, "players": 9, "my_place": 4, "rows": [], "dots": []}
    await share(core)
    said = await core.with_place(core.keep_result(report(9000)))
    assert (said["place"], said["players"]) == (None, None)  # everyone's ranking has none without a check
    said = await core.with_place(core.keep_result(report(10000, check=CHECK, minute=MINUTE)))
    assert (said["place"], said["players"]) == (4, 9) and server.held() == [10000]
    queue = core.bus.subscribe()
    core.map_result({"report": report(11000, check=CHECK[::-1], minute=MINUTE)})
    for task in list(core._place_tasks):
        await task
    (event,) = events(queue)
    assert (event["outcome"], event["place"], event["players"]) == ("record", 4, 9)


async def test_the_message_is_not_held_back_for_a_slow_server(core, server, monkeypatch):
    await share(core)
    monkeypatch.setattr(core_module, "PLACE_WAIT", 0.05)
    server.delay = 0.3
    started = time.monotonic()
    said = await core.with_place(core.keep_result(report(10000, check=CHECK, minute=MINUTE)))
    assert (said["place"], said["players"]) == (None, None) and time.monotonic() - started < 0.25
    for task in list(core._place_tasks):
        await task


# ---------------------------------------------------------------------------------------------- the demo


async def test_the_demos_rankings_are_made_up_and_need_no_server(tmp_path, clock):
    core = Core(AppPaths(tmp_path / "demo"), demo=True, clock=clock, sleep=FakeSleep(clock), process_lister=lambda: set())
    try:
        assert (await core.online.results_ranking("everyone", None))["state"] == "not_sharing"
        await core.change_settings({"results_share_friends": True, "results_share_everyone": True})
        for scope, fewest in (("friends", 2), ("everyone", 40)):
            teams = (await core.online.results_ranking(scope, None))["teams"]
            assert len(teams) == 3 and all(team["my_place"] and len(team["characters"]) == 4 for team in teams)
            team = await core.online.results_ranking_team(scope, teams[0]["team"], None)
            assert team["players"] >= fewest and team["players"] == len(team["dots"]) and len(team["rows"]) <= 103
            assert sum(r["mine"] for r in team["rows"]) == 1 and team["my_place"] == teams[0]["my_place"]
        friends = await core.online.results_ranking_team("friends", teams[0]["team"], None)
        assert "Traveler" in {r["name"] for r in friends["rows"]} and {r["name"] for r in friends["rows"]} - {"Traveler"} <= {
            "Riley", "Kira", "Milo"}
        filtered = await core.online.results_ranking_team("everyone", teams[0]["team"], 1)
        assert filtered["players"] < team["players"] and all(r["extra"] <= 1 for r in filtered["rows"])
        agreeing = await core.online.results_ranking_team("everyone", teams[0]["team"], None, True)
        assert agreeing["players"] < team["players"] and all(r["matched"] is True for r in agreeing["rows"])
    finally:
        core.store.close()
