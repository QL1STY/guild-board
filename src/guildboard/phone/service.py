"""`Phone`: the one thing the core and the API call for the copy the phone reads (the design, sections 4 to 6). It turns
Phone on and off, pairs a phone, and sends the parts that changed. It talks to the server through `cloud/client.py` alone,
and it asks nothing at all while Phone is off."""
from __future__ import annotations

import asyncio
import base64
import hashlib
import logging
import platform
import secrets
import uuid
from dataclasses import dataclass, replace
from datetime import datetime, timedelta
from typing import Any, Awaitable, Callable, Mapping

from guildboard import __version__
from guildboard.clock import Clock
from guildboard.cloud.client import CloudClient, CloudOffline, CloudRefused, SessionLost
from guildboard.cloud.models import SIGN_IN_AGAIN, SIGN_IN_FIRST, OnlineRefused
from guildboard.events import EventBus
from guildboard.logging_setup import register_secret
from guildboard.phone import FORMAT, SHOWN, crypt, frames
from guildboard.phone.keep import KeepStore, PhoneKeep
from guildboard.store import iso

log = logging.getLogger(__name__)

QUIET_SECONDS = 20  # a push goes once nothing has changed for this long
PUSH_EVERY = 60  # and at most this often
RETRY_SECONDS = 300  # after a push that did not go through
TICK_SECONDS = 5  # how often what waits is looked at
STALE_SECONDS = 60  # Settings reads the phones again when what is known is older
POLL_SECONDS = 2  # while a code waits for a phone
CODE_LASTS = timedelta(minutes=10)
END_RETRY_SECONDS = 5  # while the server has not yet ended a code the player closed
MOST_ROW_BYTES = 262_144  # a sealed value the server takes (0006_phone.sql)
MOST_ROWS = 500  # rows, and names gone, in one push
PAIR_PREFIX = "GB1:P:"
# The bus events that change no part of the copy.
UNRELATED = frozenset({
    "phone_changed", "online_changed", "overlay_line", "overlay_changed", "window_changed", "map_changed",
    "update_changed", "shutdown",
})

OFFLINE = "The online server cannot be reached."
MOVED = "Phone now runs on your other PC."
EXPIRED = "Phone is off: the online server no longer has its copy. A copy not updated for 90 days is deleted."
NOT_ON = "Turn Phone on first."
NOT_TURNED_ON = "Phone could not be turned on. Try again later."
NO_PLACE = "There is no place for another player's copy on the online server yet."
NOT_TURNED_OFF_OFFLINE = "Phone could not be turned off: the online server cannot be reached."
NOT_TURNED_OFF = "Phone could not be turned off. Try again later."
NO_CODE = "No code could be made. Try again later."
CLOSED = "The code was closed."
MANY = "3 phones can be connected at most. Disconnect one first."
NOT_FORGOTTEN = "The phone could not be disconnected. Try again later."
FULL = "The copy could not be sent: there is no more room for it on the online server."
NOT_SENT = "The copy could not be sent. Guild Board will try again."


@dataclass(frozen=True)
class Made:
    """What the core hands to a push: the parts (phone/parts.py), when the last good sync was, and the PC's theme."""

    parts: Mapping[str, Mapping[str, Any]]
    read_at: str | None
    theme: str


def manifest_of(
    key: bytes, number: int, made_at: str, read_at: str | None, pc: str, theme: str, shas: Mapping[str, str],
) -> dict[str, Any]:
    """The manifest (contract C3): `shas` is each part's route with the SHA-256 of its gzipped bytes."""
    return {
        "format": FORMAT, "number": number, "made_at": made_at, "read_at": read_at, "pc": pc,
        "guildboard": __version__, "theme": theme,
        "parts": {route: {"name": crypt.row_name(key, route), "sha256": sha} for route, sha in shas.items()},
    }


def pair_code(key: bytes, code: bytes) -> str:
    """The QR code's text (contract C4)."""
    return PAIR_PREFIX + base64.urlsafe_b64encode(key + code).decode("ascii").rstrip("=")


