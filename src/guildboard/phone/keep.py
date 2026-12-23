"""phone.bin: the key of the phone's copy and what was last sent of it. It follows token.bin's rules: DPAPI, and never in a
log, an API response, the database, a test fixture or a commit (the phone app's design, section 5)."""
from __future__ import annotations

import json
import logging
import os
from dataclasses import dataclass, field
from pathlib import Path

from guildboard.logging_setup import forget_secret, register_secret
from guildboard.tokenstore import protect, unprotect

log = logging.getLogger(__name__)


@dataclass(frozen=True)
class PhoneKeep:
    user_id: str  # the online account the copy belongs to
    copy_id: str  # which copy on the server is this PC's: a new one each time Phone is turned on
    key: bytes = field(repr=False)  # K
    number: int  # the copy's number as it was last sent
    sent: dict[str, str]  # route to the comparison hash last sent; "" for one whose last sending has no known outcome
    shas: dict[str, str]  # route to the SHA-256 of what the server holds of it, as the manifest names it


class KeepStore:
    def __init__(self, path: Path) -> None:
        self._path = path
        self._tmp_path = path.with_name(path.name + ".tmp")
        self._cached: PhoneKeep | None = None
        self._loaded = False

    def save(self, keep: PhoneKeep) -> None:
        register_secret(keep.key.hex())
        if self._cached is not None:  # the one it replaces lets the key go, which the new one still holds where it is the same
            forget_secret(self._cached.key.hex())
        payload = json.dumps({
            "user_id": keep.user_id, "copy_id": keep.copy_id, "key": keep.key.hex(), "number": keep.number,
            "sent": keep.sent, "shas": keep.shas,
        }).encode("utf-8")
        self._path.parent.mkdir(parents=True, exist_ok=True)
        try:
            self._tmp_path.write_bytes(protect(payload))
            os.replace(self._tmp_path, self._path)
        except BaseException:
            self._tmp_path.unlink(missing_ok=True)  # never leave a second copy of the key behind
            self._cached, self._loaded = None, False  # the file holds what it held
            raise
        self._cached, self._loaded = keep, True

    def load(self) -> PhoneKeep | None:
        if not self._loaded:
            self._cached, self._loaded = self._read(), True
        return self._cached

    def _read(self) -> PhoneKeep | None:
        try:
            cipher = self._path.read_bytes()
        except FileNotFoundError:
            return None
        except OSError:
            log.warning("the phone copy's file could not be opened")
            return None
        try:
            data = json.loads(unprotect(cipher).decode("utf-8"))
            keep = PhoneKeep(
                str(data["user_id"]), str(data["copy_id"]), bytes.fromhex(data["key"]), int(data["number"]),
                {str(route): str(mark) for route, mark in dict(data["sent"]).items()},
                {str(route): str(sha) for route, sha in dict(data["shas"]).items()},
            )
        except (OSError, ValueError, KeyError, TypeError):
            log.warning("the stored phone copy could not be read; Phone has to be turned on again")
            return None
        register_secret(keep.key.hex())
        return keep

    def delete(self) -> None:
        self._path.unlink(missing_ok=True)
        self._tmp_path.unlink(missing_ok=True)  # a save that was interrupted may have left a copy
        if self._cached is not None:
            forget_secret(self._cached.key.hex())
        self._cached, self._loaded = None, True
