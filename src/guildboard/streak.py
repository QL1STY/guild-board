"""The commission streak (the winter design, section 7): each game day's state, the runs, and the one restore a month.

Pure: nothing here reads the store or the clock. A past day is missed only once it is settled, when the primogem log
was last read at least an hour after that game day ended (HoYoverse's history logs show a day's last rewards a while
late); until then it is pending (not read yet), neither counts nor breaks a run, and is never offered for a restore.
"""
from __future__ import annotations

import re
from collections.abc import Mapping, Sequence
from dataclasses import dataclass
from datetime import date, datetime, timedelta
from typing import Any

from guildboard.gameday import days_inclusive, game_day, game_day_start, server_tz, week_start

COUNTS = ("done", "restored")  # a day that adds one to a run
WAITS = ("pending", "due")  # a day that neither adds nor breaks
# A missed day is offered for a restore within the six game days before today: with today, the seven days the profile
# card draws, so that the day offered is always among them and never shares today's weekday.
OFFER_DAYS = 6
# A read settles the day before only from this long after the reset: the history logs show a day's last rewards late.
SETTLE_AFTER = timedelta(hours=1)
_DAY = re.compile(r"\d{4}-\d{2}-\d{2}")
_SHAPE = {"uid", "day", "at"}


@dataclass(frozen=True)
class Restore:
    """A restore pressed: the UID it is for, the game day restored, and when it was pressed."""
    uid: int
    day: date
    at: datetime


def restore_of(entry: object) -> Restore | None:
    """An entry of the setting's list as a restore, when it is of exactly the shape `{"uid": int, "day": "YYYY-MM-DD",
    "at": ISO time with its zone}`; None for anything else (a newer version's entry, which stays in the setting
    untouched). It never raises."""
    if not isinstance(entry, dict) or set(entry) != _SHAPE:
        return None
    who, day, at = entry["uid"], entry["day"], entry["at"]
    if type(who) is not int or not isinstance(day, str) or not isinstance(at, str) or _DAY.fullmatch(day) is None:
        return None
    try:
        restored, pressed = date.fromisoformat(day), datetime.fromisoformat(at)
    except (ValueError, OverflowError):
        return None
    if pressed.tzinfo is None or not 1 < pressed.year < 9999:  # the years at the ends cannot change zone
        return None
    return Restore(who, restored, pressed)


def restores_from(raw: object, uid: int | None) -> list[Restore]:
    """This UID's restores from the setting's list: an entry of another shape is skipped (`restore_of`), and so is
    another UID's. It never raises."""
    if uid is None or not isinstance(raw, list):
        return []
    return [restore for entry in raw if (restore := restore_of(entry)) is not None and restore.uid == uid]


def with_restore(entries: Sequence[Any], entry: dict[str, Any], limit: int) -> list[Any] | None:
    """The setting's list with a new restore at its end. While the list is full (`limit` entries), the restore of the
    known shape pressed longest ago, of any UID, makes room; an entry of another shape is never dropped, and when only
    those fill the list there is no room: None."""
    kept = list(entries)
    while len(kept) >= limit:
        known = [(restore.at, index) for index, item in enumerate(kept) if (restore := restore_of(item)) is not None]
        if not known:
            return None
        del kept[min(known)[1]]
    return [*kept, entry]


def day_states(
    exact: Mapping[date, Mapping[str, int]], *, first: date, today: date, settled_before: date | None,
    today_done: bool, restored: frozenset[date],
) -> dict[date, str]:
    """Each game day from `first` to `today`: done (its log holds a commission reward), restored, pending (not settled
    yet: the log was last read before it ended), missed (settled and known with none), unknown (settled and known
    neither to the log nor the diary), and today done or due. Days before `settled_before` are settled; none is when
    the log was never read."""
    out: dict[date, str] = {}
    for day in days_inclusive(first, today):
        groups = exact.get(day)
        logged = groups is not None and groups.get("commissions", 0) > 0
        if day == today:
            out[day] = "done" if today_done or logged else "due"
        elif logged:
            out[day] = "done"
        elif day in restored:
            out[day] = "restored"
        elif settled_before is None or day >= settled_before:
            out[day] = "pending"
        elif groups is not None:
            out[day] = "missed"
        else:
            out[day] = "unknown"
    return out


def runs(states: Mapping[date, str], today: date) -> tuple[int, int]:
    """The run now and the longest run: done and restored days add one, pending days and today still due neither add
    nor break, and a missed or unknown day ends the run."""
    run = longest = 0
    for day in sorted(states):
        if day > today:
            break
        state = states[day]
        if state in COUNTS:
            run += 1
            longest = max(longest, run)
        elif state not in WAITS:
            run = 0
    return run, longest


