"""Time in the phone's copy (contract C2; the design, section 4). The core works out "ready" when it answers, and the phone
must not: so the copy answers for the future too. A part that depends on the time is a list of frames, the answer from now
and from each later moment at which it changes."""
from __future__ import annotations

import hashlib
import json
import logging
from datetime import datetime, timedelta
from typing import TYPE_CHECKING, Any, Callable, Generator, Iterable, Mapping, TypeVar

from guildboard.checkin import next_reset
from guildboard.gameday import game_day, game_day_start
from guildboard.store import iso, parse_iso
from guildboard.views.calendar import KEEP_ENDED

if TYPE_CHECKING:
    from guildboard.core import Core

log = logging.getLogger(__name__)

T = TypeVar("T")
Steps = Generator[None, None, T]  # work done bit by bit, a yield after each bit, which returns what was made

AHEAD = timedelta(days=7)
MOST = 200  # moments in all
JUST_PAST = timedelta(seconds=1)  # a frame is what the core answers this long after its moment


def _when(value: Any) -> datetime | None:
    if isinstance(value, datetime):
        return value
    if not isinstance(value, str) or not value:
        return None
    try:
        when = parse_iso(value)
    except ValueError:
        return None
    return when if when.tzinfo is not None else None


def _times(items: Any, *names: str) -> Iterable[Any]:
    for item in items or ():
        for name in names:
            yield item.get(name)


def _board(core: Core) -> Iterable[Any]:
    notes = core.board_model()["notes"] or {}
    yield notes.get("resin_full_at")
    yield notes.get("realm_currency_full_at")
    yield (notes.get("transformer") or {}).get("ready_at")
    yield from _times(notes.get("expeditions"), "back_at")


def _timers(core: Core) -> Iterable[Any]:
    yield from _times(core.timers_model()["timers"], "ready_at")


def _quick_timers(core: Core) -> Iterable[Any]:
    yield from _times(core.quick.model()["quick_timers"], "ready_at")


def _banners(core: Core) -> Iterable[Any]:
    for banner in core.store.banners():
        yield banner.starts_at
        yield banner.ends_at


def _endgame(core: Core) -> Iterable[Any]:
    yield from _times(core.endgame_resets_model()["modes"], "ends_at", "next_starts_at")


def _calendar(core: Core) -> Iterable[Any]:
    calendar = core.calendar_model()
    yield from _times(calendar["banners"], "starts", "ends")
    for event in calendar["events"]:
        yield event["starts"]
        ends = _when(event["ends"])
        yield ends
        if ends is not None:
            yield ends + KEEP_ENDED  # when the Calendar drops an event that ended


def _turns(core: Core) -> Iterable[Any]:
    """Each turn of the game's day, and each of the check-in's, which is at midnight UTC+8."""
    now, server = core.clock.now(), core.server()
    today, reset = game_day(now, server), now
    for ahead in range(1, AHEAD.days + 1):
        yield game_day_start(today + timedelta(days=ahead), server)
        reset = next_reset(reset)
        yield reset


def moments(core: Core, now: datetime) -> list[datetime]:
    """What the board, the timers, the quick timers, the banners, the endgame and the calendar say comes within 7 days, and
    each turn of the day: sorted, each once, the first `MOST`. The clock is held at `now` by the caller."""
    found: set[datetime] = set()
    for source in (_board, _timers, _quick_timers, _banners, _endgame, _calendar, _turns):
        try:
            found.update(when for value in source(core) if (when := _when(value)) is not None and now < when <= now + AHEAD)
        except Exception:  # its own part is left out too; the other parts keep their moments
            log.warning("The phone's copy could not read the moments of %s", source.__name__.lstrip("_"), exc_info=True)
    return sorted(found)[:MOST]


def _unstamped(answer: Any) -> Any:
    """An answer without the time it was made at."""
    if isinstance(answer, Mapping):
        return {key: value for key, value in answer.items() if key != "now"}
    return answer


def finished(steps: Steps[T]) -> T:
    """What the steps make, made at once."""
    while True:
        try:
            next(steps)
        except StopIteration as done:
            return done.value


def framing(make: Callable[[datetime], Any], moments: list[datetime], now: datetime) -> Steps[dict[str, Any]]:
    """The part of what `make` answers at a moment: a frame from `now`, and one from each later moment at which the answer
    is another. A step is one answer."""
    answer = make(now)
    frames, last = [{"from": iso(now), "answer": answer}], _unstamped(answer)
    for moment in moments:
        yield
        answer = make(moment + JUST_PAST)
        if _unstamped(answer) != last:
            frames.append({"from": iso(moment), "answer": answer})
            last = _unstamped(answer)
    until = moments[-1] if len(moments) >= MOST else now + AHEAD
    return {"frames": frames, "until": iso(until)}


def framed(make: Callable[[datetime], Any], moments: list[datetime], now: datetime) -> dict[str, Any]:
    """`framing`, at once."""
    return finished(framing(make, moments, now))


def compared(part: Mapping[str, Any]) -> str:
    """The hash that says whether a part has to be sent again: of the part without what every making of it changes, which
    is each answer's `now`, the first frame's `from` and how far ahead the frames reach."""
    if "frames" in part:
        content: Any = [
            {"from": None if index == 0 else frame["from"], "answer": _unstamped(frame["answer"])}
            for index, frame in enumerate(part["frames"])
        ]
    else:
        content = _unstamped(part["answer"])
    return hashlib.sha256(json.dumps(content, sort_keys=True, separators=(",", ":")).encode("utf-8")).hexdigest()
