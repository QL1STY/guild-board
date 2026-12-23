"""The demo's results of DPS tests: three teams of the demo's own characters and seventeen tests in the month before the
demo's day. Every number is made up; only the builds, and the three stats HoYoLAB would say the same, are the demo
account's."""
from __future__ import annotations

from dataclasses import asdict
from datetime import date, datetime, time, timedelta, timezone

from guildboard import mapresults
from guildboard.characters.demo import demo_builds
from guildboard.characters.reference import load_inventory
from guildboard.store import MapResultRow, Store

SEEDED = "results.demo_seeded"

# Each team's ids and the share of its damage each deals, then its tests: days before today, the team's DPS, and what is
# unlike a ranked test of 60 s on one target.
TEAMS: tuple[tuple[tuple[tuple[int, float], ...], tuple[tuple[int, int, str], ...]], ...] = (
    (
        ((10000133, 0.61), (10000150, 0.22), (10000148, 0.11), (10000124, 0.06)),
        ((29, 231_400, ""), (24, 238_950, ""), (19, 247_800, ""), (14, 236_100, "30 s"), (9, 252_300, ""),
         (5, 249_100, ""), (1, 261_750, "")),
    ),
    (
        ((10000122, 0.48), (10000119, 0.21), (10000125, 0.14), (10000116, 0.17)),
        ((27, 168_200, ""), (21, 171_900, ""), (16, 176_400, "not matched"), (11, 214_300, "3 targets"),
         (6, 191_800, "hidden"), (2, 189_250, "")),
    ),
    (
        ((10000108, 0.55), (10000110, 0.20), (10000115, 0.15), (10000121, 0.10)),
        ((23, 88_100, ""), (13, 91_750, ""), (8, 42_300, "stopped early"), (3, 95_200, "")),
    ),
)


def _stat(record: dict, prop: int) -> float:
    return next(float(str(item["final"]).rstrip("%")) for item in record["props"] if item["prop"] == prop)


def _report(team: tuple[tuple[int, float], ...], day: date, dps: int, kind: str, records: dict[str, dict]) -> dict:
    window, targets, whole = 30 if kind == "30 s" else 60, 3 if kind == "3 targets" else 1, kind != "stopped early"
    seconds = float(window) if whole else 27.4
    total = round(dps * seconds)
    damages = [round(total * share) for _, share in team[:-1]]
    damages.append(total - sum(damages))
    cards = []
    for index, ((ident, share), damage) in enumerate(zip(team, damages)):
        record = records[mapresults.key_of(ident)]
        hits = 40 + 17 * index
        stats = {name: _stat(record, prop) for name, prop in mapresults.PROPS.items()}
        if kind == "not matched" and index == 0:
            stats["crit_rate"] = round(stats["crit_rate"] + 4.0, 1)  # as a buff at the start of a test would
        cards.append({
            "id": ident, "damage": damage, "dps": round(damage / seconds), "biggest_hit": damage // (9 + index),
            "crits": round(hits * min(stats["crit_rate"], 100.0) / 100), "hits": hits, **stats,
            "atk": round(_stat(record, 2001)) + 120, "max_hp": round(_stat(record, 2000)),
        })
    return {
        "day": day.isoformat(), "window": window, "targets": targets, "whole": whole, "own": True, "seconds": seconds,
        "damage": total, "dps": dps, "crits": sum(c["crits"] for c in cards), "hits": sum(c["hits"] for c in cards),
        "characters": cards,
    }


def _build(card: dict, records: list[dict]) -> dict:
    """The demo's builds say 5 for every character: the rarity is the reference files', as HoYoLAB would say it."""
    rarity = next(c["rarity"] for c in load_inventory()["characters"] if c["key"] == mapresults.key_of(card["id"]))
    return {**mapresults.build_for(card, records), "rarity": rarity}


def seed(store: Store, uid: int, today: date) -> None:
    """Once: a result the player removed from the demo stays removed."""
    if store.meta(SEEDED) is not None:
        return
    records = asdict(demo_builds())["builds"]
    by_key = {mapresults.key_of(ident): record for ident in mapresults.NAMES for record in records
              if record["name"] == mapresults.NAMES[ident]}
    with store.transaction():
        for team, tests in TEAMS:
            for ago, dps, kind in tests:
                day = today - timedelta(days=ago)
                report = mapresults.check_report(_report(team, day, dps, kind, by_key))
                cards = [{**card, "build": _build(card, records)} for card in report["characters"]]
                store.keep_map_result(MapResultRow(
                    id=mapresults.result_id(report), uid=uid, read_at=datetime.combine(day, time(17, 40), timezone.utc),
                    day=report["day"], window=report["window"], targets=report["targets"], whole=report["whole"],
                    own=report["own"], seconds=report["seconds"], damage=report["damage"], dps=report["dps"],
                    crits=report["crits"], hits=report["hits"], team=mapresults.team_of(report), characters=cards,
                    hidden=kind == "hidden",
                ))
        store.set_meta(SEEDED, "1")
