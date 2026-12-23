"""The online rankings of the map's results (the plan of the Results page, part 2, Q1 to Q4): the one module that sends a
result to the server, and the one that reads what others sent.

With both switches off nothing of a result goes to the rankings. With one on, of each team the best result that counts and is
not hidden goes up, and beside it the best that has a check when that is another one, so that an old best without a check
keeps no checked result out of everyone's ranking; each only with what HoYoLAB had for its characters, as Q1's fields and no
others (`payload`). The server keeps one row of each of the two classes. What is on the server is brought to what should be
there by `Results.reconcile`. What the server answers is untrusted: every name, number and id is checked before a page gets
it."""
from __future__ import annotations

import asyncio
import json
import logging
import re
from contextlib import nullcontext
from dataclasses import dataclass
from typing import Any, Awaitable, Callable, ContextManager, Mapping, Sequence

from guildboard import mapresults
from guildboard.cloud.client import CloudRefused
from guildboard.store import MapResultRow

log = logging.getLogger(__name__)

SCOPES = ("friends", "everyone")
# The server's refusals of one result, each with what the player reads beside it.
REFUSALS = {
    "bad_result": "The server could not accept this result's numbers.",
    "result_taken": "This result was already sent from another account, or from one that was deleted.",
    "wrong_check": "The check on this result did not match, so it was not shared.",
    "results_blocked": "The owner of the online server has blocked this result or this account from the rankings.",
}
# What it says of one it judged: kept, or not as good as the one it holds; and the same for one that came with a check it did
# not take (more than a day old), which it holds with those that have none.
ANSWERS = ("kept", "lower", "unchecked", "lower_unchecked")
TOO_MANY_SECONDS = 3600  # after `too_many`, no result is sent for this long
AWAY_SECONDS = 300  # after a refusal of another kind, as of a server without these functions, the next try
KEPT_SECONDS = 60  # an answer about a ranking is read again after this long
KEPT_ANSWERS = 200
# The store's `meta`: for each online account that this PC told that it shares, until it told it that it does not, a record of
#   friends, everyone   the switches, as this PC told them last
#   up                  team -> the ids of what the server holds of it
#   lower               id -> team of what the server had a better one for
#   refused             id -> the server's code
#   unchecked           id -> true for what came with a check that the server did not take: it stands with those that have none
#   down                team -> a number, for the teams of which this PC cannot say what the server holds, or knows that it
#                       holds what it must not: a result hidden or removed, one sent with no answer yet, one that has a check
#                       it had not. Such a team is taken down whole before anything of it is sent. Each mark is a new number,
#                       and only the answer to a request made for that number takes it away: one set meanwhile stays.
STATE = "results_online"
MARKS = ("up", "lower", "refused", "unchecked")  # what is only known within a session
MAX_TEAMS, MAX_ROWS, MAX_DOTS = 400, 200, 1000  # 200 teams, and after them the player's own that did not come so far
MAX_PLAYERS = 10**9
MAX_EXTRA = 1000
_TAG = re.compile(r"[0-9]{4}")


@dataclass(frozen=True)
class ResultsSeam:
    """What the core hands in: the store's `meta`, the account's results, the two switches and a character's card."""

    meta: Callable[[str], str | None]
    set_meta: Callable[[str, str], None]
    drop_meta: Callable[[str], None]
    rows: Callable[[], Sequence[MapResultRow]]
    switches: Callable[[], tuple[bool, bool]]  # share with friends, share with everyone
    character: Callable[[int], dict[str, Any]]
    turned_off: Callable[[bool, bool], None]  # the switches as another PC left them: kept here, with nothing sent for it
    scope: Callable[[], ContextManager[Any]] = nullcontext  # the cards of one answer are read once


# ------------------------------------------------------------------ what goes up (Q1)


def _tenths(value: float) -> int:
    return int(round(value * 10))


def _build(build: Mapping[str, Any]) -> dict[str, Any]:
    """R2's build, field by field: nothing else a stored build may hold goes with it."""
    return {
        **{name: build[name] for name in ("constellation", "level", "rarity", "matched")},
        "weapon": {name: build["weapon"][name] for name in ("name", "rarity", "refinement")},
        "sets": [{"name": item["name"], "pieces": item["pieces"]} for item in build["sets"]],
    }


