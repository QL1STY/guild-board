"""Where "now" comes from. Everything that needs the time takes a Clock, so tests can supply their own."""
from __future__ import annotations

from contextlib import contextmanager
from contextvars import ContextVar
from datetime import datetime, timedelta, timezone
from typing import Any, Iterator, Protocol


class Clock(Protocol):
    def now(self) -> datetime:
        """The current time, timezone-aware, in UTC."""
        ...


class SystemClock:
    def now(self) -> datetime:
        return datetime.now(timezone.utc)


class ShiftedClock:
    """Real time, moved by an offset. Demo mode uses it, so that tests can start at a chosen instant
    and move time forward without waiting."""

    def __init__(self, start: datetime | None = None, base: Clock | None = None) -> None:
        if start is not None and start.tzinfo is None:
            raise ValueError("start must be timezone-aware")
        self._base: Clock = base or SystemClock()
        self._offset = start - self._base.now() if start is not None else timedelta(0)

    def now(self) -> datetime:
        return self._base.now() + self._offset

    def advance(self, seconds: float) -> None:
        if seconds < 0:
            raise ValueError("the demo clock only moves forward")
        self._offset += timedelta(seconds=seconds)


class AsOfClock:
    """A clock that can be asked about another moment: inside `with clock.as_of(moment):` it gives that moment, and
    otherwise its base's time. The held moment is a context variable, so another thread or task keeps the real time. The
    core's models are made this way for the frames of the phone's copy (phone/frames.py). Everything else of the base's,
    such as the demo's advance, is passed to it."""

    def __init__(self, base: Clock) -> None:
        self.base = base
        self._held: ContextVar[datetime | None] = ContextVar("as_of", default=None)

    def now(self) -> datetime:
        held = self._held.get()
        return self.base.now() if held is None else held

    @contextmanager
    def as_of(self, moment: datetime) -> Iterator[None]:
        token = self._held.set(moment)
        try:
            yield
        finally:
            self._held.reset(token)

    def __getattr__(self, name: str) -> Any:
        if name == "base":  # not set yet, as while a copy is made
            raise AttributeError(name)
        return getattr(self.base, name)
