"""The copy's parts against the routes they are answers of, on the demo core (the phone app's design, sections 4 and 10)."""
from __future__ import annotations

import asyncio
import json
import logging
import os
import re
import threading
from datetime import datetime, timedelta, timezone
from urllib.parse import urlsplit

import pytest
from fastapi.testclient import TestClient

from guildboard.api.app import create_app
from guildboard.api.icons import PICTURE_HOSTS
from guildboard.checkin import WEBSITE
from guildboard.config import AppPaths
from guildboard.core import Core
from guildboard.metrics import Label
from guildboard.phone import frames, parts
from guildboard.store import parse_iso
from support import FakeSleep

PORT = 4321
BASE = f"http://127.0.0.1:{PORT}"
ROUTES = (
    "/api/phone/status", "/api/board", "/api/timers", "/api/quick-timers", "/api/commissions", "/api/checkin",
    "/api/next-up", "/api/endgame-resets", "/api/calendar", "/api/primogems",
)
STATUS_KEYS = {"version", "mode", "now", "last_ok_at", "account", "savings", "streak", "tracking_since", "theme"}


@pytest.fixture
def core(tmp_path, clock):
    core = Core(AppPaths(tmp_path / "data"), demo=True, clock=clock, sleep=FakeSleep(clock), process_lister=lambda: set())
    yield core
    core.store.close()


@pytest.fixture
def client(core):
    with TestClient(create_app(core, PORT), base_url=BASE) as client:
        assert client.get("/launch", params={"k": core.launch_secret}, follow_redirects=False).status_code == 303
        yield client


def unstamped(answer):
    return {key: value for key, value in answer.items() if key != "now"} if isinstance(answer, dict) else answer


def at(part, moment: datetime):
    """The frame a phone shows at `moment`."""
    return [frame for frame in part["frames"] if parse_iso(frame["from"]) <= moment][-1]["answer"]


def test_the_parts_are_stage_ones_routes_and_the_pictures(core):
    assert [part.route for part in parts.PARTS] == list(ROUTES)
    assert set(parts.build(core)) == {*ROUTES, "pictures"}


def test_each_route_answers_as_its_parts_first_frame(core, client):
    built = parts.build(core)
    for route in ROUTES:
        first = built[route]["frames"][0]["answer"] if "frames" in built[route] else built[route]["answer"]
        answer = client.get(route)
        assert answer.status_code == 200, route
        assert unstamped(answer.json()) == unstamped(first), route


def test_each_later_frame_is_what_the_core_answers_at_that_moment(core, client, clock, monkeypatch):
    monkeypatch.setattr(core.checkin, "look_soon", lambda: None)  # a frame says what the PC says if it reads nothing more
    now = clock.now()
    with core.clock.as_of(now):
        moments = frames.moments(core, now)
    assert moments == sorted(set(moments)) and len(moments) <= frames.MOST
    assert all(now < moment <= now + timedelta(days=7) for moment in moments)
    built = parts.build(core)
    for moment in moments:
        clock.set(moment + timedelta(seconds=1))
        for part in parts.PARTS:
            if part.timed:
                shown = at(built[part.route], moment)
                assert unstamped(client.get(part.route).json()) == unstamped(shown), (part.route, moment)


async def test_the_copy_is_made_between_the_cores_other_work(core):
    """A push must not hold up the window: whatever else waits for the loop gets a turn after each answer."""
    turns = 0

    async def window() -> None:
        nonlocal turns
        while True:
            turns += 1
            await asyncio.sleep(0)

    other = asyncio.create_task(window())
    built = await parts.build_between(core)
    other.cancel()
    assert {route: frames.compared(part) for route, part in built.items()} == {
        route: frames.compared(part) for route, part in parts.build(core).items()
    }
    with core.clock.as_of(core.clock.now()):
        answers = len(frames.moments(core, core.clock.now())) * len(parts.PARTS)
    assert turns > answers


def notes(core, clock, back_at: datetime) -> None:
    read = clock.now()
    core.store.set_latest_doc("notes", read, {
        "resin": 100, "resin_max": 200, "resin_full_at": (read + timedelta(hours=13)).isoformat(),
        "expeditions": [{"icon_url": "", "back_at": back_at.isoformat()}], "expeditions_max": 5,
        "commissions_done": 4, "commissions_max": 4,
    })


def test_an_expedition_is_ready_from_the_frame_it_is_back_at(core, clock):
    back = clock.now().replace(hour=15, minute=30)
    notes(core, clock, back)
    built = parts.build(core)

    def ready(moment: datetime) -> bool:
        items = at(built["/api/next-up"], moment)["items"]
        return next(item["ready"] for item in items if item["kind"] == "expedition")

    assert not ready(back - timedelta(seconds=1)) and ready(back)
    assert back.isoformat() in [frame["from"] for frame in built["/api/next-up"]["frames"]]