def payload(row: MapResultRow) -> dict[str, Any]:
    """A result as it goes up, Q1's fields and no others. It counts, and every character has its build."""
    return {
        "id": row.id, "team": row.team, "day": row.day, "minute": row.minute, "check": row.check_digits,
        "mode": 1, "window": 60, "targets": 1, "whole": True, "seconds10": _tenths(row.seconds), "damage": row.damage,
        "dps": row.dps,
        "characters": [
            {
                **{name: card[name] for name in ("id", "damage", "biggest_hit", "crits", "hits")},
                "crit_rate10": _tenths(card["crit_rate"]), "crit_dmg10": _tenths(card["crit_dmg"]),
                "atk": card["atk"], "max_hp": card["max_hp"], "recharge10": _tenths(card["energy_recharge"]),
                "build": _build(card["build"]),
            }
            for card in sorted(row.characters, key=lambda card: card["id"])
        ],
    }


def _eligible(row: MapResultRow) -> bool:
    return not row.hidden and mapresults.counts(row.window, row.targets, row.whole, row.own)


def _has_check(row: MapResultRow, unchecked: Mapping[str, Any]) -> bool:
    """The class the server has it in: with a check that it took, or without."""
    return row.check_digits is not None and row.minute is not None and row.id not in unchecked


def _complete(row: MapResultRow) -> bool:
    return all(card.get("build") is not None for card in row.characters)


def _record(value: Any) -> dict[str, Any]:
    """An account's record of STATE, whole whatever the store held."""
    value = value if isinstance(value, Mapping) else {}

    def of(name: str, fits: Callable[[Any], bool]) -> dict[str, Any]:
        held = value.get(name)
        return {one: what for one, what in held.items() if fits(what)} if isinstance(held, Mapping) else {}

    return {
        "friends": value.get("friends") is True, "everyone": value.get("everyone") is True,
        "up": of("up", lambda ids: isinstance(ids, list) and all(isinstance(ident, str) for ident in ids)),
        "lower": of("lower", lambda team: isinstance(team, str)), "refused": of("refused", lambda code: isinstance(code, str)),
        "unchecked": of("unchecked", lambda mark: mark is True), "down": of("down", _int),
    }


# ------------------------------------------------------------------ what comes from the server


def _int(value: Any, low: int = 0, high: int = mapresults.MAX_NUMBER) -> bool:
    return isinstance(value, int) and not isinstance(value, bool) and low <= value <= high


def _or_none(value: Any, fits: Callable[[Any], bool]) -> Any:
    return value if value is not None and fits(value) else None


def _text(value: Any, longest: int) -> bool:
    return isinstance(value, str) and 0 < len(value) <= longest and value.isprintable() and value.strip() != ""


def _place(value: Any) -> bool:
    return _int(value, 1, MAX_PLAYERS)


def _items(value: Any, top: int) -> list[Any]:
    return value[:top] if isinstance(value, list) else []


def _team_ids(team: Any) -> list[int] | None:
    """The ids a team's key names, when it is one as R2 writes it, of characters this version knows."""
    if not isinstance(team, str) or len(team) > 40:
        return None
    parts = team.split("-")
    if not 1 <= len(parts) <= 4 or not all(part.isascii() and part.isdigit() for part in parts):
        return None
    ids = [int(part) for part in parts]
    if len(set(ids)) != len(ids) or "-".join(str(ident) for ident in sorted(ids)) != team:
        return None
    return ids if all(ident in mapresults.NAMES for ident in ids) else None


def _listed(value: Any, seam: ResultsSeam) -> dict[str, Any] | None:
    """A team of `results_teams`."""
    if not isinstance(value, Mapping):
        return None
    ids, best = _team_ids(value.get("team")), value.get("best")
    cards = value.get("characters")
    if ids is None or not isinstance(cards, list) or not all(_int(card) for card in cards) or sorted(cards) != sorted(ids):
        return None
    if not isinstance(best, Mapping) or not _int(best.get("dps")) or not _text(best.get("name"), 40):
        return None
    if not _int(value.get("players"), 1, MAX_PLAYERS):
        return None
    return {
        "team": value["team"], "characters": [seam.character(ident) for ident in cards], "players": value["players"],
        "best": {"dps": best["dps"], "name": best["name"], "mine": best.get("mine") is True},
        "my_place": _or_none(value.get("my_place"), _place), "my_dps": _or_none(value.get("my_dps"), _int),
    }


