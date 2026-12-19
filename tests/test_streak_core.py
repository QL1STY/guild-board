"""The commission streak in the core (the winter design, section 7): the status carries it and the winter season, a
restore and its undo go through the synced setting, and the Ledger's commissions count restored days."""
from contextlib import contextmanager
from datetime import datetime, timedelta, timezone

import pytest
from fastapi.testclient import TestClient

from guildboard.api.app import create_app
from guildboard.config import AppPaths, Settings, load_settings, save_settings
from guildboard.core import Core
from guildboard.store import LedgerRow
from support import AccountSource, FakeClock, FakeSleep

UTC = timezone.utc
EURO = timezone(timedelta(hours=1))  # os_euro, the server of a core without a login: its reset is 03:00 UTC
UID = 700000001
NOW = datetime(2026, 12, 17, 12, 0, tzinfo=UTC)  # Thursday 17 December
READ = datetime(2026, 12, 17, 9, 0, tzinfo=UTC)  # the log read this morning: every day before today is settled
PORT = 4321
BASE = f"http://127.0.0.1:{PORT}"
MINE = {"uid": UID, "day": "2026-12-16", "at": "2026-12-17T12:00:00+00:00"}
NEWER = {"uid": UID, "day": "2026-12-09", "at": "2026-12-10T08:00:00+00:00", "kind": "streak"}  # a newer version's
OTHER = {"uid": 700000002, "day": "2026-12-16", "at": "2026-12-17T08:00:00+00:00"}  # another account's
NOT_RESTORABLE = {"detail": "That day can no longer be restored."}
NOTHING_TO_UNDO = {"detail": "There is nothing to undo."}

_ids = iter(range(1, 1_000_000))


def keep(core: Core, month: int, day: int, reason: str, amount: int) -> None:
    at = datetime(2026, month, day, 10, 0, tzinfo=EURO)
    core.store.keep_ledger_entries([
        LedgerRow(UID, "primogem", next(_ids), at.strftime("%Y-%m-%d %H:%M:%S"), at.astimezone(UTC), amount, reason, "", 0)
    ])


def make_core(tmp_path, *, restores: list | None = None, now: datetime = NOW, log: bool = True,
              read: datetime | None = READ) -> Core:
    """A core without a login (os_euro) whose primogem log has the commissions from 1 to 15 December, none on Wednesday
    16, and a Welkin on Thursday 17, today: the 16th is missed, and offered for a restore."""
    paths = AppPaths(tmp_path / "data")
    if restores is not None:
        save_settings(paths.settings_path, Settings(streak_restores=restores))
    clock = FakeClock(now)
    core = Core(paths, demo=False, clock=clock, source=AccountSource(), sleep=FakeSleep(clock), process_lister=lambda: set())
    core.store.set_meta("account_uid", str(UID))  # the account the first login named
    if log:
        keep(core, 11, 30, "Blessing of the Welkin Moon daily reward", 90)  # the oldest: the log covers 1 December whole
        for day in range(1, 16):
            keep(core, 12, day, "Daily Commission reward", 60)
        keep(core, 12, 16, "Blessing of the Welkin Moon daily reward", 90)
        keep(core, 12, 17, "Blessing of the Welkin Moon daily reward", 90)
    if read is not None:
        core.store.record_ledger_import(UID, "primogem", read, 18, "ok", None)
    return core


@pytest.fixture
def core(tmp_path):
    core = make_core(tmp_path)
    yield core
    core.store.close()


@contextmanager
def opened(core: Core):
    with TestClient(create_app(core, PORT), base_url=BASE) as client:
        assert client.get("/launch", params={"k": core.launch_secret}, follow_redirects=False).status_code == 303
        yield client


def states(streak: dict) -> list[str]:
    return [day["state"] for week in streak["weeks"] for day in week["days"]]


def saved(core: Core) -> list:
    return load_settings(core.paths.settings_path).streak_restores


# ------------------------------------------------------------------ the status


