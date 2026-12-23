"""The store's side of the map's results (the plan of the Results page, R2): the table, its functions, and its place in sync."""
import json
import sqlite3
from datetime import datetime, timedelta, timezone

from guildboard.cloud.sync import BY_TABLE, apply_rows, events_of, read_row
from guildboard.store import MIGRATIONS, MapResultRow, Store

NOW = datetime(2026, 12, 20, 12, 0, tzinfo=timezone.utc)
UID = 700000001
LATER = (datetime.now(timezone.utc) + timedelta(hours=1)).isoformat()


def a_character(ident: int = 10000133, **changes) -> dict:
    return {
        "id": ident, "name": "Sandrone", "damage": 600000, "dps": 10000, "biggest_hit": 5000, "crits": 10, "hits": 20,
        "crit_rate": 71.3, "crit_dmg": 180.0, "atk": 2000, "max_hp": 20000, "energy_recharge": 120.0, "build": None,
        **changes,
    }


def a_row(ident: str = "a" * 32, **changes) -> MapResultRow:
    values = dict(
        id=ident, uid=UID, day="2026-12-19", read_at=NOW, window=60, targets=1, whole=True, own=True, seconds=60.0,
        damage=600000, dps=10000, crits=10, hits=20, team="10000133", characters=[a_character()], hidden=False,
    )
    values.update(changes)
    return MapResultRow(**values)


def test_a_result_is_kept_once_and_the_second_time_is_known(store):
    assert store.keep_map_result(a_row()) is True
    assert store.keep_map_result(a_row(read_at=NOW + timedelta(hours=1), dps=1)) is False
    assert store.map_result("a" * 32) == a_row()
    assert store.map_result("b" * 32) is None


def test_the_list_is_newest_first_by_the_tests_day_and_then_when_it_was_read(store):
    store.keep_map_result(a_row("a" * 32, day="2026-12-10", read_at=NOW))
    store.keep_map_result(a_row("b" * 32, day="2026-12-19", read_at=NOW - timedelta(days=1)))
    store.keep_map_result(a_row("c" * 32, day=None, read_at=NOW - timedelta(days=30)))
    store.keep_map_result(a_row("d" * 32, day="2026-12-19", read_at=NOW))
    store.keep_map_result(a_row("e" * 32, uid=5))
    assert [row.id[0] for row in store.map_results((UID,))] == ["d", "b", "a", "c"]
    assert len(store.map_results()) == 5


def test_the_best_of_a_team_counts_only_whole_own_sixty_second_single_target_tests(store):
    assert store.map_team_best("10000133", (UID,)) is None
    store.keep_map_result(a_row("a" * 32, dps=100, hidden=True))  # hidden is from others: it is still the player's record
    for index, changes in enumerate(({"window": 30}, {"targets": 3}, {"whole": False}, {"own": False}, {"team": "1"}, {"uid": 5})):
        store.keep_map_result(a_row(f"{index}" * 32, dps=900 + index, **changes))
    assert store.map_team_best("10000133", (UID,)) == 100


def test_a_result_is_hidden_and_removed(store):
    store.keep_map_result(a_row())
    assert store.set_map_result_hidden("a" * 32, True) is True
    assert store.map_result("a" * 32).hidden is True
    assert store.remove_map_result("a" * 32) is True
    assert store.map_result("a" * 32) is None
    assert store.remove_map_result("a" * 32) is False and store.set_map_result_hidden("a" * 32, False) is False


def test_the_upgrade_from_the_last_schema_gains_the_table_after_a_backup(tmp_path):
    assert len(MIGRATIONS) == 19
    path = tmp_path / "guildboard.db"
    old = sqlite3.connect(path)
    old.executescript("".join(MIGRATIONS[:17]))
    old.execute("PRAGMA user_version = 17")
    old.commit()
    old.close()
    store = Store.open(path, tmp_path / "backups", NOW)
    assert store.map_results() == [] and store.sync_outbox(10) == []
    store.keep_map_result(a_row())
    assert [(line.kind, line.deleted) for line in store.sync_outbox(10)] == [("map_results", False)]
    store.close()
    assert len(list((tmp_path / "backups").glob("guildboard-auto-v17-*.db"))) == 1


def test_a_result_goes_to_another_pc_and_comes_back_the_same(store):
    store.keep_map_result(a_row())
    key = json.dumps(["a" * 32])
    data = read_row(store, "map_results", key.replace(" ", ""))
    assert data is not None and "id" not in data
    other = Store.in_memory()
    row = {"kind": "map_results", "row_key": key, "data": data, "deleted": False, "edited_at": LATER}
    assert apply_rows(other, [row]) == {"map_results"}
    assert other.map_result("a" * 32) == a_row() and other.sync_outbox(10) == []
    assert apply_rows(other, [{**row, "data": {}, "deleted": True}]) == {"map_results"}
    assert other.map_results() == []
    other.close()
    assert events_of(["map_results"]) == {"results_changed"} and BY_TABLE["map_results"].key == ("id",)


