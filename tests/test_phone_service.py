"""`Phone`: turning it on and off, pairing, and what goes to the server and when (the phone app's design, sections 4 to 6;
contracts C3 to C5). The server is FakeCloud, the clock the test's."""
from __future__ import annotations

import asyncio
import base64
import hashlib
import logging
from datetime import timedelta

import pytest

from cloud_fakes import FakeCloud, answer
from guildboard import __version__, logging_setup
from guildboard.cloud.client import CloudClient
from guildboard.cloud.models import OnlineRefused
from guildboard.cloud.session import CloudSession, CloudStore
from guildboard.events import EventBus
from guildboard.phone import crypt, frames, service
from guildboard.phone.demo import DemoPhone
from guildboard.phone.keep import KeepStore, PhoneKeep
from guildboard.phone.service import Made, Phone
from guildboard.store import iso
from support import FakeSleep

USER = "00000000-0000-4000-8000-00000000000a"
OTHER = "00000000-0000-4000-8000-00000000000b"
PHONE = {"id": "22222222-2222-4222-8222-222222222222", "name": "Pixel 8", "since": "s", "last_seen": "l"}
ROUTES = ("/api/board", "/api/timers")


def rpc(name: str) -> tuple[str, str]:
    return "POST", f"/rest/v1/rpc/{name}"


def overview(phones=(PHONE,), copy="mine", number=0, size=1000):
    return answer(200, {
        "copy": copy, "number": number, "sent_at": "2026-10-13T08:00:00+00:00", "bytes": size, "waiting": False,
        "phones": list(phones),
    })


def refused(code: str, detail: str = ""):
    return answer(400, {"code": "P0001", "message": code, "details": detail})


class Bench:
    def __init__(self, tmp_path, clock, **answers) -> None:
        self.clock, self.bus, self.lost = clock, EventBus(), False
        self.cloud = FakeCloud({rpc("phone_overview"): overview(), rpc("phone_push"): answer(200, {"bytes": 10}),
                                rpc("phone_on"): answer(200, {"ok": True}), rpc("phone_off"): answer(200, {"ok": True}),
                                **{rpc(name): value for name, value in answers.items()}})
        self.sessions = CloudStore(tmp_path / "cloud.bin")
        self.sign_in(USER)
        self.keeps = KeepStore(tmp_path / "phone.bin")
        self.parts = {route: {"answer": {"value": 1}} for route in ROUTES}
        self.sleep = FakeSleep(clock)
        self.phone = Phone(
            self.keeps, CloudClient(self.sessions, fetch=self.cloud, now=lambda: clock.now().timestamp()), clock, self.bus,
            self.build, self.sleep,
            shown=lambda: True, lost=lambda: self.lost, pc=lambda: "MY-PC",
        )

    async def build(self) -> Made:
        return Made(dict(self.parts), "2026-10-13T07:00:00+00:00", "parchment")

    def sign_in(self, user: str) -> None:
        self.sessions.save(CloudSession(f"ACCESS-{user}", f"REFRESH-{user}", self.clock.now().timestamp() + 10**7,
                                        user, "Nova", "5120"))

    def asked(self, name: str) -> list[dict]:
        return [self.cloud.body(index) for index, request in enumerate(self.cloud.requests)
                if request[1] == f"/rest/v1/rpc/{name}"]

    async def on(self) -> None:
        await self.phone.turn_on(False)
        assert self.phone.view()["state"] == "on"

    async def after(self, seconds: float) -> None:
        self.clock.advance(seconds=seconds)
        await self.phone.tick()

    def change(self, route: str = "/api/board", value: int = 2) -> None:
        self.parts[route] = {"answer": {"value": value}}
        self.bus.publish("timers_changed")

    def opened(self, push: dict) -> tuple[dict, dict[str, object]]:
        """A push as a phone reads it: its manifest, and its rows by route."""
        key, number = self.keeps.load().key, push["p_number"]
        manifest = crypt.unpack(crypt.unseal(key, f"manifest:{number}", base64.b64decode(push["p_manifest"])))
        routes = {entry["name"]: route for route, entry in manifest["parts"].items()}
        rows = {}
        for row in push["p_rows"]:
            packed = crypt.unseal(key, row["name"], base64.b64decode(row["body"]))
            route = routes[row["name"]]
            assert hashlib.sha256(packed).hexdigest() == manifest["parts"][route]["sha256"]
            rows[route] = crypt.unpack(packed)
        return manifest, rows


