"""The one list of what goes to the phone (the design, section 4): a route, and the function that makes its answer, which is
the one the route itself calls, without what the route starts beside it (a look at HoYoLAB, a read of the wiki). A test
asks each route over HTTP and compares. Nothing else of the PC's is in the copy.

The Results page (`/api/results`) and its rankings (`/api/results/ranking`) are left out on purpose: the phone has no such
page yet."""
from __future__ import annotations

import asyncio
import json
import logging
from dataclasses import dataclass
from datetime import datetime
from typing import TYPE_CHECKING, Any, Callable, Iterator, Mapping
from urllib.parse import unquote, urlsplit

from guildboard import __version__
from guildboard.api.icons import is_picture_host
from guildboard.phone import frames
from guildboard.store import iso

if TYPE_CHECKING:
    from guildboard.core import Core

log = logging.getLogger(__name__)

PICTURES = "pictures"  # the part that says where each picture of the others is read from


@dataclass(frozen=True)
class Part:
    route: str
    make: Callable[[Core], Any]
    timed: bool  # its answer changes as time passes, so it goes as frames


def phone_status(core: Core) -> dict[str, Any]:
    """`GET /api/phone/status`: the few fields of the status the phone shows, and no other. The whole status holds the data
    folder's path, the online account and the updater, and is not sent."""
    account = core._account()
    last_ok, since = core.store.last_ok_at(), core.history.tracking_since()
    return {
        "version": __version__,
        "mode": "demo" if core.demo else "live",
        "now": iso(core.clock.now()),
        "last_ok_at": iso(last_ok) if last_ok is not None else None,
        "account": None if account is None else {"name": account["nickname"], "ar": account["adventure_rank"]},
        "savings": core._savings(),
        "streak": core._status_streak(),
        "tracking_since": since.isoformat() if since is not None else None,
        "theme": core.settings.theme,
    }


PARTS: tuple[Part, ...] = (
    Part("/api/phone/status", phone_status, True),
    Part("/api/board", lambda core: core.board_model(), True),
    Part("/api/timers", lambda core: core.timers_model(), True),
    Part("/api/quick-timers", lambda core: core.quick.model(), True),
    Part("/api/commissions", lambda core: core.commissions_model(None), True),
    Part("/api/checkin", lambda core: core.checkin.model(), True),
    Part("/api/next-up", lambda core: core.next_up_model(), True),
    Part("/api/endgame-resets", lambda core: core.endgame_resets_model(), True),
    Part("/api/calendar", lambda core: core.calendar_model(), True),
    Part("/api/primogems", lambda core: core.primogems_model(), True),
)


def _addresses(value: Any) -> Iterator[str]:
    if isinstance(value, str):
        if value.startswith(("/api/art/", "/api/icon/")):
            yield value
    elif isinstance(value, Mapping):
        for item in value.values():
            yield from _addresses(item)
    elif isinstance(value, list):
        for item in value:
            yield from _addresses(item)


def pictures(core: Core, built: Mapping[str, Any]) -> dict[str, str]:
    """Each picture the parts name, with the official HTTPS address it was read from. Only an address of a host the PC
    itself takes pictures from is given: what has none shows the drawn sign, as on the PC."""
    found = {}
    for address in sorted(set(_addresses(built))):
        path = urlsplit(address).path
        if path.startswith("/api/art/"):
            row = core.store.art(path.removeprefix("/api/art/"))
            url = row.url if row is not None else None
        else:
            label = core.store.label(unquote(path.removeprefix("/api/icon/")))
            url = label.icon_url if label is not None else None
        if url and is_picture_host(url):
            found[address] = url
    return found


def building(core: Core) -> frames.Steps[dict[str, dict[str, Any]]]:
    """Every part of the copy as it is now, route to part (contract C2). A part that cannot be made is left out."""
    now = core.clock.now()
    with core.clock.as_of(now):
        moments = frames.moments(core, now)
    built: dict[str, dict[str, Any]] = {}
    for part in PARTS:
        def make(moment: datetime, part: Part = part) -> Any:
            with core.clock.as_of(moment):
                return json.loads(json.dumps(part.make(core)))  # as the route's answer reads

        try:
            built[part.route] = (yield from frames.framing(make, moments, now)) if part.timed else {"answer": make(now)}
        except Exception:
            log.warning("The phone's part %s could not be made", part.route, exc_info=True)
        yield
    built[PICTURES] = {"answer": pictures(core, built)}
    return built


def build(core: Core) -> dict[str, dict[str, Any]]:
    """Every part, made at once: most of a second on the demo's data."""
    return frames.finished(building(core))


async def build_between(core: Core) -> dict[str, dict[str, Any]]:
    """Every part, made on the core's loop with a turn for everything else after each answer: the window's own requests
    never wait for a whole copy. What changes meanwhile publishes its own event, and goes with the next push."""
    steps = building(core)
    while True:
        try:
            next(steps)
        except StopIteration as done:
            return done.value
        await asyncio.sleep(0)
