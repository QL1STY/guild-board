"""The commission streak's day rules (the winter design, section 7): done, restored, missed, pending (not read yet),
unknown and due; the runs; the one restore a month; and the answer the core gives."""
from datetime import date, datetime, timedelta, timezone

import pytest

from guildboard.streak import Restore, build_streak, day_states, restore_offer, restores_from, runs, with_restore

UTC = timezone.utc
SERVER = "os_euro"  # UTC+1: its 04:00 reset is 03:00 UTC
UID = 700000001
TODAY = date(2026, 12, 17)  # a Thursday
NOW = datetime(2026, 12, 17, 12, 0, tzinfo=UTC)
FIRST = date(2026, 12, 1)
READ_TODAY = datetime(2026, 12, 17, 9, 0, tzinfo=UTC)  # the log read this morning: every day before today is settled


def dec(day: int) -> date:
    return date(2026, 12, day)


def log(done: range | list[int], none: range | list[int] = ()) -> dict[date, dict[str, int]]:
    """A primogem log by day: the days in `done` hold a commission reward, the days in `none` are known without one."""
    out = {dec(day): {"commissions": 0, "events": 0} for day in none}
    for day in done:
        out[dec(day)] = {"commissions": 60, "events": 20}
    return out


def states(exact, *, settled_before=TODAY, today_done=False, restored=frozenset(), first=FIRST):
    return day_states(
        exact, first=first, today=TODAY, settled_before=settled_before, today_done=today_done, restored=restored
    )


def answer(exact, *, last_read=READ_TODAY, notes=None, notes_read_at=None, restores=(), has_history=True, now=NOW):
    return build_streak(
        exact, first=FIRST, today=TODAY, now=now, server=SERVER, last_read=last_read, notes=notes,
        notes_read_at=notes_read_at, restores=list(restores), has_history=has_history,
    )


# ------------------------------------------------------------------ the days


def test_a_day_played_after_the_last_read_is_pending_not_missed():
    # The log was last read at 15:00 on Wednesday 16 (server time); the player did the commissions at 20:00.
    last_read = datetime(2026, 12, 16, 14, 0, tzinfo=UTC)
    for exact in (log(range(1, 16)), log(range(1, 16), none=[16])):  # the day not in the log, or in it with none yet
        days = states(exact, settled_before=dec(16))
        assert days[dec(16)] == "pending"
        assert days[TODAY] == "due"
        assert restore_offer(days, TODAY, 0) is None
        assert runs(days, TODAY) == (15, 15)
        streak = answer(exact, last_read=last_read)
        assert streak["offer"] is None
        assert streak["now"] == 15
        assert [day["state"] for day in streak["weeks"][1]["days"]][:4] == ["done", "done", "pending", "due"]


def test_pending_and_due_neither_count_nor_break():
    days = states(log(range(10, 16)), settled_before=dec(16), first=dec(10))
    assert [days[dec(day)] for day in range(10, 18)] == ["done"] * 6 + ["pending", "due"]
    assert runs(days, TODAY) == (6, 6)


def test_a_settled_day_without_commissions_is_missed_and_breaks():
    days = states(log(list(range(10, 16)) + [17], none=[16]), first=dec(10))
    assert days[dec(16)] == "missed"
    assert days[TODAY] == "done"  # the log already shows today's reward
    assert runs(days, TODAY) == (1, 6)


def test_a_day_before_the_history_is_unknown_and_ends_a_run():
    days = states(log(range(10, 17)))
    assert {days[dec(day)] for day in range(1, 10)} == {"unknown"}
    assert runs(states(log([3, 4] + list(range(6, 17)))), TODAY) == (11, 11)  # 5 December is a hole in the log