@pytest.fixture
def bench(tmp_path, clock) -> Bench:
    return Bench(tmp_path, clock)


async def test_nothing_is_asked_while_phone_is_off_or_signed_out(bench):
    for _ in range(3):
        bench.change()
        await bench.after(600)
    await bench.phone.look_if_stale()
    assert bench.cloud.requests == [] and bench.phone.view()["state"] == "off"
    bench.sessions.delete()
    await bench.after(600)
    assert bench.cloud.requests == [] and bench.phone.view()["state"] == "signed_out"
    with pytest.raises(OnlineRefused):
        await bench.phone.turn_on(False)


async def test_with_no_phone_connected_nothing_is_sent_or_asked_again(tmp_path, clock):
    bench = Bench(tmp_path, clock, phone_overview=overview(phones=()))
    await bench.on()
    before = len(bench.cloud.requests)
    for _ in range(3):
        bench.change()
        await bench.after(600)
    assert len(bench.cloud.requests) == before and bench.asked("phone_push") == []


async def test_turning_on_makes_a_copy_and_a_key(bench):
    await bench.on()
    keep = bench.keeps.load()
    assert bench.asked("phone_on") == [{"p_copy": keep.copy_id, "p_take": False}]
    assert keep.user_id == USER and len(keep.key) == 32 and keep.number == 0
    view = bench.phone.view()
    assert view == {
        "shown": True, "state": "on", "phones": [PHONE], "sent_at": "2026-10-13T08:00:00+00:00", "bytes": 1000,
        "waiting": False, "message": None, "elsewhere": False,
    }


async def test_another_pcs_copy_is_taken_only_when_asked(tmp_path, clock):
    bench = Bench(tmp_path, clock, phone_on=[refused("phone_elsewhere"), answer(200, {"ok": True})])
    view = await bench.phone.turn_on(False)
    assert view["state"] == "off" and view["elsewhere"] and bench.keeps.load() is None
    view = await bench.phone.turn_on(True)
    assert view["state"] == "on" and not view["elsewhere"] and bench.asked("phone_on")[1]["p_take"] is True


async def test_a_push_goes_twenty_seconds_after_the_last_change_and_at_most_once_a_minute(bench):
    await bench.on()
    await bench.after(0)  # the first tick after the start sends what there is, once all is quiet
    await bench.after(19)
    assert bench.asked("phone_push") == []
    await bench.after(2)
    assert len(bench.asked("phone_push")) == 1
    bench.change()
    await bench.phone.tick()
    await bench.after(30)  # quiet for long enough, but the last push was 30 seconds ago
    assert len(bench.asked("phone_push")) == 1
    await bench.after(31)
    assert len(bench.asked("phone_push")) == 2
    bench.change(value=3)
    await bench.phone.tick()
    await bench.after(100)
    bench.change(value=4)
    await bench.phone.tick()
    await bench.after(10)  # a change 10 seconds ago: not quiet yet
    assert len(bench.asked("phone_push")) == 3


async def test_a_push_holds_the_changed_parts_the_gone_names_and_the_next_manifest(bench):
    await bench.on()
    await bench.phone.push_now()
    first = bench.asked("phone_push")[0]
    manifest, rows = bench.opened(first)
    assert first["p_number"] == 1 and first["p_gone"] == [] and set(rows) == set(ROUTES)
    assert manifest == {
        "format": 1, "number": 1, "made_at": "2026-10-13T08:00:00+00:00", "read_at": "2026-10-13T07:00:00+00:00",
        "pc": "MY-PC", "guildboard": __version__, "theme": "parchment", "parts": manifest["parts"],
    }
    await bench.phone.push_now()
    assert len(bench.asked("phone_push")) == 1  # nothing changed: nothing goes
    bench.change("/api/board")
    del bench.parts["/api/timers"]
    bench.parts["/api/calendar"] = {"answer": {}}
    await bench.phone.push_now()
    second = bench.asked("phone_push")[1]
    manifest, rows = bench.opened(second)
    assert second["p_number"] == 2 and rows == {"/api/board": {"answer": {"value": 2}}, "/api/calendar": {"answer": {}}}
    assert second["p_gone"] == [crypt.row_name(bench.keeps.load().key, "/api/timers")]
    assert set(manifest["parts"]) == {"/api/board", "/api/calendar"}
    assert bench.keeps.load().number == 2 and set(bench.keeps.load().sent) == {"/api/board", "/api/calendar"}