@pytest.mark.parametrize(("now", "winter"), [
    (datetime(2026, 12, 20, 12, 0, tzinfo=UTC), True),
    (datetime(2026, 10, 13, 8, 0, tzinfo=UTC), False),
])
def test_the_demos_status_carries_the_streak_and_the_season(tmp_path, now, winter):
    core = Core(AppPaths(tmp_path / "data"), demo=True, demo_now=now, process_lister=lambda: set())
    try:
        status = core.status()
        assert status["winter"] is winter
        assert status["streak"]["known"] is True and status["streak"] == core.streak()
        assert len(status["streak"]["weeks"]) == 2 and status["streak"]["longest"] > 0
    finally:
        core.store.close()


@pytest.mark.parametrize(("now", "winter"), [
    (datetime(2026, 12, 18, 2, 59, tzinfo=UTC), False),  # 03:59 on the server: still the 17th's game day
    (datetime(2026, 12, 18, 3, 0, tzinfo=UTC), True),
    (datetime(2027, 1, 1, 12, 0, tzinfo=UTC), True),
    (datetime(2027, 1, 8, 2, 59, tzinfo=UTC), True),  # the 7th's game day, the last of the season
    (datetime(2027, 1, 8, 3, 0, tzinfo=UTC), False),
    (datetime(2026, 7, 1, 12, 0, tzinfo=UTC), False),
])
def test_the_winter_runs_from_18_december_to_7_january_by_the_game_day(tmp_path, now, winter):
    core = make_core(tmp_path, now=now, log=False, read=None)
    try:
        assert core.status()["winter"] is winter
    finally:
        core.store.close()


def test_the_status_carries_the_streak_the_core_works_out(core):
    streak = core.status()["streak"]
    assert streak == core.streak()
    assert streak["known"] is True
    assert (streak["now"], streak["longest"]) == (0, 15)
    assert streak["offer"] == {"day": "2026-12-16"}
    assert (streak["restores_left"], streak["next_restore"]) == (1, None)
    assert states(streak)[7:] == ["done", "done", "missed", "due", "later", "later", "later"]


def test_without_any_history_the_streak_is_not_known(tmp_path):
    core = make_core(tmp_path, log=False, read=None)
    try:
        streak = core.streak()
        assert streak["known"] is False and streak["weeks"] == [] and streak["offer"] is None
    finally:
        core.store.close()


def test_a_caller_cannot_change_the_kept_streak(core):
    streak = core.streak()
    streak["now"] = 99
    streak["weeks"][1]["days"][2]["state"] = "done"
    streak["offer"]["day"] = "2026-12-15"
    again = core.streak()
    assert again["now"] == 0 and again["weeks"][1]["days"][2]["state"] == "missed"
    assert again["offer"] == {"day": "2026-12-16"} and core.status()["streak"] == again


@pytest.mark.parametrize("now", [NOW, datetime(2026, 12, 17, 3, 30, tzinfo=UTC)])  # 04:30 on the server too
def test_rows_without_a_read_of_the_log_settle_every_past_day(tmp_path, now):
    core = make_core(tmp_path, read=None, now=now)
    try:
        streak = core.streak()
        assert streak["known"] is True and streak["offer"] == {"day": "2026-12-16"}
    finally:
        core.store.close()


def test_only_a_read_of_the_primogem_log_settles_a_day(tmp_path):
    # The log was read at 15:00 on Wednesday (server time), before the player could do the day's commissions.
    core = make_core(tmp_path, read=datetime(2026, 12, 16, 14, 0, tzinfo=UTC))
    try:
        core.store.record_ledger_import(UID, "resin", READ, 4, "ok", None)  # another log read later settles nothing
        core.store.record_ledger_import(UID, "primogem", READ + timedelta(minutes=5), 0, "failed", "refused")
        streak = core.streak()
        assert states(streak)[7:11] == ["done", "done", "pending", "due"]
        assert streak["offer"] is None and streak["now"] == 15
    finally:
        core.store.close()