def test_a_read_settles_the_day_before_an_hour_after_the_reset():
    # On os_euro the reset is 04:00 on the server, 03:00 UTC. HoYoverse's history logs take a while to show a day's last
    # rewards, so only a read from an hour after the reset settles the day before: 04:00 UTC on, not 03:59.
    exact = log(range(1, 16), none=[16, 17])
    assert answer(exact, last_read=datetime(2026, 12, 17, 4, 0, tzinfo=UTC))["weeks"][1]["days"][2]["state"] == "missed"
    assert answer(exact, last_read=datetime(2026, 12, 17, 3, 59, tzinfo=UTC))["weeks"][1]["days"][2]["state"] == "pending"
    assert answer(exact, last_read=datetime(2026, 12, 17, 3, 0, tzinfo=UTC))["weeks"][1]["days"][2]["state"] == "pending"


def test_a_first_day_after_today_counts_from_today():
    streak = build_streak(
        log(range(1, 17)), first=dec(20), today=TODAY, now=NOW, server=SERVER, last_read=READ_TODAY, notes=None,
        notes_read_at=None, restores=[], has_history=True,
    )
    assert (streak["now"], streak["longest"], streak["today"]["state"]) == (0, 0, "due")


def test_a_time_without_its_zone_is_refused():
    with pytest.raises(ValueError):
        answer(log(range(1, 17)), now=datetime(2026, 12, 17, 12, 0))


def test_no_read_at_all_settles_nothing():
    days = states(log(range(10, 16), none=[16]), settled_before=None)
    assert days[dec(16)] == "pending"
    assert "missed" not in days.values()


def test_restored_counts():
    # The design's example: done from 5 to 15 December, Wednesday 16 missed and restored, today done: 13 in a row.
    exact = log(list(range(5, 16)) + [17], none=[4, 16])
    assert runs(states(exact), TODAY) == (1, 11)
    days = states(exact, restored=frozenset({dec(16)}))
    assert days[dec(16)] == "restored"
    assert runs(days, TODAY) == (13, 13)
    streak = answer(exact, restores=[Restore(UID, dec(16), datetime(2026, 12, 17, 9, 30, tzinfo=UTC))])
    assert (streak["now"], streak["longest"]) == (13, 13)
    assert [day["state"] for day in streak["weeks"][1]["days"]] == ["done", "done", "restored", "done"] + ["later"] * 3
    assert streak["offer"] is None
    assert (streak["restores_left"], streak["next_restore"]) == (0, "2027-01-01")


def test_a_done_day_is_done_even_when_restored():
    days = states(log(range(1, 17)), restored=frozenset({dec(16)}))
    assert days[dec(16)] == "done"


# ------------------------------------------------------------------ the restore


def test_one_gap_in_the_six_days_before_today_is_offered():
    days = states(log(list(range(1, 16)) + [17], none=[16]))
    assert restore_offer(days, TODAY, 0) == dec(16)
    assert restore_offer(states(log(range(1, 16), none=[16])), TODAY, 0) == dec(16)  # the day after is today, still due
    assert restore_offer(states(log([*range(1, 12), *range(13, 17)], none=[12])), TODAY, 0) == dec(12)
    streak = answer(log(list(range(1, 16)) + [17], none=[16]))
    assert streak["offer"] == {"day": "2026-12-16"}
    assert (streak["restores_left"], streak["next_restore"]) == (1, None)
    assert streak["now"] == 1


def test_two_gaps_are_not_offered():
    days = states(log([*range(1, 12), 13, 14, 16], none=[12, 15]))
    assert restore_offer(days, TODAY, 0) is None


def test_a_gap_older_than_six_days_is_not():
    # The window is the six game days before today: with today, the seven days the profile card draws. A day exactly
    # seven days back shares today's weekday ("Thursday missed" on a Thursday) and is not among them.
    assert restore_offer(states(log([*range(1, 10), *range(11, 17)], none=[10])), TODAY, 0) is None  # seven days ago
    assert restore_offer(states(log([*range(1, 9), *range(10, 17)], none=[9])), TODAY, 0) is None  # eight
    assert restore_offer(states(log([*range(1, 11), *range(12, 17)], none=[11])), TODAY, 0) == dec(11)  # six


