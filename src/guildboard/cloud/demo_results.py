"""The demo's stand-in for the server of the rankings (the plan of the Results page, part 2): the server's functions as far as
the demo needs them, in memory, with made-up players. It has no client, so the demo contacts nothing. Every name, tag and
number here is made up; the friends are the demo's three."""
from __future__ import annotations

import random
from dataclasses import asdict
from datetime import timedelta
from typing import Any, Mapping

from guildboard import mapresults
from guildboard.characters.demo import demo_builds
from guildboard.clock import Clock

# The demo's friends and the teams of its own results they have one of too, by the team's place in mapresults_demo.TEAMS.
FRIENDS = (("Riley", "7687", (0, 1)), ("Kira", "0412", (0, 2)), ("Milo", "3391", (2,)))
# Players who are nobody: each name is two made-up halves.
_FIRST = ("Amber", "Quiet", "Paper", "Cobalt", "Maple", "Lucky", "Sleepy", "Copper", "Winter", "Ivory")
_LAST = ("Lantern", "Sparrow", "Teacup", "Compass", "Pebble", "Mitten", "Harbor", "Biscuit")
STRANGERS = {0: 143, 1: 87, 2: 61}  # how many strangers have each of the demo's three teams
# A made-up DPS in the middle of each team's players, and how far they go to either side of it.
MIDDLE = {0: 236_000, 1: 181_000, 2: 90_000}
SHOWN_ROWS = 100