def test_the_status_keeps_the_streak_until_the_store_the_day_or_the_restores_change(core, monkeypatch):
    # The status is read on every poll: the streak is worked out again only when something it is counted from changed.
    import guildboard.core as core_module

    calls = []
    real = core_module.build_commission_streak
    monkeypatch.setattr(core_module, "build_commission_streak", lambda *args, **kw: calls.append(1) or real(*args, **kw))
    first = core.status()["streak"]
    assert core.status()["streak"] == first and core.streak() == first and len(calls) == 1
    keep(core, 12, 17, "Daily Commission reward", 60)  # a row kept without a read of the log ending well
    assert core.status()["streak"]["today"]["state"] == "done" and len(calls) == 2
    core.clock.advance(hours=14)  # 03:00 on the server: still Thursday's game day
    assert core.status()["streak"]["today"]["state"] == "done" and len(calls) == 2
    core.clock.advance(hours=1)  # Friday's game day
    assert core.status()["streak"]["today"]["state"] == "due" and len(calls) == 3
    assert core.apply_synced_setting("streak_restores", [MINE]) is True
    assert core.status()["streak"]["weeks"][1]["days"][2]["state"] == "restored" and len(calls) == 4


def test_todays_commissions_come_from_the_notes_read_today(core):
    core.store.set_latest_doc("notes", NOW - timedelta(hours=1), {"commissions_done": 4, "commissions_max": 4})
    assert core.streak()["today"] == {"state": "done", "done": 4, "of": 4}
    core.store.set_latest_doc("notes", NOW - timedelta(days=1), {"commissions_done": 4, "commissions_max": 4})
    assert core.streak()["today"] == {"state": "due", "done": None, "of": None}


# ------------------------------------------------------------------ restore and its undo


def test_restore_writes_one_entry_with_the_cores_time_and_joins_the_run(core):
    queue = core.bus.subscribe()
    with opened(core) as client:
        answer = client.post("/api/streak/restore", json={"day": "2026-12-16"})
        assert answer.status_code == 200
        body = answer.json()
        assert body["change"] == "Restored Wednesday"
        assert body["streak"] == core.streak() == client.get("/api/status").json()["streak"]
    streak = body["streak"]
    assert (streak["now"], streak["longest"]) == (16, 16)
    assert states(streak)[7:11] == ["done", "done", "restored", "due"]
    assert streak["offer"] is None
    assert (streak["restores_left"], streak["next_restore"]) == (0, "2027-01-01")
    assert saved(core) == core.settings.streak_restores == [MINE]
    assert core.store.sync_pending("settings", "streak_restores") is not None  # it goes to the account with the next sync
    seen = []
    while not queue.empty():
        seen.append(queue.get_nowait()["type"])
    assert "settings_changed" in seen


def test_a_second_restore_is_refused_and_writes_nothing(core):
    with opened(core) as client:
        assert client.post("/api/streak/restore", json={"day": "2026-12-16"}).status_code == 200
        again = client.post("/api/streak/restore", json={"day": "2026-12-16"})
        assert (again.status_code, again.json()) == (409, NOT_RESTORABLE)
    assert saved(core) == [MINE]


@pytest.mark.parametrize("day", ["2026-12-15", "2026-12-17", "2026-12-18", "2026-11-30"])
def test_a_day_that_is_not_offered_is_refused(core, day):
    with opened(core) as client:
        refused = client.post("/api/streak/restore", json={"day": day})
        assert (refused.status_code, refused.json()) == (409, NOT_RESTORABLE)
    assert saved(core) == [] and core.store.sync_pending("settings", "streak_restores") is None


def test_a_restore_without_any_history_is_refused(tmp_path):
    core = make_core(tmp_path, log=False, read=None)
    try:
        with opened(core) as client:
            refused = client.post("/api/streak/restore", json={"day": "2026-12-16"})
            assert (refused.status_code, refused.json()) == (409, NOT_RESTORABLE)
        assert saved(core) == [] and core.store.sync_pending("settings", "streak_restores") is None
    finally:
        core.store.close()


@pytest.mark.parametrize("body", [{}, {"day": "16 December"}, {"day": 20261216}, {"day": "2026-12-16", "uid": UID}])
def test_a_restore_of_another_shape_is_refused(core, body):
    with opened(core) as client:
        assert client.post("/api/streak/restore", json=body).status_code == 422
    assert saved(core) == []