def test_the_offer_is_a_day_the_profile_cards_diamonds_draw():
    # The profile card draws the seven days up to today (web/src/streak/streakview.ts): the six before it and today.
    drawn = {TODAY - timedelta(days=back) for back in range(7)}
    for missed in range(1, 17):
        offer = restore_offer(states(log([day for day in range(1, 17) if day != missed], none=[missed])), TODAY, 0)
        assert offer is None or (offer in drawn and offer.weekday() != TODAY.weekday())
        assert (offer is not None) == (missed >= 11)


def test_offer_needs_a_run_on_both_sides():
    # The day before is not known (the history begins on the missed day).
    assert restore_offer(states(log([16], none=[15])), TODAY, 0) is None
    # The day after is a hole in the log.
    assert restore_offer(states(log([*range(1, 14), 16], none=[14])), TODAY, 0) is None
    # The day after is not read yet.
    assert restore_offer(states(log(range(1, 14), none=[14]), settled_before=dec(15)), TODAY, 0) is None


def test_the_month_allowance_follows_the_press():
    exact = log(list(range(2, 16)) + [17], none=[1, 16])
    assert restore_offer(states(exact), TODAY, 1) is None
    pressed_in_december = Restore(UID, dec(1), datetime(2026, 12, 2, 10, 0, tzinfo=UTC))
    streak = answer(exact, restores=[pressed_in_december])
    assert streak["offer"] is None
    assert (streak["restores_left"], streak["next_restore"]) == (0, "2027-01-01")
    pressed_in_november = Restore(UID, date(2026, 11, 29), datetime(2026, 11, 30, 10, 0, tzinfo=UTC))
    streak = answer(exact, restores=[pressed_in_november])
    assert streak["offer"] == {"day": "2026-12-16"}
    assert (streak["restores_left"], streak["next_restore"]) == (1, None)
    # 23:30 UTC on 30 November is already 1 December on the server's calendar.
    late_on_the_30th = Restore(UID, date(2026, 11, 29), datetime(2026, 11, 30, 23, 30, tzinfo=UTC))
    assert answer(exact, restores=[late_on_the_30th])["offer"] is None


# ------------------------------------------------------------------ today


def test_today_done_from_notes_read_today_only():
    exact = log(range(1, 17))
    all_four = {"commissions_done": 4, "commissions_max": 4, "resin": 120}
    today = answer(exact, notes=all_four, notes_read_at=datetime(2026, 12, 17, 8, 0, tzinfo=UTC))["today"]
    assert today == {"state": "done", "done": 4, "of": 4}
    # 02:30 UTC on 17 December is 03:30 on the server: still Wednesday's game day.
    yesterday = answer(exact, notes=all_four, notes_read_at=datetime(2026, 12, 17, 2, 30, tzinfo=UTC))
    assert yesterday["today"] == {"state": "due", "done": None, "of": None}
    assert yesterday["weeks"][1]["days"][3]["state"] == "due"
    one_of_four = {"commissions_done": 1, "commissions_max": 4}
    assert answer(exact, notes=one_of_four, notes_read_at=READ_TODAY)["today"] == {"state": "due", "done": 1, "of": 4}
    none_to_do = {"commissions_done": 0, "commissions_max": 0}
    assert answer(exact, notes=none_to_do, notes_read_at=READ_TODAY)["today"]["state"] == "due"
    assert answer(exact)["today"] == {"state": "due", "done": None, "of": None}
    assert day_states(exact, first=FIRST, today=TODAY, settled_before=TODAY, today_done=True,
                      restored=frozenset())[TODAY] == "done"


# ------------------------------------------------------------------ the setting's list


