"""The Results page's routes, the shell's call and the demo's results (the plan of the Results page, R3 to R5)."""
import json
from datetime import timedelta

import pytest
from fastapi.testclient import TestClient

from guildboard.api.app import create_app
from guildboard.config import AppPaths, load_settings
from guildboard.core import Core
from guildboard.shellchannel import CALLS, ShellChannel
from support import AccountSource, FakeSleep

PORT = 4321
BASE = f"http://127.0.0.1:{PORT}"
MESSAGE = {"outcome", "dps", "characters", "by", "best", "at", "place", "players"}
NO_PLACE = {"place": None, "players": None}
SHARING = {"state": "signed_out", "friends": False, "everyone": False, "refused": [], "unchecked": []}
TEAM = [10000133, 10000150]  # Sandrone and Odette, whose builds the demo has


@pytest.fixture
def core(tmp_path, clock):
    core = Core(AppPaths(tmp_path / "data"), demo=False, clock=clock, source=AccountSource(), sleep=FakeSleep(clock),
                process_lister=lambda: set())
    yield core
    core.store.close()


@pytest.fixture
def demo(tmp_path, clock):
    core = Core(AppPaths(tmp_path / "demo"), demo=True, clock=clock, sleep=FakeSleep(clock), process_lister=lambda: set())
    yield core
    core.store.close()


def _client(core):
    client = TestClient(create_app(core, PORT), base_url=BASE)
    assert client.get("/launch", params={"k": core.launch_secret}, follow_redirects=False).status_code == 303
    return client


@pytest.fixture
def client(core):
    return _client(core)


def builds(core) -> None:
    from dataclasses import asdict

    from guildboard.characters.demo import demo_builds

    core.store.set_latest_doc("characters", core.clock.now(), {"builds": asdict(demo_builds())})


def report(dps: int = 10000, **changes) -> dict:
    cards = [
        {"id": ident, "name": "?", "damage": dps * 30, "dps": dps // 2, "biggest_hit": 500, "crits": 5, "hits": 10,
         "crit_rate": 79.4, "crit_dmg": 176.5, "atk": 2000, "max_hp": 20000, "energy_recharge": 122.7}
        for ident in TEAM
    ]
    return {"day": "2026-12-19", "window": 60, "targets": 1, "whole": True, "own": True, "seconds": 60.0,
            "damage": dps * 60, "dps": dps, "crits": 10, "hits": 20, "characters": cards, **changes}


def events(queue) -> list[dict]:
    seen = []
    while not queue.empty():
        seen.append(queue.get_nowait())
    return seen


def test_a_page_with_no_result_yet(client):
    assert client.get("/api/results").json() == {"enabled": False, "hotkey": "Ctrl+Alt+R", "hotkey_state": "none", "teams": [], "sharing": SHARING}


def test_the_routes_need_the_session(core):
    other = TestClient(create_app(core, PORT), base_url=BASE)
    assert other.get("/api/results").status_code == 401
    assert other.post("/api/results", json=report()).status_code == 401
    assert other.post("/api/results/remove", json={"id": "x"}).status_code == 401


def test_the_outcomes_of_one_teams_tests(client, core, clock):
    queue = core.bus.subscribe()
    first = client.post("/api/results", json=report(10000)).json()
    assert first == {"outcome": "record", "dps": 10000, "characters": TEAM, "by": None, "best": 10000, "at": None, **NO_PLACE}
    assert events(queue) == [{"type": "results_changed"}]
    read_at = client.get("/api/results").json()["teams"][0]["tests"][0]["read_at"]
    clock.advance(minutes=5)
    assert client.post("/api/results", json=report(12000)).json() == {**first, "dps": 12000, "by": 2000, "best": 12000}
    assert client.post("/api/results", json=report(11000)).json() == {
        "outcome": "kept", "dps": 11000, "characters": TEAM, "by": 1000, "best": 12000, "at": None, **NO_PLACE}
    assert client.post("/api/results", json=report(20000, window=30)).json() == {
        "outcome": "not_ranked", "dps": 20000, "characters": TEAM, "by": None, "best": 12000, "at": None, **NO_PLACE}
    events(queue)
    assert client.post("/api/results", json=report(10000)).json() == {
        "outcome": "known", "dps": 10000, "characters": TEAM, "by": None, "best": 12000, "at": read_at, **NO_PLACE}
    assert events(queue) == []


def test_a_bad_report_is_answered_as_unreadable_and_nothing_is_kept(client, core):
    for body in ({}, report(window=45), report(characters=[])):
        answer = client.post("/api/results", json=body)
        assert answer.status_code == 200
        assert answer.json() == {"outcome": "unreadable", "dps": None, "characters": [], "by": None, "best": None, "at": None, **NO_PLACE}
    nan = json.dumps(report(seconds=float("nan")))
    assert client.post("/api/results", content=nan, headers={"Content-Type": "application/json"}).json()["outcome"] == "unreadable"
    assert core.store.map_results() == []