async def test_the_manifest_names_what_the_server_holds_of_a_part_not_sent_again(bench):
    bench.parts["/api/board"] = {"answer": {"now": "a", "value": 1}}
    await bench.on()
    await bench.phone.push_now()
    held = bench.opened(bench.asked("phone_push")[0])[0]["parts"]["/api/board"]
    bench.parts["/api/board"] = {"answer": {"now": "b", "value": 1}}  # only `now` moved on
    bench.change("/api/timers")
    await bench.phone.push_now()
    manifest, rows = bench.opened(bench.asked("phone_push")[1])
    assert set(rows) == {"/api/timers"} and manifest["parts"]["/api/board"] == held


async def test_a_push_whose_answer_was_lost_is_followed_by_one_with_a_higher_number(tmp_path, clock):
    bench = Bench(tmp_path, clock, phone_push=[
        answer(200, {"bytes": 1}), OSError("gone"), refused("phone_old"), answer(200, {"bytes": 1}),
    ], phone_overview=overview(number=2))
    await bench.on()
    await bench.phone.push_now()
    bench.change()
    await bench.phone.push_now()  # applied on the server, and the answer lost
    assert bench.phone.view()["message"] == service.OFFLINE and bench.keeps.load().number == 1
    bench.parts["/api/board"] = {"answer": {"value": 1}}  # back to what was last known to be there
    await bench.after(service.RETRY_SECONDS + 1)
    await bench.after(service.QUIET_SECONDS + service.PUSH_EVERY)
    pushes = bench.asked("phone_push")
    assert [push["p_number"] for push in pushes] == [1, 2, 2, 3]
    assert set(bench.opened(pushes[-1])[1]) == {"/api/board"}  # sent again: what is there is not known
    assert bench.keeps.load().number == 3 and bench.phone.view()["message"] is None


@pytest.mark.parametrize("detail, sentence", [("", service.MOVED), ("no_copy", service.EXPIRED)])
async def test_a_copy_that_is_no_longer_this_pcs_turns_phone_off_here(tmp_path, clock, detail, sentence):
    bench = Bench(tmp_path, clock, phone_push=refused("phone_moved", detail))
    await bench.on()
    await bench.phone.push_now()
    view = bench.phone.view()
    assert view["state"] == "off" and view["message"] == sentence and view["phones"] == []
    assert not (tmp_path / "phone.bin").exists()


@pytest.mark.parametrize("copy, sentence", [("other", service.MOVED), ("none", service.EXPIRED)])
async def test_the_overview_says_the_copy_is_gone(tmp_path, clock, copy, sentence):
    bench = Bench(tmp_path, clock, phone_overview=[overview(), overview(copy=copy, phones=())])
    await bench.on()
    await bench.after(service.STALE_SECONDS)
    await bench.phone.look_if_stale()
    assert bench.phone.view()["state"] == "off" and bench.phone.view()["message"] == sentence


async def test_a_busy_server_is_said_to_nobody_and_tried_again_after_five_minutes(tmp_path, clock):
    bench = Bench(tmp_path, clock, phone_push=[refused("phone_busy"), answer(200, {"bytes": 1})])
    await bench.on()
    await bench.phone.push_now()
    assert bench.phone.view()["message"] is None
    await bench.after(service.RETRY_SECONDS - 5)
    assert len(bench.asked("phone_push")) == 1
    await bench.after(service.QUIET_SECONDS + 10)
    assert len(bench.asked("phone_push")) == 2


async def test_a_full_server_is_said(tmp_path, clock):
    bench = Bench(tmp_path, clock, phone_push=refused("phone_full", "project_full"))
    await bench.on()
    await bench.phone.push_now()
    assert bench.phone.view()["message"] == service.FULL and bench.phone.view()["state"] == "on"


async def test_a_part_too_large_is_left_out_and_the_rest_goes(bench, caplog):
    bench.parts["/api/big"] = {"answer": {"text": base64.b64encode(__import__("os").urandom(400_000)).decode()}}
    await bench.on()
    with caplog.at_level(logging.WARNING):
        await bench.phone.push_now()
    manifest, rows = bench.opened(bench.asked("phone_push")[0])
    assert set(rows) == set(manifest["parts"]) == set(ROUTES) and "/api/big" in caplog.text


async def test_five_hundred_parts_are_the_most_of_a_push(bench):
    bench.parts = {f"/api/{number}": {"answer": {}} for number in range(service.MOST_ROWS + 3)}
    await bench.on()
    await bench.phone.push_now()
    manifest, rows = bench.opened(bench.asked("phone_push")[0])
    assert len(rows) == len(manifest["parts"]) == service.MOST_ROWS


