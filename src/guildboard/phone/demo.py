"""The demo's Phone: a made-up phone and no client at all, so the demo sends nothing. It gives the same answers as `Phone`,
and its buttons change its memory alone."""
from __future__ import annotations

from datetime import timedelta
from typing import Any, Callable

from guildboard.clock import Clock
from guildboard.cloud.models import SIGN_IN_FIRST, OnlineRefused
from guildboard.events import EventBus
from guildboard.phone import SHOWN
from guildboard.phone.service import CODE_LASTS, NOT_ON, pair_code
from guildboard.store import iso

DEMO_PHONE = "00000000-0000-4000-8000-0000000000f1"
DEMO_BYTES = 846_000


class DemoPhone:
    def __init__(
        self, bus: EventBus, clock: Clock, *, shown: Callable[[], bool] = lambda: SHOWN,
        signed_in: Callable[[], bool] = lambda: True,
    ) -> None:
        self._bus = bus
        self._clock = clock
        self._shown = shown
        self._signed_in = signed_in
        start = clock.now()
        self._on = True
        self._waiting = False
        self._sent_at = iso(start - timedelta(minutes=3))
        self._phones = [{
            "id": DEMO_PHONE, "name": "Pixel 8", "since": iso(start - timedelta(days=12)),
            "last_seen": iso(start - timedelta(hours=2)),
        }]

    def view(self) -> dict[str, Any]:
        state = "signed_out" if not self._signed_in() else "on" if self._on else "off"
        on = state == "on"
        return {
            "shown": self._shown(), "state": state, "phones": [dict(phone) for phone in self._phones] if on else [],
            "sent_at": self._sent_at if on and self._phones else None,
            "bytes": DEMO_BYTES if on and self._phones else None, "waiting": on and self._waiting, "message": None,
            "elsewhere": False,
        }

    def _changed(self) -> dict[str, Any]:
        self._bus.publish("phone_changed")
        return self.view()

    async def turn_on(self, take: bool) -> dict[str, Any]:
        if not self._signed_in():
            raise OnlineRefused(SIGN_IN_FIRST)
        self._on = True
        return self._changed()

    async def turn_off(self) -> dict[str, Any]:
        self._on = self._waiting = False
        self._phones = []
        return self._changed()

    async def connect(self) -> dict[str, Any]:
        if self.view()["state"] != "on":
            raise OnlineRefused(NOT_ON)
        self._waiting = True
        self._changed()
        # Made of counted bytes: no key and no code of anything.
        return {
            "code": pair_code(bytes(range(32)), bytes(range(32, 64))), "until": iso(self._clock.now() + CODE_LASTS),
            "phones": [phone["id"] for phone in self._phones],
        }

    async def stop(self) -> dict[str, Any]:
        self._waiting = False
        return self._changed()

    async def forget(self, phone_id: str) -> dict[str, Any]:
        self._phones = [phone for phone in self._phones if phone["id"] != phone_id]
        return self._changed()

    async def look_if_stale(self) -> None:
        return None

    async def run(self) -> None:
        return None

    async def close(self) -> None:
        return None