def test_the_model_of_one_team(client, core):
    builds(core)
    client.post("/api/results", json=report(10000))
    client.post("/api/results", json=report(9000, window=30, day="2026-12-18"))
    model = client.get("/api/results").json()
    (team,) = model["teams"]
    assert team["team"] == "10000133-10000150"
    assert [set(c) for c in team["characters"]] == [{"id", "name", "element", "rarity", "icon"}] * 2
    assert [(c["name"], c["element"], c["rarity"]) for c in team["characters"]] == [("Sandrone", "Cryo", 5), ("Odette", "Cryo", 5)]
    assert team["characters"][0]["icon"].startswith("/api/art/")
    newest, older = team["tests"]
    assert team["best"] == newest["id"] and (newest["counts"], older["counts"]) == (True, False)
    assert set(newest) == {
        "id", "read_at", "day", "window", "targets", "whole", "own", "seconds", "damage", "dps", "crits", "hits", "characters",
        "counts", "extra", "hidden", "minute", "check",
    }
    assert newest["extra"] == 2 and newest["hidden"] is False and newest["characters"][0]["name"] == "Sandrone"
    assert newest["characters"][0]["build"]["constellation"] == 2 and newest["characters"][0]["build"]["matched"] is True
    assert newest["characters"][1]["build"]["matched"] is False


def test_a_result_read_without_hoyolab_has_no_build(client):
    client.post("/api/results", json=report())
    (team,) = client.get("/api/results").json()["teams"]
    assert team["tests"][0]["extra"] is None
    assert [c["build"] for c in team["tests"][0]["characters"]] == [None, None]


@pytest.mark.parametrize("doc", [{"builds": None}, {"builds": 5}, {"builds": {"builds": 5}}, {"builds": {"builds": [None, {}]}}])
def test_an_odd_stored_answer_never_stops_a_result(client, core, doc):
    core.store.set_latest_doc("characters", core.clock.now(), doc)
    assert client.post("/api/results", json=report()).json()["outcome"] == "record"


def test_a_result_is_of_the_account_and_another_accounts_is_not_shown(client, core):
    client.post("/api/results", json=report(10000))
    core.store.set_meta("account_uid", "700000001")  # the first login: what was read before it stays
    client.post("/api/results", json=report(12000))
    assert len(client.get("/api/results").json()["teams"][0]["tests"]) == 2
    core.store.set_meta("account_uid", "700000002")
    assert [test["dps"] for test in client.get("/api/results").json()["teams"][0]["tests"]] == [10000]


def test_a_result_is_hidden_and_removed(client, core):
    client.post("/api/results", json=report())
    ident = client.get("/api/results").json()["teams"][0]["tests"][0]["id"]
    queue = core.bus.subscribe()
    assert client.post("/api/results/hide", json={"id": ident, "hidden": True}).json() == {"id": ident, "hidden": True}
    assert client.get("/api/results").json()["teams"][0]["tests"][0]["hidden"] is True
    assert client.post("/api/results/remove", json={"id": ident}).json() == {"removed": ident}
    assert client.get("/api/results").json()["teams"] == []
    assert events(queue) == [{"type": "results_changed"}] * 2
    assert client.post("/api/results/remove", json={"id": ident}).status_code == 404
    assert client.post("/api/results/hide", json={"id": ident, "hidden": False}).status_code == 404
    for body in ({}, {"id": 5}, {"id": ident, "hidden": "yes"}):
        assert client.post("/api/results/hide", json=body).status_code == 422
    assert client.post("/api/results/remove", json={"id": ["x"]}).status_code == 422


# ---------------------------------------------------------------------------------------------- R3, the shell's call


@pytest.fixture
def lines():
    return []


@pytest.fixture
def channel(core, lines):
    channel = ShellChannel(core, lines.append)
    channel.attach()
    return channel


async def _call(channel, lines, args) -> dict:
    await channel.answer(json.dumps({"id": 1, "call": "map_result", "args": args}))
    return json.loads(lines[-1])


async def test_the_shells_result_is_kept_and_said_on_the_bus(core, channel, lines):
    queue = core.bus.subscribe()
    assert "map_result" in CALLS
    assert await _call(channel, lines, {"report": report()}) == {"id": 1, "result": {}}
    heard = events(queue)
    assert [event["type"] for event in heard] == ["results_changed", "map_result"]
    assert heard[1] == {"type": "map_result", "outcome": "record", "dps": 10000, "characters": TEAM, "by": None, "best": 10000,
                        "at": None, **NO_PLACE}


