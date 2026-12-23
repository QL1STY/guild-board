"""phone.bin: the key of the phone's copy, kept under DPAPI and never written in the clear (the phone app's design, section 5)."""
from __future__ import annotations

import logging

from guildboard.config import AppPaths
from guildboard.logging_setup import MASK, forget_secrets, redact
from guildboard.phone.keep import KeepStore, PhoneKeep

USER = "00000000-0000-4000-8000-00000000000a"
KEY = bytes(range(100, 132))  # made up


def kept() -> PhoneKeep:
    return PhoneKeep(USER, "11111111-1111-4111-8111-111111111111", KEY, 7, {"/api/board": "abc"}, {"/api/board": "def"})


def test_the_file_lies_in_the_data_folder(tmp_path):
    assert AppPaths(tmp_path).phone_path == tmp_path / "phone.bin"


def test_a_round_trip_and_delete(tmp_path):
    store = KeepStore(tmp_path / "phone.bin")
    assert store.load() is None
    store.save(kept())
    assert KeepStore(tmp_path / "phone.bin").load() == kept() and store.load() == kept()
    store.delete()
    assert store.load() is None and list(tmp_path.glob("phone.bin*")) == []


def test_neither_the_key_nor_the_account_is_in_the_file_in_the_clear(tmp_path):
    store = KeepStore(tmp_path / "phone.bin")
    store.save(kept())
    raw = (tmp_path / "phone.bin").read_bytes()
    for secret in (KEY, KEY.hex().encode(), USER.encode(), b"/api/board"):
        assert secret not in raw


def test_an_unreadable_file_is_none_and_the_log_names_no_value(tmp_path, caplog):
    path = tmp_path / "phone.bin"
    path.write_bytes(b"not a DPAPI blob " + KEY.hex().encode())
    with caplog.at_level(logging.INFO):
        assert KeepStore(path).load() is None
    assert "phone" in caplog.text.lower() and KEY.hex() not in caplog.text


def test_the_key_is_in_no_repr_and_is_masked_in_the_log(tmp_path):
    assert KEY.hex() not in repr(kept()) and repr(KEY) not in repr(kept())
    store = KeepStore(tmp_path / "phone.bin")
    forget_secrets()
    store.save(kept())
    assert redact(f"key {KEY.hex()}") == f"key {MASK}"
    forget_secrets()
    KeepStore(tmp_path / "phone.bin").load()
    assert redact(f"key {KEY.hex()}") == f"key {MASK}"