def test_restores_from_keeps_only_its_own_shape():
    good = {"uid": UID, "day": "2026-12-16", "at": "2026-12-17T19:02:11+00:00"}
    raw = [
        good,
        {"uid": 700000002, "day": "2026-12-15", "at": "2026-12-16T19:02:11+00:00"},  # another UID
        {**good, "kind": "streak"},  # a newer version's shape
        {"uid": str(UID), "day": "2026-12-16", "at": "2026-12-17T19:02:11+00:00"},
        {"uid": True, "day": "2026-12-16", "at": "2026-12-17T19:02:11+00:00"},
        {"uid": UID, "day": "16/12/2026", "at": "2026-12-17T19:02:11+00:00"},
        {"uid": UID, "day": "20261216", "at": "2026-12-17T19:02:11+00:00"},
        {"uid": UID, "day": "2026-02-30", "at": "2026-12-17T19:02:11+00:00"},
        {"uid": UID, "day": "2026-12-16", "at": "2026-12-17T19:02:11"},  # no zone
        {"uid": UID, "day": "2026-12-16", "at": "2026-12-17"},
        {"uid": UID, "day": "2026-12-16", "at": 1765998131},
        {"uid": UID, "day": "2026-12-16", "at": "0001-01-01T00:00:00+00:00"},  # no server's zone can hold it
        {"uid": UID, "day": "2026-12-16"},
        "2026-12-16", None, 5, [good],
    ]
    assert restores_from(raw, UID) == [Restore(UID, dec(16), datetime(2026, 12, 17, 19, 2, 11, tzinfo=UTC))]
    assert restores_from(raw, None) == []
    for other in (None, "x", 5, good, {"restores": raw}):
        assert restores_from(other, UID) == []


def test_a_full_list_drops_its_oldest_restore_for_a_new_one():
    def entry(day: int, hour: int, uid: int = UID) -> dict:
        return {"uid": uid, "day": f"2026-12-{day:02d}", "at": f"2026-12-{day + 1:02d}T{hour:02d}:00:00+00:00"}

    newer = {**entry(1, 9), "kind": "streak"}  # a newer version's, of another shape: never dropped
    new = entry(16, 12)
    assert with_restore([entry(2, 8)], new, 3) == [entry(2, 8), new]
    assert with_restore([newer, entry(5, 8), entry(2, 8, 700000002), entry(9, 8)], new, 4) == [
        newer, entry(5, 8), entry(9, 8), new,
    ]  # another account's restore of the 2nd is the oldest
    assert with_restore([newer, newer], new, 2) is None
    assert with_restore([], new, 0) is None


# ------------------------------------------------------------------ the answer


def test_no_history_is_not_known():
    streak = answer({}, last_read=None, has_history=False)
    assert streak["known"] is False
    assert (streak["now"], streak["longest"], streak["restores_left"]) == (0, 0, 0)
    assert streak["weeks"] == []
    assert streak["offer"] is None
    assert streak["next_restore"] is None


def test_the_answer_has_its_keys_and_the_next_reset():
    streak = answer(log(range(1, 17)))
    assert set(streak) == {
        "known", "now", "longest", "today", "resets_at", "weeks", "offer", "restores_left", "next_restore",
    }
    assert streak["known"] is True
    assert (streak["now"], streak["longest"]) == (16, 16)
    assert streak["resets_at"] == "2026-12-18T03:00:00+00:00"  # 04:00 on the server
    late = answer(log(range(1, 17)), now=datetime(2026, 12, 18, 2, 59, tzinfo=UTC))
    assert late["resets_at"] == "2026-12-18T03:00:00+00:00"


def test_weeks_run_monday_to_sunday_with_later_days():
    streak = answer(log(range(1, 17)))
    last, this = streak["weeks"]
    assert (last["start"], this["start"]) == ("2026-12-07", "2026-12-14")
    for week in (last, this):
        start = date.fromisoformat(week["start"])
        assert start.weekday() == 0
        assert [day["day"] for day in week["days"]] == [(start + timedelta(days=n)).isoformat() for n in range(7)]
    assert [day["state"] for day in last["days"]] == ["done"] * 7
    assert [day["state"] for day in this["days"]] == ["done", "done", "done", "due", "later", "later", "later"]