def test_after_the_days_turn_the_notes_are_not_of_today(core, clock):
    notes(core, clock, clock.now() + timedelta(hours=1))
    built = parts.build(core)
    assert at(built["/api/board"], clock.now())["notes"]["read_today"] is True
    turn = parse_iso(at(built["/api/board"], clock.now())["resets"]["daily_at"])
    assert at(built["/api/board"], turn)["notes"]["read_today"] is False


def test_the_status_has_the_fields_of_the_contract_and_no_other(core, client):
    status = client.get("/api/phone/status").json()
    assert set(status) == STATUS_KEYS
    assert set(status["account"]) == {"name", "ar"} and status["mode"] == "demo"
    assert status["theme"] == core.settings.theme


def strings(value):
    if isinstance(value, str):
        yield value
    elif isinstance(value, dict):
        for key, item in value.items():
            yield key
            yield from strings(item)
    elif isinstance(value, list):
        for item in value:
            yield from strings(item)


def test_no_part_holds_a_path_of_this_pc_or_an_address_elsewhere(core):
    text = json.dumps(parts.build(core), ensure_ascii=False)
    for secret in (str(core.paths.data_dir), core.paths.data_dir.as_posix(), os.environ["USERPROFILE"], "700000001"):
        assert secret not in text and secret.replace("\\", "\\\\") not in text
    assert re.search(r"(?<![A-Za-z])[A-Za-z]:\\\\", text) is None
    for string in strings(parts.build(core)):
        if string.startswith(("http:", "https:")) and string != WEBSITE:  # the check-in's page, which the route answers with
            assert urlsplit(string).hostname in PICTURE_HOSTS, string


def test_the_pictures_name_the_official_address_of_each_picture_and_of_no_other_host(core, clock):
    core.store.upsert_labels([
        Label("phone.ours", "Ours", "static", None, "https://bbs.hoyolab.com/a.png", 0),
        Label("phone.theirs", "Theirs", "static", None, "https://example.com/a.png", 0),
    ], clock.now())
    found = parts.pictures(core, {"/api/x": {"answer": {"a": "/api/icon/phone.ours", "b": ["/api/icon/phone.theirs"]}}})
    assert found == {"/api/icon/phone.ours": "https://bbs.hoyolab.com/a.png"}
    built = parts.build(core)
    assert built["pictures"]["answer"]
    assert all(urlsplit(url).hostname in PICTURE_HOSTS for url in built["pictures"]["answer"].values())


def test_a_part_that_fails_is_left_out_and_logged_and_the_others_are_built(core, monkeypatch, caplog):
    def broken():
        raise RuntimeError("broken")

    monkeypatch.setattr(core, "timers_model", broken)
    with caplog.at_level(logging.WARNING):
        built = parts.build(core)
    assert "/api/timers" not in built and "/api/next-up" not in built  # Next up is put together from the timers
    assert {"/api/board", "/api/calendar", "/api/primogems", "/api/phone/status"} <= set(built)
    assert "/api/timers" in caplog.text


def test_nothing_is_started_or_read_by_building(core, monkeypatch):
    monkeypatch.setattr(core.checkin, "look_soon", lambda: pytest.fail("a look at HoYoLAB"))
    monkeypatch.setattr(core, "endgame_art_wanted", lambda: pytest.fail("a read of the wiki"))
    parts.build(core)
    revision = core.store.revision()
    parts.build(core)
    assert core.store.revision() == revision


def test_a_thread_started_before_reads_the_real_time_while_a_frame_is_made(core, clock):
    seen: list[datetime] = []
    go, done = threading.Event(), threading.Event()

    def read() -> None:
        go.wait(5)
        seen.append(core.clock.now())
        done.set()

    thread = threading.Thread(target=read)
    thread.start()
    with core.clock.as_of(clock.now() + timedelta(days=3)):
        go.set()
        done.wait(5)
    thread.join(5)
    assert seen == [clock.now()]


def test_the_copy_is_the_same_a_minute_later_when_nothing_happened(core, clock):
    before = {route: frames.compared(part) for route, part in parts.build(core).items()}
    clock.advance(minutes=1)
    assert {route: frames.compared(part) for route, part in parts.build(core).items()} == before


def test_the_demo_clock_still_moves(tmp_path):
    start = datetime(2026, 10, 13, 8, 0, tzinfo=timezone.utc)
    core = Core(AppPaths(tmp_path / "d"), demo=True, demo_now=start, process_lister=lambda: set())
    try:
        assert core.advance_demo_clock(3600) - start >= timedelta(hours=1)
        core.clock.advance(3600)
        assert core.clock.now() - start >= timedelta(hours=2)
    finally:
        core.store.close()