@pytest.mark.parametrize("args,outcome", [
    ({"problem": "no_report"}, "no_report"), ({"problem": "unreadable"}, "unreadable"), ({"problem": "no_picture"}, "no_picture"),
    ({"problem": "record"}, "unreadable"), ({"problem": ["x"]}, "unreadable"), ({"report": "page"}, "unreadable"), ({}, "unreadable"),
])
async def test_the_shells_problem_is_said_and_nothing_is_kept(core, channel, lines, args, outcome):
    queue = core.bus.subscribe()
    assert await _call(channel, lines, args) == {"id": 1, "result": {}}
    assert events(queue) == [{"type": "map_result", "outcome": outcome, "dps": None, "characters": [], "by": None, "best": None,
                              "at": None, **NO_PLACE}]
    assert core.store.map_results() == []


# ---------------------------------------------------------------------------------------------- R4


def test_the_settings_of_the_key(client, core):
    assert (core.settings.results_enabled, core.settings.results_hotkey) == (False, "Ctrl+Alt+R")
    assert client.put("/api/settings", json={"results_enabled": True, "results_hotkey": "shift+alt+f8"}).status_code == 200
    saved = load_settings(core.paths.settings_path)
    assert (saved.results_enabled, saved.results_hotkey) == (True, "Alt+Shift+F8")
    model = client.get("/api/results").json()
    assert (model["enabled"], model["hotkey"]) == (True, "Alt+Shift+F8")


@pytest.mark.parametrize("changes", [
    {"results_hotkey": "R"}, {"results_hotkey": "Shift+R"}, {"results_hotkey": "ctrl+alt+g"},
    {"overlay_hotkey": "Ctrl+Alt+R"}, {"overlay_hotkey": "Ctrl+Alt+F1", "results_hotkey": "Ctrl+Alt+F1"},
])
def test_a_key_that_cannot_be_used_is_refused_and_nothing_is_saved(client, core, changes):
    answer = client.put("/api/settings", json={**changes, "results_enabled": True})
    assert answer.status_code == 422 and answer.json()["detail"]
    assert (core.settings.overlay_hotkey, core.settings.results_hotkey, core.settings.results_enabled) == (
        "Ctrl+Alt+G", "Ctrl+Alt+R", False)


def test_the_two_keys_can_be_changed_together(client, core):
    assert client.put("/api/settings", json={"overlay_hotkey": "Ctrl+Alt+R", "results_hotkey": "Ctrl+Alt+G"}).status_code == 200


def test_the_shell_says_the_state_of_the_key(client, core):
    core.overlay_shell([], "held", "taken")
    assert client.get("/api/results").json()["hotkey_state"] == "taken"
    assert client.get("/api/overlay").json()["hotkey_state"] == "held"
    with pytest.raises(ValueError):
        core.overlay_shell([], "none", "bad")
    assert client.get("/api/results").json()["hotkey_state"] == "taken"
    core.overlay_shell([], "held")  # a shell that says nothing of it holds none
    assert client.get("/api/results").json()["hotkey_state"] == "none"


async def test_the_shells_report_of_the_overlay_takes_the_keys_state(core, channel, lines):
    args = {"displays": [], "hotkey_state": "held", "results_hotkey_state": "held"}
    await channel.answer(json.dumps({"id": 1, "call": "overlay_shell", "args": args}))
    assert core.results_model()["hotkey_state"] == "held"


# ---------------------------------------------------------------------------------------------- the demo


def test_the_demo_has_three_teams_of_made_up_tests(demo):
    with _client(demo) as client:
        model = client.get("/api/results").json()
    teams = model["teams"]
    assert len(teams) == 3 and all(len(team["characters"]) == 4 and team["best"] for team in teams)
    tests = [test for team in teams for test in team["tests"]]
    assert len(tests) == 17
    today = demo.today()
    assert all(today - timedelta(days=31) <= __import__("datetime").date.fromisoformat(t["day"]) < today for t in tests)
    assert all(t["extra"] is not None and all(c["build"] for c in t["characters"]) for t in tests)
    assert {t["counts"] for t in tests} == {True, False} and sum(t["hidden"] for t in tests) == 1
    assert {c["build"]["matched"] for t in tests for c in t["characters"]} == {True, False}
    assert all(t["damage"] == sum(c["damage"] for c in t["characters"]) for t in tests)
    pages = {entry["name"]: entry["icon"] for entry in demo.characters.roster()["entries"]}
    assert all(c["icon"] == pages[c["name"]] for team in teams for c in team["characters"])  # as the Characters pages show them
    rarities = {c["name"]: c["rarity"] for team in teams for c in team["characters"]}
    assert rarities["Alyosha"] == 4 and all(
        card["build"]["rarity"] == rarities[card["name"]] for test in tests for card in test["characters"])


def test_the_demo_seeds_its_results_once(tmp_path, clock):
    def open_demo():
        return Core(AppPaths(tmp_path / "demo"), demo=True, clock=clock, sleep=FakeSleep(clock), process_lister=lambda: set())

    core = open_demo()
    for row in core.store.map_results():
        core.store.remove_map_result(row.id)
    core.store.close()
    core = open_demo()
    assert core.store.map_results() == []
    core.store.close()


def test_a_live_core_has_no_made_up_result(core):
    assert core.store.map_results() == []