async def test_the_code_holds_the_key_and_the_server_gets_the_codes_hash(tmp_path, clock):
    bench = Bench(tmp_path, clock, phone_begin=answer(200, {"until": "2026-10-13T08:10:00+00:00"}),
                  phone_overview=overview(phones=()))
    await bench.on()
    given = await bench.phone.connect()
    assert bench.phone.view()["waiting"]
    text = given["code"]
    assert given["until"] == iso(clock.now() + service.CODE_LASTS) and given["phones"] == [] and text.startswith("GB1:P:") and len(text) == 6 + 86
    raw = base64.urlsafe_b64decode(text[6:] + "==")
    keep = bench.keeps.load()
    assert raw[:32] == keep.key and bench.asked("phone_begin") == [
        {"p_copy": keep.copy_id, "p_code_hash": hashlib.sha256(raw[32:]).hexdigest()},
    ]
    for secret in (text, text[6:], keep.key.hex(), raw[32:].hex()):
        assert logging_setup.redact(secret) == logging_setup.MASK
    await bench.phone.close()


async def test_a_codes_time_is_on_this_pcs_clock_however_wrong_that_is(tmp_path, clock):
    """The window counts the minutes on the core's clock: the server's own time would close a code at once on a PC that is fast."""
    bench = Bench(tmp_path, clock, phone_begin=answer(200, {"until": "2026-10-13T07:00:00+00:00"}))
    await bench.on()
    given = await bench.phone.connect()
    assert given["until"] == iso(clock.now() + service.CODE_LASTS) and given["phones"] == [PHONE["id"]]
    await bench.phone.close()


async def test_no_code_is_made_while_the_phones_there_now_are_not_known(tmp_path, clock):
    """A phone connected before would be taken for the one that has just scanned the code."""
    bench = Bench(tmp_path, clock, phone_overview=OSError("no network"), phone_begin=BEGUN)
    await bench.on()
    with pytest.raises(OnlineRefused) as raised:
        await bench.phone.connect()
    assert raised.value.sentence == service.OFFLINE and bench.asked("phone_begin") == []


async def test_turning_on_again_after_a_lost_answer_names_the_same_copy(tmp_path, clock):
    """The server may have made it: with another name this PC would be told that another PC has Phone."""
    bench = Bench(tmp_path, clock, phone_on=[OSError("no network"), answer(200, {"ok": True})])
    assert (await bench.phone.turn_on(False))["message"] == service.OFFLINE
    assert (await bench.phone.turn_on(False))["state"] == "on"
    first, second = bench.asked("phone_on")
    assert first["p_copy"] == second["p_copy"] == bench.keeps.load().copy_id
    await bench.phone.turn_off()
    await bench.phone.turn_on(False)
    assert bench.asked("phone_on")[2]["p_copy"] != first["p_copy"]


async def test_a_push_that_could_not_be_written_down_is_tried_again(bench, monkeypatch):
    await bench.on()
    save = bench.keeps.save

    def full(keep):
        monkeypatch.setattr(bench.keeps, "save", save)
        raise OSError("the disk is full")

    monkeypatch.setattr(bench.keeps, "save", full)
    with pytest.raises(OSError):
        await bench.phone.push_now()
    assert bench.asked("phone_push") == []
    await bench.after(service.RETRY_SECONDS + service.PUSH_EVERY)
    assert len(bench.asked("phone_push")) == 1


async def test_everything_is_sent_once_a_phone_has_claimed_the_code(tmp_path, clock):
    bench = Bench(tmp_path, clock, phone_begin=answer(200, {"until": "2026-10-13T08:10:00+00:00"}), phone_overview=[
        overview(phones=()), overview(phones=()), overview(phones=()), overview(),
    ])
    await bench.on()
    await bench.phone.connect()
    await bench.phone._pairing  # the wait ends by itself
    assert set(bench.opened(bench.asked("phone_push")[0])[1]) == set(ROUTES)
    assert not bench.phone.view()["waiting"] and service.POLL_SECONDS in bench.sleep.calls
    await bench.phone.close()


async def test_a_code_waits_ten_minutes_at_most(tmp_path, clock):
    bench = Bench(tmp_path, clock, phone_begin=answer(200, {"until": "2026-10-13T08:10:00+00:00"}),
                  phone_overview=overview(phones=()))
    await bench.on()
    await bench.phone.connect()
    await bench.phone._pairing  # the wait ends by itself
    assert not bench.phone.view()["waiting"] and bench.sleep.calls.count(service.POLL_SECONDS) == 300
    asked = len(bench.cloud.requests)
    await bench.after(600)
    assert len(bench.cloud.requests) == asked and bench.asked("phone_push") == []