BUILD = {
    "constellation": 2, "level": 90, "rarity": 5, "weapon": {"name": "Made Up", "rarity": 5, "refinement": 1},
    "sets": [{"name": "Made Up Too", "pieces": 4}], "matched": True,
}


def test_what_hoyolab_said_of_a_character_stays_on_this_pc(store):
    """No answer of HoYoLAB's goes to the online account (CLAUDE.md), and a build is made of one."""
    store.keep_map_result(a_row(characters=[a_character(build=BUILD)]))
    key = '["' + "a" * 32 + '"]'
    data = read_row(store, "map_results", key)
    assert json.loads(data["characters"]) == [a_character()] and "Made Up" not in json.dumps(data)
    # Another PC hides the result: that comes here, and the build this PC has stays.
    row = {"kind": "map_results", "row_key": key, "data": {**data, "hidden": 1}, "deleted": False, "edited_at": LATER}
    assert apply_rows(store, [row]) == {"map_results"}
    assert store.map_result("a" * 32) == a_row(characters=[a_character(build=BUILD)], hidden=True)
    assert apply_rows(store, [row]) == set()  # the same again changes nothing


def test_a_synced_result_that_the_page_could_not_read_is_left_out(store):
    good = Store.in_memory()
    good.keep_map_result(a_row())
    data = read_row(good, "map_results", '["' + "a" * 32 + '"]')
    good.close()
    for column, value in (
        ("characters", "[]"), ("characters", "{}"), ("characters", '[{"id": 1}]'), ("characters", json.dumps([a_character(damage="x")])),
        ("characters", json.dumps([a_character(build={"constellation": 1})])), ("day", "yesterday"), ("read_at", "now"),
        ("seconds", "60"), ("damage", 1.5),
    ):
        row = {"kind": "map_results", "row_key": '["' + "a" * 32 + '"]', "data": {**data, column: value}, "edited_at": LATER}
        assert apply_rows(store, [row]) == set(), (column, value)
    assert store.map_results() == []
    whole_number = {"kind": "map_results", "row_key": '["' + "a" * 32 + '"]', "data": {**data, "seconds": 60}, "edited_at": LATER}
    assert apply_rows(store, [whole_number]) == {"map_results"}  # a REAL column takes a whole number


def test_schema_19_keeps_what_is_there_with_no_minute_or_check(tmp_path):
    path = tmp_path / "guildboard.db"
    old = sqlite3.connect(path)
    old.executescript("".join(MIGRATIONS[:18]))
    old.execute("PRAGMA user_version = 18")
    old.execute(
        "INSERT INTO map_results (id, uid, day, read_at, window, targets, whole, own, seconds, damage, dps, crits, hits, team, "
        "characters, hidden) VALUES (?, 1, NULL, '2026-12-20T12:00:00+00:00', 60, 1, 1, 1, 60, 1, 1, 0, 0, '10000133', ?, 0)",
        ("a" * 32, json.dumps([a_character()])),
    )
    old.execute("DELETE FROM sync_outbox")
    old.commit()
    old.close()
    store = Store.open(path, tmp_path / "backups", NOW)
    row = store.map_result("a" * 32)
    assert (row.minute, row.check_digits) == (None, None) and store.sync_outbox(10) == []
    store.set_map_result_hidden("a" * 32, True)  # the triggers were made again
    assert [(line.kind, line.deleted) for line in store.sync_outbox(10)] == [("map_results", False)]
    store.close()


def test_the_minute_and_the_check_go_to_another_pc(store, tmp_path):
    given = a_row(minute=29867442, check_digits="4825260363229385")
    store.keep_map_result(given)
    key = json.dumps(["a" * 32])
    data = read_row(store, "map_results", key)
    assert (data["minute"], data["check_digits"]) == (29867442, "4825260363229385")
    other = Store.open(tmp_path / "other.db", tmp_path / "b", NOW)
    row = {"kind": "map_results", "row_key": key, "data": data, "deleted": False, "edited_at": LATER}
    assert apply_rows(other, [row]) == {"map_results"}
    assert other.map_result("a" * 32) == given
    wrong = (("check_digits", "4825 2603"), ("check_digits", 4825), ("minute", -1), ("minute", 10**10))
    for index, (column, value) in enumerate(wrong):
        third = Store.open(tmp_path / f"third-{index}.db", tmp_path / "b", NOW)
        assert apply_rows(third, [{**row, "data": {**data, column: value}}]) == set()
        third.close()
    other.close()
