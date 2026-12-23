"""The map's results before they are kept (the plan of the Results page, R1 and R2): the report's check, the id, the build
from what HoYoLAB had, `matched` and `extra`."""
import copy
import hashlib
import json
import re
from dataclasses import asdict
from pathlib import Path

import pytest

from guildboard import mapresults
from guildboard.characters.demo import demo_builds
from guildboard.characters.reference import load_inventory

ROOT = Path(__file__).resolve().parents[1]


def character(ident: int = 10000133, **changes) -> dict:
    return {
        "id": ident, "name": "Sandrone", "damage": 600000, "dps": 10000, "biggest_hit": 5000, "crits": 10, "hits": 20,
        "crit_rate": 79.4, "crit_dmg": 176.5, "atk": 2000, "max_hp": 20000, "energy_recharge": 122.7, **changes,
    }


def report(**changes) -> dict:
    return {
        "day": "2026-12-19", "window": 60, "targets": 1, "whole": True, "own": True, "seconds": 60.0, "damage": 900000,
        "dps": 15000, "crits": 15, "hits": 30,
        "characters": [character(), character(10000150, name="Odette", damage=300000, dps=5000, crits=5, hits=10)],
        **changes,
    }


def test_the_names_are_the_readers():
    source = (ROOT / "web" / "src" / "results" / "report.ts").read_text(encoding="utf-8")
    block = source[source.index("export const NAMES"):source.index("const IDS")]
    assert mapresults.NAMES == {10_000_000 + int(n): name for n, name in re.findall(r"(\d+): '([^']+)'", block)}


def test_every_name_but_the_travelers_and_manekins_is_a_character_of_the_inventory():
    keys = {item["key"] for item in load_inventory()["characters"]}
    assert {mapresults.NAMES[i] for i in mapresults.NAMES if mapresults.key_of(i) not in keys} == {"Traveler", "Manekin", "Manekina"}


def test_a_good_report_is_taken_with_the_maps_names_and_no_more():
    given = report(extra="x")
    given["characters"][0].update(name="<b>", picture="x", build={"constellation": 6})
    clean = mapresults.check_report(given)
    assert set(clean) == set(report()) | {"minute", "check"}
    assert (clean["minute"], clean["check"]) == (None, None)
    assert clean["characters"][0] == character()
    assert mapresults.check_report(report(day=None))["day"] is None


BAD = [
    ("day", "19 Dec 2026"), ("day", "2026-13-01"), ("day", 5), ("window", 45), ("window", True), ("targets", 2), ("targets", None),
    ("whole", 1), ("own", "yes"), ("seconds", 0), ("seconds", float("nan")), ("seconds", "60"), ("seconds", 10**9), ("damage", -1),
    ("damage", 1.5), ("damage", 10**20), ("dps", True), ("crits", 31), ("hits", -1), ("characters", []), ("characters", "four"),
    ("characters", [character(), character()]), ("characters", [character(10000001)]), ("characters", [character(133)]),
    ("characters", [character(i) for i in (10000133, 10000150, 10000148, 10000124, 10000122)]), ("characters", [None]),
]


@pytest.mark.parametrize("name,value", BAD)
def test_a_report_with_a_wrong_value_is_refused(name, value):
    assert mapresults.check_report(report(**{name: value})) is None


@pytest.mark.parametrize("name,value", [
    ("id", "10000133"), ("id", True), ("damage", None), ("dps", -5), ("biggest_hit", 1.5), ("crits", 21), ("crit_rate", float("inf")),
    ("crit_dmg", "176.5%"), ("energy_recharge", -1), ("atk", True), ("max_hp", 10**30),
])
def test_a_report_with_a_wrong_character_is_refused(name, value):
    assert mapresults.check_report(report(characters=[character(**{name: value})])) is None


def test_a_missing_value_and_what_is_no_report_are_refused():
    for name in report():
        given = report()
        del given[name]
        assert mapresults.check_report(given) is None, name
    for name in character():
        if name != "name":  # the core writes the name itself
            given = character()
            del given[name]
            assert mapresults.check_report(report(characters=[given])) is None, name
    for value in (None, [], "report", 5):
        assert mapresults.check_report(value) is None


def test_the_id_is_of_the_page_whatever_the_order_of_its_cards():
    clean = mapresults.check_report(report())
    text = "2026-12-19|60|1|900000|15000|10000133:600000,10000150:300000"
    assert mapresults.result_id(clean) == hashlib.sha256(text.encode()).hexdigest()[:32]
    turned = dict(clean, characters=clean["characters"][::-1])
    assert mapresults.result_id(turned) == mapresults.result_id(clean)
    assert mapresults.team_of(turned) == "10000133-10000150"
    assert mapresults.result_id(dict(clean, day=None)) == hashlib.sha256(("|" + text.partition("|")[2]).encode()).hexdigest()[:32]


