"""The clock a moment can be asked about, and the frames: the answer from each moment it changes (contract C2)."""
from __future__ import annotations

import asyncio
import threading
from datetime import datetime, timedelta, timezone

import pytest

from guildboard.clock import AsOfClock, ShiftedClock
from guildboard.phone import frames
from support import FakeClock

NOW = datetime(2026, 10, 13, 8, 0, tzinfo=timezone.utc)
LATER = NOW + timedelta(days=2)


def test_inside_as_of_the_clock_gives_the_held_moment_and_afterwards_the_real_one():
    clock = AsOfClock(FakeClock(NOW))
    with clock.as_of(LATER):
        assert clock.now() == LATER
        with clock.as_of(NOW + timedelta(hours=1)):
            assert clock.now() == NOW + timedelta(hours=1)
        assert clock.now() == LATER
    assert clock.now() == NOW


def test_the_held_moment_is_let_go_when_the_work_fails():
    clock = AsOfClock(FakeClock(NOW))
    with pytest.raises(RuntimeError), clock.as_of(LATER):
        raise RuntimeError
    assert clock.now() == NOW


def test_another_thread_keeps_the_real_time():
    clock, seen = AsOfClock(FakeClock(NOW)), []
    asked, held = threading.Event(), threading.Event()

    def read() -> None:
        held.wait(5)
        seen.append(clock.now())
        asked.set()

    thread = threading.Thread(target=read)
    thread.start()
    with clock.as_of(LATER):
        held.set()
        asked.wait(5)
    thread.join(5)
    assert seen == [NOW]


async def test_another_task_keeps_the_real_time():
    clock, seen = AsOfClock(FakeClock(NOW)), []
    go = asyncio.Event()

    async def read() -> None:
        await go.wait()
        seen.append(clock.now())

    task = asyncio.create_task(read())
    await asyncio.sleep(0)
    with clock.as_of(LATER):
        go.set()
        await asyncio.sleep(0)
    await task
    assert seen == [NOW]


def test_other_attributes_pass_to_the_base():
    base = ShiftedClock(NOW)
    clock = AsOfClock(base)
    before = clock.now()
    clock.advance(3600)
    assert clock.base is base and clock.now() - before >= timedelta(hours=1)


def test_a_frame_is_kept_only_where_the_answer_changes():
    ready = NOW + timedelta(hours=2)
    moments = [NOW + timedelta(hours=1), ready, NOW + timedelta(hours=3)]
    part = frames.framed(lambda at: {"now": at.isoformat(), "ready": at >= ready}, moments, NOW)
    assert [(f["from"], f["answer"]["ready"]) for f in part["frames"]] == [
        ("2026-10-13T08:00:00+00:00", False), ("2026-10-13T10:00:00+00:00", True),
    ]
    assert part["until"] == "2026-10-20T08:00:00+00:00"


def test_a_frame_is_made_one_second_past_its_moment():
    at_reset = NOW + timedelta(hours=1)
    part = frames.framed(lambda at: {"over": at > at_reset}, [at_reset], NOW)
    assert part["frames"][1] == {"from": "2026-10-13T09:00:00+00:00", "answer": {"over": True}}


def test_past_the_most_moments_the_frames_end_at_the_last():
    moments = [NOW + timedelta(minutes=n) for n in range(1, frames.MOST + 1)]
    part = frames.framed(lambda at: {"a": 1}, moments, NOW)
    assert part["until"] == moments[-1].isoformat()


def test_compared_passes_over_what_every_answer_changes():
    def part(now: str, first: str, value: int, until: str) -> dict:
        return {
            "frames": [
                {"from": first, "answer": {"now": now, "value": value}},
                {"from": "2026-10-14T03:00:00+00:00", "answer": {"now": now, "value": 9}},
            ],
            "until": until,
        }

    a = frames.compared(part("x", "a", 1, "u"))
    assert frames.compared(part("y", "b", 1, "v")) == a
    assert frames.compared(part("x", "a", 2, "u")) != a
    assert frames.compared({"answer": {"now": "x", "v": 1}}) == frames.compared({"answer": {"now": "y", "v": 1}})
    assert frames.compared({"answer": {"v": 1}}) != frames.compared({"answer": {"v": 2}})