def _b64(data: bytes) -> str:
    return base64.b64encode(data).decode("ascii")


class Phone:
    def __init__(
        self,
        keep: KeepStore,
        client: CloudClient,
        clock: Clock,
        bus: EventBus,
        build: Callable[[], Awaitable[Made]],
        sleep: Callable[[float], Awaitable[None]] = asyncio.sleep,
        *,
        shown: Callable[[], bool] = lambda: SHOWN,
        lost: Callable[[], bool] = lambda: False,
        on_lost: Callable[[SessionLost], None] = lambda error: None,
        pc: Callable[[], str] = platform.node,
    ) -> None:
        self._keep = keep
        self._client = client
        self._clock = clock
        self._bus = bus
        self._build = build
        self._sleep = sleep
        self._shown = shown
        self._lost = lost  # whether the server has refused the online session for good
        self._on_lost = on_lost
        self._pc = pc
        self._events = bus.subscribe()
        self._lock = asyncio.Lock()  # one change of the copy on the server at a time
        self._pairing: asyncio.Task[None] | None = None  # looks for the phone while a code waits
        self._ending: asyncio.Task[None] | None = None  # ends a closed code on the server
        self._until: datetime | None = None  # while a code waits for a phone: when it ends
        self._round = 0  # counts the codes ended here: what waits for one of an earlier round goes on no more
        self._stops = 0  # counts the presses of Close, which a code still being made has to see
        self._message: str | None = None
        self._elsewhere = False  # the server holds the copy of another PC
        self._tried: tuple[str, str] | None = None  # whose copy was asked for, and its id, while the answer is not known
        self._reset()

    def _reset(self) -> None:
        """What is known of the copy on the server, and what waits to go to it: nothing."""
        self._phones: list[dict[str, Any]] = []
        self._seen: set[str] | None = None  # the phones' ids as last read; None before any read
        self._sent_at: str | None = None
        self._bytes: int | None = None
        self._looked_at: float | None = None
        self._changed_at: float | None = None  # when something last changed that has not gone yet
        self._pushed_at: float | None = None
        self._quiet_until = 0.0
        self._everything = False  # a phone has come: every part goes, changed or not

    def _now(self) -> float:
        return self._clock.now().timestamp()

    # ------------------------------------------------------------------ what the pages read
    def _kept(self) -> PhoneKeep | None:
        """The copy's key, if Phone is on for the account signed in. Another account starts with Phone off."""
        keep, user = self._keep.load(), self._client.user_id()
        if keep is not None and user is not None and keep.user_id != user:
            self._keep.delete()
            self._end_waiting()
            self._reset()
            self._message, self._elsewhere = None, False
            return None
        return keep

    def view(self) -> dict[str, Any]:
        keep, user = self._kept(), self._client.user_id()
        if user is None:
            state = "signed_out"
        elif keep is None:
            state = "off"
        else:
            state = "paused" if self._lost() else "on"
        return {
            "shown": self._shown(),
            "state": state,
            "phones": [dict(phone) for phone in self._phones] if keep is not None else [],
            "sent_at": self._sent_at if keep is not None else None,
            "bytes": self._bytes if keep is not None else None,
            "waiting": self._until is not None and self._clock.now() < self._until,
            "message": self._message,
            "elsewhere": self._elsewhere,
        }

    def _publish(self) -> None:
        self._bus.publish("phone_changed")

    # ------------------------------------------------------------------ the server
    async def _rpc(self, name: str, args: Mapping[str, Any]) -> Any:
        try:
            return await self._client.rpc(name, args)
        except SessionLost as lost:
            self._on_lost(lost)
            raise

    def _turn_off_here(self, message: str | None = None) -> None:
        """Phone is off on this PC: the key goes. The server is not asked anything."""
        self._end_waiting()
        self._keep.delete()
        self._reset()
        self._message, self._elsewhere = message, message == MOVED
        self._publish()

    def _moved(self, refused: CloudRefused) -> None:
        self._turn_off_here(EXPIRED if refused.detail == "no_copy" else MOVED)

    # ------------------------------------------------------------------ on and off
    async def turn_on(self, take: bool) -> dict[str, Any]:
        """A new copy with a new key. Where another PC of the account has one, nothing changes unless `take` is true."""
        async with self._lock:
            if self._client.user_id() is None:
                raise OnlineRefused(SIGN_IN_FIRST)
            if self._lost():
                raise OnlineRefused(SIGN_IN_AGAIN)
            if self._kept() is not None:
                return self.view()
            self._message, self._elsewhere = None, False
            user, key = str(self._client.user_id()), secrets.token_bytes(32)
            # After a lost answer the server may hold the copy asked for: it is asked for again by the same id.
            copy_id = self._tried[1] if self._tried is not None and self._tried[0] == user else str(uuid.uuid4())
            self._tried = (user, copy_id)
            register_secret(key.hex())
            try:
                await self._rpc("phone_on", {"p_copy": copy_id, "p_take": take})
            except CloudRefused as refused:
                self._tried = None
                if refused.code == "phone_elsewhere":
                    self._elsewhere = True
                else:
                    self._message = NO_PLACE if refused.code == "phone_no_place" else NOT_TURNED_ON
            except CloudOffline:
                self._message = OFFLINE
            except SessionLost:
                raise OnlineRefused(SIGN_IN_AGAIN) from None
            else:
                self._tried = None
                self._keep.save(PhoneKeep(user, copy_id, key, 0, {}, {}))
                await self._look()
                self._changed_at = self._now()
            self._publish()
            return self.view()

    async def _leave(self) -> None:
        """Takes the copy off the server, then forgets the key. The server's failures are the caller's to say."""
        keep = self._kept()
        if keep is None:
            return
        self._end_waiting()
        await self._rpc("phone_off", {"p_copy": keep.copy_id})
        self._turn_off_here()

    async def turn_off(self) -> dict[str, Any]:
        """Done when the server says so: until then the copy is there, and the switch stays on."""
        async with self._lock:
            self._message = None
            try:
                await self._leave()
            except CloudOffline:
                self._message = NOT_TURNED_OFF_OFFLINE
            except CloudRefused:
                self._message = NOT_TURNED_OFF
            except SessionLost:
                raise OnlineRefused(SIGN_IN_AGAIN) from None
            self._publish()
            return self.view()

    async def before_sign_out(self) -> None:
        """Signing out turns Phone off first. OnlineRefused while the server cannot be told, and the player stays signed
        in. A session the server has already ended can tell it nothing: the key stays for a sign-in to the same account."""
        async with self._lock:
            if self._lost():
                return
            try:
                await self._leave()
            except CloudOffline:
                self._message = NOT_TURNED_OFF_OFFLINE
                self._publish()
                raise OnlineRefused(NOT_TURNED_OFF_OFFLINE, 503) from None
            except CloudRefused:
                raise OnlineRefused(NOT_TURNED_OFF) from None
            except SessionLost:
                return

    def account_deleted(self) -> None:
        """The online account is gone, and the copy and the phones with it."""
        self._turn_off_here()

    # ------------------------------------------------------------------ pairing
    def _end_waiting(self) -> None:
        """No code waits any more: the look for its phone ends by itself, and so does the ending of an earlier code."""
        self._round += 1
        self._until = None
        task, self._ending = self._ending, None
        if task is not None and not task.done():
            try:
                current = asyncio.current_task()
            except RuntimeError:  # no loop runs
                current = None
            if task is not current:
                task.cancel()

    async def connect(self) -> dict[str, Any]:
        """A one-time code for one phone: {"code", "until", "phones"}. The code holds the key, and goes nowhere but this
        answer. `until` is on this PC's clock, as every time the window reads, and `phones` the ids of those there now."""
        stops = self._stops
        async with self._lock:
            keep = self._kept()
            if keep is None:
                raise OnlineRefused(NOT_ON)
            if self._lost():
                raise OnlineRefused(SIGN_IN_AGAIN)
            self._end_waiting()
            self._message = None
            await self._look()
            if self._kept() is None:
                raise OnlineRefused(self._message or NOT_ON)
            if self._seen is None:
                raise OnlineRefused(OFFLINE, 503)
            known = set(self._seen)
            if stops != self._stops:
                raise OnlineRefused(CLOSED)
            code, ends = secrets.token_bytes(32), self._clock.now() + CODE_LASTS
            try:
                await self._rpc("phone_begin", {"p_copy": keep.copy_id, "p_code_hash": hashlib.sha256(code).hexdigest()})
            except CloudRefused as refused:
                if refused.code == "phone_moved":
                    self._moved(refused)
                    raise OnlineRefused(self._message or MOVED) from None
                raise OnlineRefused(MANY if refused.code == "phone_many" else NO_CODE) from None
            except CloudOffline:
                raise OnlineRefused(OFFLINE, 503) from None
            except SessionLost:
                raise OnlineRefused(SIGN_IN_AGAIN) from None
            if stops != self._stops:  # closed while the server made it: nobody gets it, and the server ends it
                self._ending = asyncio.create_task(self._end_code(keep.copy_id, ends))
                raise OnlineRefused(CLOSED)
            text = pair_code(keep.key, code)
            for secret in (code.hex(), text, text.removeprefix(PAIR_PREFIX)):
                register_secret(secret)
            self._until = ends
            self._pairing = asyncio.create_task(self._wait_for_phone(known, self._round))
            self._publish()
            return {"code": text, "until": iso(ends), "phones": sorted(known)}

    async def _wait_for_phone(self, known: set[str], round_: int) -> None:
        """While the code waits, at most ten minutes: once a phone has claimed it, everything is sent at once."""
        ends = self._until
        try:
            while round_ == self._round and ends is not None and self._clock.now() < ends:
                await self._sleep(POLL_SECONDS)
                async with self._lock:
                    if round_ != self._round:
                        return
                    await self._look()
                    if self._kept() is None or self._lost():
                        return
                    if self._seen is not None and self._seen - known:
                        self._until = None
                        self._message = None
                        self._everything = True
                        await self._push()
                        return
        except Exception:
            log.exception("The wait for a phone failed.")
        finally:
            if round_ == self._round:
                self._until = None
            self._publish()

    async def stop(self) -> dict[str, Any]:
        """The player closed the code. It is closed here at once, whatever else is under way, and the server is told beside
        it, so that nobody can claim the code any more."""
        self._stops += 1
        keep, ends = self._kept(), self._until
        if keep is not None and ends is not None:
            self._end_waiting()
            self._ending = asyncio.create_task(self._end_code(keep.copy_id, ends))
        self._publish()
        return self.view()

    async def _end_code(self, copy_id: str, ends: datetime) -> None:
        """Asks the server to end the code, again and again until it says yes or the code has ended by itself. A phone that
        claimed it just before is found, and sent to."""
        try:
            while True:
                ended = False
                async with self._lock:
                    keep = self._kept()
                    if keep is None or keep.copy_id != copy_id or self._lost():
                        return
                    try:
                        await self._rpc("phone_begin", {"p_copy": copy_id, "p_code_hash": None})
                        ended = True
                    except CloudRefused as refused:
                        if refused.code == "phone_moved":
                            self._moved(refused)
                            return
                    except CloudOffline:
                        pass
                    except SessionLost:
                        return
                    await self._look()
                    if self._everything:
                        await self._push()
                if ended or self._clock.now() >= ends:
                    return
                await self._sleep(END_RETRY_SECONDS)
        except Exception:
            log.exception("The end of a code failed.")

    async def forget(self, phone_id: str) -> dict[str, Any]:
        async with self._lock:
            keep = self._kept()
            if keep is None:
                raise OnlineRefused(NOT_ON)
            self._message = None
            try:
                await self._rpc("phone_forget", {"p_copy": keep.copy_id, "p_phone": phone_id})
            except CloudRefused as refused:
                if refused.code == "phone_moved":
                    self._moved(refused)
                else:
                    self._message = NOT_FORGOTTEN
            except CloudOffline:
                self._message = OFFLINE
            except SessionLost:
                raise OnlineRefused(SIGN_IN_AGAIN) from None
            else:
                await self._look()
            self._publish()
            return self.view()

    # ------------------------------------------------------------------ what the server holds
    async def look_if_stale(self) -> None:
        """For Settings: the phones and the last copy, read again when what is known is a minute old."""
        if self._kept() is None or self._lost():
            return
        if self._looked_at is None or self._now() - self._looked_at >= STALE_SECONDS:
            async with self._lock:
                await self._look()

    async def _look(self) -> None:
        keep = self._kept()
        if keep is None or self._lost():
            return
        try:
            answer = await self._rpc("phone_overview", {"p_copy": keep.copy_id})
        except (CloudOffline, CloudRefused, SessionLost):
            log.info("What the server holds of the phone's copy could not be read.")
            return
        if not isinstance(answer, Mapping):
            log.warning("The online server's answer about the phone's copy could not be read.")
            return
        if answer.get("copy") in ("other", "none"):
            self._turn_off_here(MOVED if answer.get("copy") == "other" else EXPIRED)
            return
        self._looked_at = self._now()
        before = (self._phones, self._sent_at, self._bytes)
        self._phones = [
            {name: phone.get(name) for name in ("id", "name", "since", "last_seen")}
            for phone in answer.get("phones") or () if isinstance(phone, Mapping)
        ]
        self._sent_at, self._bytes = answer.get("sent_at"), answer.get("bytes")
        ids = {str(phone["id"]) for phone in self._phones}
        if self._seen is not None and ids - self._seen:
            self._everything = True
            self._changed_at = self._changed_at or self._now()
        self._seen = ids
        if (self._phones, self._sent_at, self._bytes) != before:
            self._publish()

    # ------------------------------------------------------------------ sending
    def _drain(self) -> None:
        changed = False
        while not self._events.empty():
            changed = self._events.get_nowait()["type"] not in UNRELATED or changed
        if changed:
            self._changed_at = self._now()

    async def tick(self) -> None:
        """Whatever is due. Nothing at all while Phone is off or paused, and nothing sent while no phone is connected."""
        self._drain()
        if self._kept() is None or self._lost():
            self._changed_at = self._looked_at = None
            return
        now = self._now()
        if self._looked_at is None:  # the start of Guild Board: what changed while it was closed goes too
            if now < self._quiet_until:
                return
            async with self._lock:
                await self._look()
            if self._looked_at is None:
                self._quiet_until = now + RETRY_SECONDS
                return
            self._changed_at = self._changed_at or now
        if (
            self._changed_at is None or now - self._changed_at < QUIET_SECONDS or now < self._quiet_until
            or (self._pushed_at is not None and now - self._pushed_at < PUSH_EVERY)
        ):
            return
        await self.push_now()

    async def push_now(self) -> None:
        async with self._lock:
            await self._push()

    def _later(self) -> None:
        """A push that did not go through: what waits stays, and goes after a while."""
        now = self._now()
        self._quiet_until = now + RETRY_SECONDS
        self._changed_at = now

    def _still(self, keep: PhoneKeep) -> bool:
        """Whether Phone is still on with this copy, after a wait in which the account may have been deleted."""
        now = self._kept()
        return now is not None and now.copy_id == keep.copy_id

    async def _push(self) -> None:
        """Sends what changed. What waits is not forgotten, whatever fails."""
        try:
            await self._send()
        except Exception:
            self._later()
            raise

    async def _send(self) -> None:
        keep = self._kept()
        if keep is None or self._lost():
            return
        self._changed_at = None
        if not self._phones:
            return
        self._pushed_at = self._now()
        made = await self._build()
        if not self._still(keep):
            return
        packed: dict[str, tuple[str, str, bytes]] = {}
        for route, part in made.parts.items():
            data = crypt.pack(part)
            if len(data) + crypt.NONCE_BYTES + crypt.TAG_BYTES > MOST_ROW_BYTES:
                log.warning("The phone's part %s is too large to be sent", route)
                continue
            if len(packed) == MOST_ROWS:
                log.warning("The phone's part %s is past the most a push takes", route)
                continue
            packed[route] = (frames.compared(part), hashlib.sha256(data).hexdigest(), data)
        changed = [
            route for route, (mark, _, _) in packed.items() if self._everything or keep.sent.get(route) != mark
        ]
        gone = [route for route in keep.sent if route not in packed][:MOST_ROWS]
        if not changed and not gone:
            return
        shas = {route: (sha if route in changed else keep.shas[route]) for route, (_, sha, _) in packed.items()}
        # Until the answer comes, what the server holds of these is not known: they are marked to be sent again.
        unknown = replace(keep, sent={**keep.sent, **dict.fromkeys([*changed, *gone], "")})
        self._keep.save(unknown)
        rows = []
        for route in changed:
            name = crypt.row_name(keep.key, route)
            rows.append({"name": name, "body": _b64(crypt.seal(keep.key, name, packed[route][2]))})
        number = keep.number + 1
        try:
            for attempt in (1, 2):
                manifest = manifest_of(
                    keep.key, number, iso(self._clock.now()), made.read_at, self._pc(), made.theme, shas,
                )
                sealed = crypt.seal(keep.key, f"manifest:{number}", crypt.pack(manifest))
                try:
                    await self._rpc("phone_push", {
                        "p_copy": keep.copy_id, "p_number": number, "p_manifest": _b64(sealed), "p_rows": rows,
                        "p_gone": [crypt.row_name(keep.key, route) for route in gone],
                    })
                    break
                except CloudRefused as refused:
                    if refused.code != "phone_old" or attempt == 2:
                        raise
                    # The server has a higher number than this PC kept: an earlier push's answer was lost.
                    overview = await self._rpc("phone_overview", {"p_copy": keep.copy_id})
                    number = max(number, int(overview["number"] or 0)) + 1
        except CloudRefused as refused:
            if refused.code == "phone_moved":
                self._moved(refused)
                return
            self._later()
            if refused.code != "phone_busy":  # another push runs, or the hour's limit: said to nobody
                log.warning("The online server refused the phone's copy.")
                self._message = FULL if refused.code == "phone_full" else NOT_SENT
                self._publish()
            return
        except CloudOffline:
            self._later()
            self._message = OFFLINE
            self._publish()
            return
        except SessionLost:
            self._publish()
            return
        except (KeyError, TypeError, ValueError):
            log.warning("The online server's answer about the phone's copy could not be read.")
            self._later()
            return
        if not self._still(keep):  # the account went meanwhile, and the key with it: it is not kept again
            return
        sent = {route: mark for route, (mark, _, _) in packed.items() if route in changed or route in keep.sent}
        self._keep.save(replace(keep, number=number, sent=sent, shas={route: shas[route] for route in sent}))
        self._everything, self._message = False, None
        await self._look()
        self._publish()

    # ------------------------------------------------------------------ the core's task
    async def run(self) -> None:
        """The core's task: it looks every few seconds at what waits, and asks nothing while Phone is off."""
        while True:
            try:
                await self.tick()
            except Exception:  # a turn that fails must not end the loop, which nothing would start again
                log.exception("A look at the phone's copy failed; the next one goes on.")
            await self._sleep(TICK_SECONDS)

    async def close(self) -> None:
        """Guild Board is closing."""
        tasks = [task for task in (self._pairing, self._ending) if task is not None]
        self._end_waiting()
        for task in tasks:
            task.cancel()
        await asyncio.gather(*tasks, return_exceptions=True)
        self._bus.unsubscribe(self._events)