RECORDS = json.loads(json.dumps(asdict(demo_builds())))["builds"]


def test_the_build_is_what_hoyolab_had_for_the_character():
    build = mapresults.build_for(character(), RECORDS)
    assert build == {
        "constellation": 2, "level": 90, "rarity": 5,
        "weapon": {"name": "A Teaspoon of Transcendence", "rarity": 5, "refinement": 1},
        "sets": build["sets"], "matched": True,
    }
    assert build["sets"][0]["name"] == "Disenchantment in Deep Shadow" and sum(s["pieces"] for s in build["sets"]) == 5


def test_a_record_is_found_by_its_id_and_else_by_its_name():
    real = copy.deepcopy(RECORDS[0])
    real["id"], real["name"] = 10000133, "a name in another language"
    assert mapresults.build_for(character(), [real])["constellation"] == 2
    # A record under the same number that is plainly another character's is not taken (the demo numbers its own from 1).
    assert mapresults.build_for(character(10000002, name="Ayaka"), RECORDS) is None
    assert mapresults.build_for(character(10000005, name="Traveler"), RECORDS) is None


@pytest.mark.parametrize("field,value,matched", [
    ("crit_rate", 79.55, True), ("crit_rate", 79.6, False), ("crit_dmg", 176.3, False), ("energy_recharge", 122.55, True),
    ("energy_recharge", 100.0, False), ("atk", 1, True), ("max_hp", 1, True),
])
def test_matched_compares_crit_and_recharge_within_015(field, value, matched):
    assert mapresults.build_for(character(**{field: value}), RECORDS)["matched"] is matched


def test_matched_is_null_when_hoyolab_has_no_such_number():
    record = copy.deepcopy(RECORDS[0])
    record["props"] = [prop for prop in record["props"] if prop["prop"] != 23]
    assert mapresults.build_for(character(), [record])["matched"] is None
    record["props"] = [{"prop": 20, "final": "much"}, None, {"prop": 22}]
    assert mapresults.build_for(character(), [record])["matched"] is None


@pytest.mark.parametrize("change", [
    {"weapon": None}, {"weapon": {"name": "x"}}, {"constellation": "two"}, {"level": None}, {"rarity": True}, {"pieces": "none"},
    {"pieces": [None, 5]}, {"props": 7}, {"id": None, "name": None},
])
def test_an_odd_record_gives_no_build_or_a_part_of_one_and_never_fails(change):
    record = {**copy.deepcopy(RECORDS[0]), **change}
    build = mapresults.build_for(character(), [record, "not a record", None])
    assert build is None or set(build) == {"constellation", "level", "weapon", "sets", "rarity", "matched"}
    if set(change) & {"weapon", "constellation", "level", "rarity", "id"}:
        assert build is None
    assert mapresults.build_for(character(), None) is None


def _with_build(constellation: int, rarity: int = 5, weapon: int = 5, refinement: int = 1) -> dict:
    return character(build={"constellation": constellation, "rarity": rarity, "weapon": {"rarity": weapon, "refinement": refinement}})


def test_extra_sums_the_copies_of_the_five_stars():
    assert mapresults.extra([_with_build(2, refinement=3), _with_build(1, weapon=4, refinement=5), _with_build(6, rarity=4)]) == 5
    assert mapresults.extra([_with_build(0), _with_build(0)]) == 0
    assert mapresults.extra([_with_build(2), character(build=None)]) is None
    traveler = {**_with_build(6, refinement=2), "id": 10000005}
    assert mapresults.extra([traveler, _with_build(1)]) == 2  # the Traveler's constellations come free, the weapon's copies do not


def test_only_a_whole_own_sixty_second_single_target_test_counts():
    assert mapresults.counts(60, 1, True, True)
    for case in ((30, 1, True, True), (0, 1, True, True), (60, 3, True, True), (60, 1, False, True), (60, 1, True, False)):
        assert not mapresults.counts(*case)


def test_the_minute_and_the_check_are_taken_when_the_page_has_them():
    clean = mapresults.check_report(report(minute=29867442, check="4825260363229385"))
    assert (clean["minute"], clean["check"]) == (29867442, "4825260363229385")
    assert mapresults.check_report(report(minute=None, check=None))["check"] is None
    assert mapresults.result_id(clean) == mapresults.result_id(mapresults.check_report(report()))  # the id's rule stays


@pytest.mark.parametrize("name,value", [
    ("minute", -1), ("minute", 1.5), ("minute", True), ("minute", "29867442"), ("minute", 10**10), ("check", "4825 2603 6322 9385"),
    ("check", "482526036322938"), ("check", "48252603632293855"), ("check", 4825260363229385), ("check", "482526036322938a"),
    ("check", "\u0664" * 16),
])
def test_a_minute_or_a_check_of_a_wrong_shape_is_refused(name, value):
    assert mapresults.check_report(report(**{name: value})) is None