def test_the_months_restore_used_on_another_pc_refuses_this_one(core):
    # Pressed on the other PC on 3 December and synced in; this window still offered the 16th.
    used = {"uid": UID, "day": "2026-12-02", "at": "2026-12-03T10:00:00+00:00"}
    assert core.apply_synced_setting("streak_restores", [used]) is True
    with opened(core) as client:
        refused = client.post("/api/streak/restore", json={"day": "2026-12-16"})
        assert (refused.status_code, refused.json()) == (409, NOT_RESTORABLE)
    assert saved(core) == [used] and core.store.sync_pending("settings", "streak_restores") is None


def test_undo_in_the_same_game_day_takes_the_restore_back(core):
    with opened(core) as client:
        assert client.post("/api/streak/restore", json={"day": "2026-12-16"}).status_code == 200
        core.store.sync_drop_lines()
        undone = client.delete("/api/streak/restore/2026-12-16")
        assert undone.status_code == 200
        assert set(undone.json()) == {"streak"}
        streak = undone.json()["streak"]
    assert streak == core.streak()
    assert (streak["now"], streak["offer"], streak["restores_left"]) == (0, {"day": "2026-12-16"}, 1)
    assert saved(core) == []
    assert core.store.sync_pending("settings", "streak_restores") is not None


def test_undo_on_the_next_game_day_is_refused(core):
    with opened(core) as client:
        assert client.post("/api/streak/restore", json={"day": "2026-12-16"}).status_code == 200
        core.clock.set(datetime(2026, 12, 18, 3, 0, tzinfo=UTC))  # 04:00 on the server: Friday's game day
        refused = client.delete("/api/streak/restore/2026-12-16")
        assert (refused.status_code, refused.json()) == (409, NOTHING_TO_UNDO)
    assert saved(core) == [MINE]


@pytest.mark.parametrize("day", ["2026-12-15", "2026-12-09", "x"])
def test_undo_of_a_day_not_restored_here_today_is_refused(tmp_path, day):
    core = make_core(tmp_path, restores=[NEWER, OTHER])
    try:
        with opened(core) as client:
            refused = client.delete(f"/api/streak/restore/{day}")
            assert (refused.status_code, refused.json()) == (409, NOTHING_TO_UNDO)
        assert saved(core) == [NEWER, OTHER]
    finally:
        core.store.close()


def test_an_entry_of_another_shape_or_account_survives_a_restore_and_its_undo(tmp_path):
    core = make_core(tmp_path, restores=[NEWER, OTHER])
    try:
        assert core.streak()["offer"] == {"day": "2026-12-16"}  # neither counts for this account
        with opened(core) as client:
            assert client.post("/api/streak/restore", json={"day": "2026-12-16"}).status_code == 200
            assert saved(core) == [NEWER, OTHER, MINE]
            assert client.delete("/api/streak/restore/2026-12-16").status_code == 200
        assert saved(core) == [NEWER, OTHER]
    finally:
        core.store.close()


# ------------------------------------------------------------------ the Ledger


def test_the_ledger_shows_the_restored_day_and_leaves_it_out_of_missed(core):
    before = core.ledger()["commissions"]
    by_day = {entry["day"]: entry["state"] for entry in before["days"]}
    assert by_day["2026-12-16"] == "missed" and before["missed"] == 1
    assert (before["streak_now"], before["longest"]) == (0, 15)
    core.restore_streak("2026-12-16")
    after = core.ledger()["commissions"]
    by_day = {entry["day"]: entry["state"] for entry in after["days"]}
    assert by_day["2026-12-16"] == "restored" and by_day["2026-12-15"] == "done"
    assert by_day["2026-12-17"] == "unknown" and by_day["2026-12-18"] == "future"  # today, still due
    assert after["missed"] == 0
    streak = core.streak()
    assert (after["streak_now"], after["longest"]) == (streak["now"], streak["longest"]) == (16, 16)