BEGUN = answer(200, {"until": "2026-10-13T08:10:00+00:00"})
ENDED = answer(200, {"until": None})


def ends_asked(bench: Bench) -> int:
    return sum(1 for body in bench.asked("phone_begin") if body["p_code_hash"] is None)


async def waiting_code(tmp_path, clock, *ends, **more) -> Bench:
    more.setdefault("phone_overview", overview(phones=()))
    bench = Bench(tmp_path, clock, phone_begin=[BEGUN, *ends], **more)
    await bench.on()
    await bench.phone.connect()
    return bench


async def test_closing_the_code_ends_it_on_the_server_even_while_another_request_runs(tmp_path, clock):
    bench = await waiting_code(tmp_path, clock, ENDED)
    async with bench.phone._lock:  # a push, a look or anything else of the player's is under way
        view = await asyncio.wait_for(bench.phone.stop(), 1)
        assert not view["waiting"]
    await bench.phone._ending
    assert ends_asked(bench) == 1
    await bench.phone.close()


async def test_a_code_closed_while_it_is_being_made_is_given_to_nobody_and_ended(tmp_path, clock, monkeypatch):
    bench = Bench(tmp_path, clock, phone_begin=[BEGUN, ENDED], phone_overview=overview(phones=()))
    await bench.on()
    ask, asked, answered = bench.phone._rpc, asyncio.Event(), asyncio.Event()

    async def slow(name, args):
        if name == "phone_begin" and args["p_code_hash"] is not None:
            asked.set()
            await answered.wait()
        return await ask(name, args)

    monkeypatch.setattr(bench.phone, "_rpc", slow)
    making = asyncio.create_task(bench.phone.connect())
    await asked.wait()
    assert not (await asyncio.wait_for(bench.phone.stop(), 1))["waiting"]
    answered.set()
    with pytest.raises(OnlineRefused) as raised:
        await making
    assert raised.value.sentence == service.CLOSED
    await bench.phone._ending
    assert ends_asked(bench) == 1 and not bench.phone.view()["waiting"]
    await bench.phone.close()


async def test_the_end_of_a_code_is_tried_until_the_server_says_yes(tmp_path, clock):
    bench = await waiting_code(tmp_path, clock, OSError("no network"), answer(500), ENDED)
    await bench.phone.stop()
    await bench.phone._ending
    assert ends_asked(bench) == 3 and bench.sleep.calls.count(service.END_RETRY_SECONDS) == 2
    await bench.phone.close()


async def test_the_end_of_a_code_is_given_up_when_the_code_has_ended_by_itself(tmp_path, clock):
    bench = await waiting_code(tmp_path, clock, OSError("no network"))
    started = clock.now()
    await bench.phone.stop()
    await bench.phone._ending
    assert clock.now() - started <= service.CODE_LASTS + timedelta(seconds=30)
    assert 100 <= ends_asked(bench) <= 130
    await bench.phone.close()


async def test_turning_phone_off_ends_the_tries(tmp_path, clock):
    bench = await waiting_code(tmp_path, clock, OSError("no network"))
    await bench.phone.stop()
    ending = bench.phone._ending
    await bench.phone.turn_off()
    await asyncio.gather(ending, return_exceptions=True)
    asked = ends_asked(bench)
    for _ in range(50):
        await asyncio.sleep(0)
    assert ending.done() and ends_asked(bench) == asked
    await bench.phone.close()


async def test_a_copy_taken_over_ends_the_tries(tmp_path, clock):
    bench = await waiting_code(tmp_path, clock, refused("phone_moved"))
    await bench.phone.stop()
    await bench.phone._ending
    assert ends_asked(bench) == 1 and bench.phone.view()["state"] == "off"
    await bench.phone.close()


async def test_a_phone_that_claimed_the_code_just_before_it_was_closed_is_listed_and_sent_to(tmp_path, clock):
    bench = await waiting_code(
        tmp_path, clock, ENDED, phone_overview=[overview(phones=()), overview(phones=()), overview()],
    )
    await bench.phone.stop()
    await bench.phone._ending
    await bench.phone._pairing
    assert bench.phone.view()["phones"] == [PHONE] and not bench.phone.view()["waiting"]
    pushes = bench.asked("phone_push")
    assert len(pushes) == 1 and set(bench.opened(pushes[0])[1]) == set(ROUTES)
    await bench.phone.close()