class DemoServer:
    def __init__(self, clock: Clock, name: str, tag: str) -> None:
        self._clock = clock
        self._me = (name, tag)
        self._friends = self._everyone = False
        self._mine: dict[tuple[str, bool], dict[str, Any]] = {}  # (team, with a check) -> the result that went up
        self._weapons: dict[str, Any] | None = None

    async def rpc(self, name: str, args: Mapping[str, Any]) -> Any:
        if name == "results_sharing":
            self._friends, self._everyone = bool(args["p_friends"]), bool(args["p_everyone"])
            if not (self._friends or self._everyone):
                self._mine.clear()
            return None
        if name == "results_put":
            result = args["p_result"]
            key = (result["team"], result["check"] is not None and result["minute"] is not None)
            held = self._mine.get(key)
            if held is not None and held["dps"] > result["dps"]:
                return "lower"
            self._mine[key] = result
            return "kept"
        if name == "results_drop":
            for checked in (True, False):
                self._mine.pop((args["p_team"], checked), None)
            return None
        if name == "results_teams":
            return {"teams": self._teams(args["p_scope"], args["p_max_extra"], args["p_matched_only"])}
        if name == "results_team":
            return self._team(args["p_scope"], args["p_team"], args["p_max_extra"], args["p_matched_only"])
        raise AssertionError(name)

    # ------------------------------------------------------------------ the made-up players
    def _teams_of_the_demo(self) -> list[str]:
        from guildboard.mapresults_demo import TEAMS  # here: it reads the store's rows, which this module has no part in

        return ["-".join(str(ident) for ident in sorted(ident for ident, _ in team)) for team, _ in TEAMS]

    def _weapon(self, ident: int, rng: random.Random) -> dict[str, Any]:
        if self._weapons is None:
            self._weapons = {record["name"]: record["weapon"] for record in asdict(demo_builds())["builds"]}
        weapon = self._weapons.get(mapresults.NAMES[ident]) or {"name": "Favonius Sword", "rarity": 4}
        return {"name": weapon["name"], "rarity": weapon["rarity"], "refinement": rng.choice((1, 1, 1, 2, 5))}

    def _player(self, team: str, index: int, name: str, tag: str, friend: bool) -> dict[str, Any]:
        """One made-up player's result with a team: the same every time it is asked."""
        rng = random.Random(f"{team}|{name}#{tag}")
        extra = rng.choice((0, 0, 0, 1, 1, 2, 3, 4, 6, 9, 13))
        dps = int(MIDDLE[index] * (0.72 + rng.random() * 0.45 + extra * 0.018))
        ids = [int(part) for part in team.split("-")]
        shares = [rng.random() + (2.5 if place == 0 else 0.2) for place in range(len(ids))]
        cards = [
            {
                "id": ident, "damage": int(dps * 60 * share / sum(shares)), "constellation": min(extra, 6) if place == 0 else 0,
                "weapon": self._weapon(ident, rng),
            }
            for place, (ident, share) in enumerate(zip(ids, shares))
        ]
        day = (self._clock.now() - timedelta(days=rng.randrange(1, 40))).date().isoformat()
        return {
            "name": name, "tag": tag, "mine": False, "friend": friend, "dps": dps, "day": day,
            "extra": extra, "matched": rng.choice((True, True, True, True, False, None)),
            "checked": not friend or rng.random() > 0.4, "characters": cards,
        }

    def _own(self, result: Mapping[str, Any]) -> dict[str, Any]:
        cards = result["characters"]
        matched = [card["build"]["matched"] for card in cards]
        return {
            "name": self._me[0], "tag": self._me[1], "mine": True, "friend": True, "dps": result["dps"],
            "day": result["day"], "extra": mapresults.extra(cards),
            "matched": False if False in matched else True if all(value is True for value in matched) else None,
            "checked": True,
            "characters": [
                {"id": card["id"], "damage": card["damage"], "constellation": card["build"]["constellation"],
                 "weapon": card["build"]["weapon"]}
                for card in cards
            ],
        }

    def _ranked(self, scope: str, team: str, max_extra: int | None, matched: bool) -> list[dict[str, Any]]:
        """Every player of a ranking with this team, the highest first, each with their place."""
        teams = self._teams_of_the_demo()
        rows = []
        if team in teams:
            index = teams.index(team)
            rows = [self._player(team, index, name, tag, True) for name, tag, has in FRIENDS if index in has]
            if scope == "everyone":
                rows = [row for row in rows if row["checked"]]
                rows += [
                    self._player(team, index, f"{_FIRST[n % len(_FIRST)]} {_LAST[n // len(_FIRST) % len(_LAST)]}",
                                 f"{(n * 4111 + 1009 * index + 617) % 10000:04d}", False)
                    for n in range(STRANGERS[index])
                ]
        own = [self._mine[(team, checked)] for checked in (True, False) if (team, checked) in self._mine]
        if own and (self._friends if scope == "friends" else self._everyone):
            rows.append(self._own(max(own, key=lambda result: result["dps"])))
        rows = [
            row for row in rows
            if (max_extra is None or row["extra"] <= max_extra) and (not matched or row["matched"] is True)
        ]
        rows.sort(key=lambda row: (-row["dps"], row["name"], row["tag"]))
        return [{**row, "place": place} for place, row in enumerate(rows, start=1)]

    def _teams(self, scope: str, max_extra: int | None, matched: bool) -> list[dict[str, Any]]:
        found = []
        for team in dict.fromkeys([*self._teams_of_the_demo(), *(team for team, _ in self._mine)]):
            rows = self._ranked(scope, team, max_extra, matched)
            if not rows:
                continue
            mine = next((row for row in rows if row["mine"]), None)
            found.append({
                "team": team, "characters": [int(part) for part in team.split("-")], "players": len(rows),
                "best": {name: rows[0][name] for name in ("dps", "name", "mine")},
                "my_place": None if mine is None else mine["place"], "my_dps": None if mine is None else mine["dps"],
            })
        return sorted(found, key=lambda item: -item["best"]["dps"])

    def _team(self, scope: str, team: str, max_extra: int | None, matched: bool) -> dict[str, Any]:
        rows = self._ranked(scope, team, max_extra, matched)
        mine = next((row["place"] for row in rows if row["mine"]), None)
        near = () if mine is None else (mine - 1, mine, mine + 1)
        return {
            "team": team, "players": len(rows), "my_place": mine,
            "rows": [row for row in rows if row["place"] <= SHOWN_ROWS or row["place"] in near],
            "dots": [[row["dps"], row["extra"]] for row in rows],
        }