def _card(value: Any, seam: ResultsSeam) -> dict[str, Any] | None:
    """A character of a ranking's row."""
    if not isinstance(value, Mapping):
        return None
    ident, weapon = value.get("id"), value.get("weapon")
    if not _int(ident) or ident not in mapresults.NAMES or not _int(value.get("damage")):
        return None
    if not _int(value.get("constellation"), 0, 6) or not isinstance(weapon, Mapping):
        return None
    if not (_text(weapon.get("name"), 100) and _int(weapon.get("rarity"), 1, 5) and _int(weapon.get("refinement"), 1, 5)):
        return None
    return {
        **seam.character(ident), "damage": value["damage"], "constellation": value["constellation"],
        "weapon": {name: weapon[name] for name in ("name", "rarity", "refinement")},
    }


def _row(value: Any, seam: ResultsSeam) -> dict[str, Any] | None:
    """A player of a team's table: the name and tag alone say who, with no picture."""
    if not isinstance(value, Mapping):
        return None
    name, tag, day, matched = value.get("name"), value.get("tag"), value.get("day"), value.get("matched")
    if not _place(value.get("place")) or not _text(name, 40) or not isinstance(tag, str) or _TAG.fullmatch(tag) is None:
        return None
    if not _int(value.get("dps")) or (day is not None and not mapresults.is_day(day)):
        return None
    found = value.get("characters")
    cards = [_card(card, seam) for card in found] if isinstance(found, list) and 1 <= len(found) <= 4 else [None]
    if any(card is None for card in cards):
        return None
    return {
        "place": value["place"], "name": name, "tag": tag, "mine": value.get("mine") is True,
        "dps": value["dps"], "day": day, "extra": _or_none(value.get("extra"), lambda x: _int(x, 0, MAX_EXTRA)),
        "matched": matched if isinstance(matched, bool) else None, "checked": value.get("checked") is True,
        "characters": cards,
    }


def _dot(value: Any) -> list[int | None] | None:
    if not isinstance(value, list) or len(value) != 2 or not _int(value[0]):
        return None
    return [value[0], _or_none(value[1], lambda x: _int(x, 0, MAX_EXTRA))]


def empty_teams(state: str) -> dict[str, Any]:
    return {"state": state, "teams": []}


def empty_team(state: str, team: str) -> dict[str, Any]:
    return {"state": state, "team": team, "players": 0, "my_place": None, "rows": [], "dots": []}


# ------------------------------------------------------------------ the server brought to what should be there (Q4)