async def test_three_phones_are_the_most(tmp_path, clock):
    bench = Bench(tmp_path, clock, phone_begin=refused("phone_many"))
    await bench.on()
    with pytest.raises(OnlineRefused) as raised:
        await bench.phone.connect()
    assert raised.value.sentence == service.MANY


async def test_forgetting_a_phone(tmp_path, clock):
    bench = Bench(tmp_path, clock, phone_forget=answer(200, {"ok": True}),
                  phone_overview=[overview(), overview(phones=())])
    await bench.on()
    view = await bench.phone.forget(PHONE["id"])
    assert bench.asked("phone_forget") == [{"p_copy": bench.keeps.load().copy_id, "p_phone": PHONE["id"]}]
    assert view["phones"] == []


async def test_turning_off_takes_the_copy_off_the_server_and_then_forgets_the_key(tmp_path, bench):
    await bench.on()
    view = await bench.phone.turn_off()
    assert view["state"] == "off" and view["message"] is None and not (tmp_path / "phone.bin").exists()
    assert len(bench.asked("phone_off")) == 1


async def test_turning_off_offline_keeps_phone_on_and_says_why(tmp_path, clock):
    bench = Bench(tmp_path, clock, phone_off=OSError("no network"))
    await bench.on()
    view = await bench.phone.turn_off()
    assert view["state"] == "on" and view["message"] == service.NOT_TURNED_OFF_OFFLINE
    assert bench.keeps.load() is not None
    with pytest.raises(OnlineRefused) as raised:  # and signing out is refused with the same sentence
        await bench.phone.before_sign_out()
    assert raised.value.sentence == service.NOT_TURNED_OFF_OFFLINE and bench.keeps.load() is not None


async def test_a_session_the_server_ended_only_pauses(bench):
    await bench.on()
    bench.lost = True
    asked = len(bench.cloud.requests)
    bench.change()
    await bench.after(600)
    assert bench.phone.view()["state"] == "paused" and len(bench.cloud.requests) == asked
    await bench.phone.before_sign_out()  # nothing can be told: the key stays for the same account
    assert bench.keeps.load() is not None
    bench.lost = False
    await bench.after(1)
    await bench.after(service.QUIET_SECONDS + service.PUSH_EVERY)
    assert bench.phone.view()["state"] == "on" and len(bench.asked("phone_push")) == 1


async def test_another_accounts_session_finds_phone_off_and_the_key_gone(tmp_path, bench):
    await bench.on()
    bench.sign_in(OTHER)
    assert bench.phone.view()["state"] == "off" and not (tmp_path / "phone.bin").exists()


async def test_a_deleted_account_takes_the_key(tmp_path, bench):
    await bench.on()
    asked = len(bench.cloud.requests)
    bench.phone.account_deleted()
    assert not (tmp_path / "phone.bin").exists() and len(bench.cloud.requests) == asked


@pytest.mark.parametrize("while_", ["build", "push"])
async def test_an_account_deleted_while_a_push_is_made_does_not_leave_its_key(tmp_path, clock, while_):
    bench = Bench(tmp_path, clock)
    await bench.on()
    build, rpc_ = bench.build, bench.phone._rpc

    async def built():
        if while_ == "build":
            bench.phone.account_deleted()
        return await build()

    async def asked(name, args):
        done = await rpc_(name, args)
        if while_ == "push" and name == "phone_push":
            bench.phone.account_deleted()
        return done

    bench.phone._build, bench.phone._rpc = built, asked
    await bench.phone.push_now()
    assert bench.keeps.load() is None and not (tmp_path / "phone.bin").exists()
    assert len(bench.asked("phone_push")) == (0 if while_ == "build" else 1)


async def test_the_demo_gives_the_same_answers_and_has_no_client(clock, bench):
    demo = DemoPhone(EventBus(), clock, shown=lambda: True)
    assert set(demo.view()) == set(bench.phone.view()) and demo.view()["state"] == "on" and demo.view()["phones"]
    given = await demo.connect()
    assert len(given["code"]) == 92 and demo.view()["waiting"]
    assert not (await demo.stop())["waiting"]
    assert (await demo.forget(demo.view()["phones"][0]["id"]))["phones"] == []
    assert (await demo.turn_off())["state"] == "off" and (await demo.turn_on(False))["state"] == "on"
    await demo.run()