def restore_offer(states: Mapping[date, str], today: date, used_this_month: int) -> date | None:
    """The day a restore is offered for: the one missed day of the six game days before today, with a done or restored
    day before it and one after it (or today after it), while this month's restore is unused. None otherwise."""
    if used_this_month:
        return None
    missed = [day for day in days_inclusive(today - timedelta(days=OFFER_DAYS), today - timedelta(days=1))
              if states.get(day) == "missed"]
    if len(missed) != 1:
        return None
    day = missed[0]
    before, after = day - timedelta(days=1), day + timedelta(days=1)
    if states.get(before) in COUNTS and (after == today or states.get(after) in COUNTS):
        return day
    return None


def _notes_today(
    notes: Mapping[str, Any] | None, read_at: datetime | None, today: date, server: str,
) -> tuple[int | None, int | None]:
    """Today's commissions done and of how many, from Real-Time Notes read in today's game day; None and None else."""
    if notes is None or read_at is None or game_day(read_at, server) != today:
        return None, None
    done, of = notes.get("commissions_done"), notes.get("commissions_max")
    if type(done) is not int or type(of) is not int:
        return None, None
    return done, of


def _first_of_next_month(day: date) -> date:
    return date(day.year + 1, 1, 1) if day.month == 12 else date(day.year, day.month + 1, 1)


def _today_done(done: int | None, of: int | None) -> bool:
    return done is not None and of is not None and of > 0 and done >= of


def streak_states(
    exact: Mapping[date, Mapping[str, int]], *, first: date, today: date, server: str, last_read: datetime | None,
    notes: Mapping[str, Any] | None, notes_read_at: datetime | None, restores: Sequence[Restore],
) -> dict[date, str]:
    """Each game day's state from `first` (today at the latest) to `today`, as the streak counts them: a day is settled
    once the log was read SETTLE_AFTER or more after it ended, and today is done when Real-Time Notes read today say so.
    The Ledger's month of commissions is drawn from these, so that it shows the streak's own answer."""
    done, of = _notes_today(notes, notes_read_at, today, server)
    return day_states(
        exact, first=min(first, today), today=today,
        settled_before=game_day(last_read - SETTLE_AFTER, server) if last_read is not None else None,
        today_done=_today_done(done, of), restored=frozenset(restore.day for restore in restores),
    )


def build_streak(
    exact: Mapping[date, Mapping[str, int]], *, first: date, today: date, now: datetime, server: str,
    last_read: datetime | None, notes: Mapping[str, Any] | None, notes_read_at: datetime | None,
    restores: Sequence[Restore], has_history: bool,
) -> dict[str, Any]:
    """The streak's answer: the run now and the longest, today's state, when today resets, last week and this week
    Monday to Sunday (days to come are `later`), the day offered for a restore, and this month's allowance. Without any
    history it is not known, and its numbers are 0. `now`, `last_read` and `notes_read_at` carry their zone: a time
    without one is a ValueError, as `game_day` has it."""
    if now.tzinfo is None:
        raise ValueError("now must be timezone-aware")
    done, of = _notes_today(notes, notes_read_at, today, server)
    resets_at = game_day_start(today + timedelta(days=1), server).isoformat()
    if not has_history:
        return {
            "known": False, "now": 0, "longest": 0,
            "today": {"state": "done" if _today_done(done, of) else "due", "done": done, "of": of},
            "resets_at": resets_at, "weeks": [], "offer": None, "restores_left": 0, "next_restore": None,
        }
    states = streak_states(
        exact, first=first, today=today, server=server, last_read=last_read, notes=notes, notes_read_at=notes_read_at,
        restores=restores,
    )
    run, longest = runs(states, today)
    # The month's allowance follows the server's calendar month of the press, not the game day.
    zone = server_tz(server)
    month = now.astimezone(zone)
    used = sum(1 for restore in restores if (local := restore.at.astimezone(zone)).year == month.year
               and local.month == month.month)
    offer = restore_offer(states, today, used)
    weeks = []
    for start in (week_start(today) - timedelta(days=7), week_start(today)):
        days = [start + timedelta(days=offset) for offset in range(7)]
        weeks.append({
            "start": start.isoformat(),
            "days": [{"day": day.isoformat(), "state": "later" if day > today else states.get(day, "unknown")}
                     for day in days],
        })
    return {
        "known": True,
        "now": run,
        "longest": longest,
        "today": {"state": states[today], "done": done, "of": of},
        "resets_at": resets_at,
        "weeks": weeks,
        "offer": {"day": offer.isoformat()} if offer is not None else None,
        "restores_left": 0 if used else 1,
        "next_restore": _first_of_next_month(month.date()).isoformat() if used else None,
    }