class Results:
    def __init__(
        self,
        seam: ResultsSeam,
        rpc: Callable[[str, Mapping[str, Any]], Awaitable[Any]],
        now: Callable[[], float],
        changed: Callable[[], None],
    ) -> None:
        self._seam = seam
        self._rpc = rpc
        self._now = now
        self._changed = changed  # what the Results page shows of the sharing is not what it was
        self.lock = asyncio.Lock()  # one change of what is on the server at a time
        self._wait_until = 0.0  # no result is sent before this
        self._away_until = 0.0  # nothing is sent by itself before this
        self._answers: dict[tuple[Any, ...], tuple[float, Any]] = {}

    # ---------------------------------------------- what is remembered
    def _all(self) -> dict[str, dict[str, Any]]:
        try:
            value = json.loads(self._seam.meta(STATE) or "{}")
        except (ValueError, RecursionError):
            return {}
        return {user: _record(one) for user, one in value.items()} if isinstance(value, dict) else {}

    def _of(self, user: str) -> dict[str, Any]:
        return self._all().get(user) or _record(None)

    def _keep(self, records: Mapping[str, Mapping[str, Any]]) -> None:
        """The records of the accounts that share from here: of one with both switches off nothing is up, and nothing kept."""
        kept = {user: one for user, one in records.items() if one["friends"] or one["everyone"]}
        if kept == self._all():
            return
        if kept:
            self._seam.set_meta(STATE, json.dumps(kept))
        else:
            self._seam.drop_meta(STATE)
        self._answers.clear()

    def _set(self, user: str, **changes: Any) -> None:
        self._keep({**self._all(), user: {**self._of(user), **changes}})

    def _mark_down(self, user: str, team: str) -> int:
        down = self._of(user)["down"]
        mark = max(down.values(), default=0) + 1
        self._set(user, down={**down, team: mark})
        return mark

    def _is_down(self, user: str, team: str, mark: int | None) -> None:
        """The server answered what was asked for this mark. One that was set meanwhile stays."""
        down = self._of(user)["down"]
        if down.get(team) == mark:
            self._set(user, down={one: number for one, number in down.items() if one != team})

    def _shown(self) -> dict[str, MapResultRow]:
        """The results others may see, as they are at this moment, the earliest first."""
        return {row.id: row for row in reversed(list(self._seam.rows())) if _eligible(row)}

    def forget(self) -> None:
        """A sign-out or another account: what went up says nothing of what the next session holds. What this PC last told
        the server of its switches is kept for each account, so that a switch turned off meanwhile still goes; and so is
        what must be taken down."""
        shown = self._shown()
        for user, record in self._all().items():
            for team, ids in record["up"].items():
                if any(ident not in shown for ident in ids):
                    self._mark_down(user, team)
            self._set(user, **{name: {} for name in MARKS})
        self._wait_until = self._away_until = 0.0
        self._answers.clear()

    def forget_account(self, user: str) -> None:
        """This account and its data were deleted. What is to be taken down in another stays."""
        self.forget()
        self._keep({one: record for one, record in self._all().items() if one != user})

    def taken_back(self, team: str) -> None:
        """A result of this team was hidden or removed, or has a check now that it had not. Whatever this PC thinks is up,
        the team is taken down in every account that shares from here, and what should be there is sent again."""
        for user in self._all():
            self._mark_down(user, team)

    def told(self, user: str) -> tuple[bool, bool]:
        """What this PC last told the server of this account's switches: with friends, with everyone."""
        record = self._of(user)
        return record["friends"], record["everyone"]

    def told_any(self) -> tuple[bool, bool]:
        """The same of all accounts together."""
        records = self._all().values()
        return any(one["friends"] for one in records), any(one["everyone"] for one in records)

    def has_work(self, user: str) -> bool:
        """Whether anything of the results may have to go to the server: a switch is on, or this account was told so."""
        return any(self._seam.switches()) or any(self.told(user))

    def refused(self, user: str) -> list[dict[str, str]]:
        shown = self._shown()
        return [
            {"id": ident, "why": REFUSALS[code]} for ident, code in self._of(user)["refused"].items()
            if ident in shown and code in REFUSALS
        ]

    def unchecked(self, user: str) -> list[str]:
        """The results whose check the server did not take."""
        shown = self._shown()
        return [ident for ident in self._of(user)["unchecked"] if ident in shown]

    def turned_off_elsewhere(self, user: str, scope: str | None = None) -> bool:
        """The server says this account does not share, in one ranking or (None) in either, where this PC had told it that it
        does: the player turned that off on another PC. It goes off here too, for a PC never turns back on by itself what the
        player turned off. False, and nothing changes, when this PC had told the server no such thing of this account."""
        friends, everyone = self.told(user)
        left = (friends and scope == "everyone", everyone and scope == "friends")
        if left == (friends, everyone):
            return False
        self._set(user, friends=left[0], everyone=left[1])
        self._answers.clear()
        self._seam.turned_off(*left)
        self._changed()
        return True

    def gained_a_check(self, ident: str, team: str) -> None:
        """A result here has a check now, which it had not: it is tried again whatever was said of it before."""
        for user, record in self._all().items():
            self._set(user, **{name: {one: what for one, what in record[name].items() if one != ident}
                               for name in ("lower", "refused", "unchecked")})
        self.taken_back(team)

    # ---------------------------------------------- sending
    async def tell(self, user: str, friends: bool, everyone: bool) -> None:
        """`results_sharing`: the two switches, as they are to be. One that is off is always said to be off: nothing is shared
        that this PC shows as off. One that is on, and was told so before, is left as it is, for the player may have turned
        it off on another PC meanwhile. With both off the server holds nothing of the player's results. The caller holds
        `lock`."""
        told = self.told(user)

        def say(on: bool, before: bool) -> bool | None:
            return None if on and before else on

        await self._rpc("results_sharing", {"p_friends": say(friends, told[0]), "p_everyone": say(everyone, told[1])})
        self._set(user, friends=friends, everyone=everyone)
        self._answers.clear()
        self._changed()

    async def reconcile(self, user: str, may_put: bool = True) -> bool:
        """Brings the server to what should be there for this account; whether it answered anything. CloudOffline and
        SessionLost are the caller's; a refusal is dealt with here. With `may_put` false (the account is another game
        account's) results are taken down, and none goes up."""
        async with self.lock:
            if self._now() < self._away_until:
                return False
            before = self._of(user)
            try:
                return await self._reconcile(user, may_put)
            except CloudRefused as refused:
                if refused.code == "not_sharing":
                    self.turned_off_elsewhere(user)
                elif refused.code == "not_signed_in":
                    raise
                else:
                    self._away_until = self._now() + AWAY_SECONDS
                    log.warning("The online server refused a request of the results.")
                return True
            finally:
                if {**self._of(user), "down": None} != {**before, "down": None}:
                    self._changed()

    async def _drop(self, user: str, team: str) -> None:
        """Both of the server's rows of a team go."""
        mark = self._of(user)["down"].get(team) or self._mark_down(user, team)
        await self._rpc("results_drop", {"p_team": team})
        self._is_down(user, team, mark)
        record = self._of(user)
        self._set(
            user, up={one: ids for one, ids in record["up"].items() if one != team},
            lower={ident: one for ident, one in record["lower"].items() if one != team},
        )

    async def _put(self, user: str, row: MapResultRow) -> bool:
        """Sends one result and keeps what the server said of it. False when nothing more can be sent for now."""
        mark = self._mark_down(user, row.team)  # until the answer: one that never comes leaves the server's state unknown
        try:
            answer = await self._rpc("results_put", {"p_result": payload(row)})
        except CloudRefused as error:
            self._is_down(user, row.team, mark)  # a refusal is an answer: the server did not keep it
            if error.code == "too_many":
                self._wait_until = self._now() + TOO_MANY_SECONDS
                return True
            if error.code not in REFUSALS:
                raise
            answer = error.code
        if not isinstance(answer, str) or answer not in (*ANSWERS, *REFUSALS):
            log.warning("The online server's answer to a result could not be read.")
            self._away_until = self._now() + AWAY_SECONDS
            return False
        self._is_down(user, row.team, mark)
        if answer in ("unchecked", "lower_unchecked"):
            self._set(user, unchecked={**self._of(user)["unchecked"], row.id: True})
        record = self._of(user)
        if answer in ("kept", "unchecked"):  # in the place of what the server had of its class
            shown, unchecked = self._shown(), record["unchecked"]
            others = [
                ident for ident in record["up"].get(row.team, [])
                if ident != row.id
                and (ident not in shown or _has_check(shown[ident], unchecked) != _has_check(row, unchecked))
            ]
            self._set(user, up={**record["up"], row.team: [*others, row.id]})
        elif answer in ("lower", "lower_unchecked"):
            self._set(user, lower={**record["lower"], row.id: row.team})
        else:
            self._set(user, refused={**record["refused"], row.id: answer})
        return True

    async def _reconcile(self, user: str, may_put: bool) -> bool:
        friends, everyone = self._seam.switches()
        sent = False
        if (friends, everyone) != self.told(user):
            await self.tell(user, friends, everyone)
            sent = True
        if not (friends or everyone):
            return sent
        shown = self._shown()
        record = self._of(user)
        # A mark on a result goes with the result: hidden or removed, and shown again, it is tried again.
        self._set(user, **{name: {ident: what for ident, what in record[name].items() if ident in shown}
                           for name in ("lower", "refused", "unchecked")})
        for team in sorted(self._of(user)["down"]):
            await self._drop(user, team)
            sent = True
        for team in sorted({row.team for row in shown.values()} | set(self._of(user)["up"])):
            # Again after each request: what the server says of one result can change which other should be there, and the
            # player can hide one meanwhile. Each round but the last leaves a mark on one more result.
            for _ in range(2 * len(shown) + 3):
                asked = await self._bring(user, team, may_put, friends, shown)
                if asked is None:
                    break
                sent, shown = True, self._shown()
                if not asked:
                    return sent
        return sent

    async def _bring(
        self, user: str, team: str, may_put: bool, friends: bool, shown: Mapping[str, MapResultRow],
    ) -> bool | None:
        """The next request that brings a team to what should be there; None when there is none to make, False when no more
        can be made for now. `shown` is `_shown()` of this moment."""
        record = self._of(user)
        unchecked = record["unchecked"]
        # The next best stands where the best cannot: one the server refused, or one with no build of a character.
        rows = [row for row in shown.values() if row.team == team and _complete(row) and row.id not in record["refused"]]

        def may_go(row: MapResultRow) -> bool:
            return may_put and row.id not in record["lower"] and self._now() >= self._wait_until

        best = max(rows, key=lambda row: row.dps, default=None)
        checked = max((row for row in rows if _has_check(row, unchecked)), key=lambda row: row.dps, default=None)
        wanted = {True: checked} if checked is not None else {}  # by class
        if best is not None and not _has_check(best, unchecked) and friends:  # everyone's ranking takes none without a check
            wanted[False] = best
        ids = {row.id for row in wanted.values()}
        held = record["up"].get(team, [])
        # A row of the server's goes by itself only when a higher result of its class takes its place.
        stale = [
            row for row in (shown[ident] for ident in held if ident in shown and ident not in ids)
            if (kind := _has_check(row, unchecked)) not in wanted or wanted[kind].dps <= row.dps
        ]
        # What is up was hidden or removed, or has no check while friends, who alone would see it, see nothing.
        gone = any(ident not in shown or not (friends or _has_check(shown[ident], unchecked)) for ident in held)
        if team in record["down"] or gone or (stale and any(row.id not in held and may_go(row) for row in wanted.values())):
            await self._drop(user, team)
            return True
        for _, row in sorted(wanted.items()):
            if row.id not in held and may_go(row):
                return await self._put(user, row)
        return None

    # ---------------------------------------------- reading
    async def _ask(self, user: str, name: str, args: Mapping[str, Any]) -> Any:
        key = (user, name, *sorted(args.items()))
        held = self._answers.get(key)
        if held is not None and 0 <= self._now() - held[0] < KEPT_SECONDS:
            return held[1]
        answer = await self._rpc(name, dict(args))
        if len(self._answers) >= KEPT_ANSWERS:
            self._answers.clear()
        self._answers[key] = (self._now(), answer)
        return answer

    async def teams(self, user: str, scope: str, max_extra: int | None, matched: bool = False) -> dict[str, Any]:
        args = {"p_scope": scope, "p_max_extra": max_extra, "p_matched_only": matched}
        answer = await self._ask(user, "results_teams", args)
        found = answer.get("teams") if isinstance(answer, Mapping) else None
        with self._seam.scope():
            teams = [_listed(value, self._seam) for value in _items(found, MAX_TEAMS)]
        return {"state": "ok", "teams": [team for team in teams if team is not None]}

    async def team(
        self, user: str, scope: str, team: str, max_extra: int | None, matched: bool = False,
    ) -> dict[str, Any]:
        if _team_ids(team) is None:
            return empty_team("ok", team)
        args = {"p_scope": scope, "p_team": team, "p_max_extra": max_extra, "p_matched_only": matched}
        answer = await self._ask(user, "results_team", args)
        answer = answer if isinstance(answer, Mapping) else {}
        with self._seam.scope():
            rows = [_row(value, self._seam) for value in _items(answer.get("rows"), MAX_ROWS)]
        dots = [_dot(value) for value in _items(answer.get("dots"), MAX_DOTS)]
        return {
            "state": "ok", "team": team,
            "players": answer["players"] if _int(answer.get("players"), 0, MAX_PLAYERS) else 0,
            "my_place": _or_none(answer.get("my_place"), _place),
            "rows": [row for row in rows if row is not None], "dots": [dot for dot in dots if dot is not None],
        }
