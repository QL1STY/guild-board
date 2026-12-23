"""The Results page's model (the plan of the Results page, R5) and the message that says what became of a result (R3): the
kept results by team, each team's tests newest first and its best, and what a card shows of each character."""
from __future__ import annotations

from datetime import datetime
from typing import Any, Callable, Sequence

from guildboard import mapresults
from guildboard.store import MapResultRow, iso

FIELDS = ("day", "window", "targets", "whole", "own", "seconds", "damage", "dps", "crits", "hits", "minute")


def message(
    outcome: str, *, dps: int | None = None, characters: Sequence[int] = (), by: int | None = None, best: int | None = None,
    at: datetime | None = None, place: int | None = None, players: int | None = None,
) -> dict[str, Any]:
    """R3's message. `by` is how far above the old record a record is, or how far under it a kept result is; `best` the
    team's record with this result counted; `at` when a known result was read first; `place` and `players` the player's
    place among everyone with this team, where the server said it (part 2)."""
    return {
        "outcome": outcome, "dps": dps, "characters": list(characters), "by": by, "best": best,
        "at": None if at is None else iso(at), "place": place, "players": players,
    }


def _counts(row: MapResultRow) -> bool:
    return mapresults.counts(row.window, row.targets, row.whole, row.own)


def _test(row: MapResultRow) -> dict[str, Any]:
    return {
        "id": row.id, "read_at": iso(row.read_at), **{name: getattr(row, name) for name in FIELDS}, "check": row.check_digits,
        "characters": row.characters, "counts": _counts(row), "extra": mapresults.extra(row.characters), "hidden": row.hidden,
    }


def build_results(
    rows: Sequence[MapResultRow], *, enabled: bool, hotkey: str, hotkey_state: str,
    character: Callable[[int], dict[str, Any]], sharing: dict[str, Any],
) -> dict[str, Any]:
    """`rows` are newest first, so the teams come in the order of their newest test. A team's characters stand as on the
    cards of that test; its best is the earliest of its highest results that count."""
    teams: dict[str, list[MapResultRow]] = {}
    for row in rows:
        teams.setdefault(row.team, []).append(row)
    models = []
    for team, tests in teams.items():
        ranked = [row for row in reversed(tests) if _counts(row)]
        best = max(ranked, key=lambda row: row.dps, default=None)
        models.append({
            "team": team,
            "characters": [character(card["id"]) for card in tests[0].characters],
            "best": None if best is None else best.id,
            "tests": [_test(row) for row in tests],
        })
    return {"enabled": enabled, "hotkey": hotkey, "hotkey_state": hotkey_state, "teams": models, "sharing": sharing}
