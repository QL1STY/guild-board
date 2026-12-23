"""The sealing of the phone's copy (contract C1), held to the vectors the phone's own code reads."""
from __future__ import annotations

import base64
import hashlib
import json
from pathlib import Path

import pytest

from guildboard import phone
from guildboard.phone import crypt

VECTORS = json.loads(
    (Path(__file__).resolve().parents[1] / "web" / "src" / "fixtures" / "phone-vectors.json").read_text(encoding="utf-8")
)
KEY = bytes.fromhex(VECTORS["key"])


def test_phone_is_hidden_and_its_format_is_the_first():
    assert phone.FORMAT == 1 and phone.SHOWN is False


@pytest.mark.parametrize("case", VECTORS["nist"], ids=lambda case: case["name"])
def test_gcm_gives_the_published_answers(case):
    key, nonce, aad, plain, sealed = (bytes.fromhex(case[name]) for name in ("key", "nonce", "aad", "plain", "sealed"))
    assert crypt._gcm(key, nonce, aad, plain, seal=True) == sealed
    assert crypt._gcm(key, nonce, aad, sealed, seal=False) == plain


def test_the_two_keys_and_the_rows_names_are_the_vectors():
    assert crypt._derived(KEY, crypt.CONTENT).hex() == VECTORS["content"]
    assert crypt._derived(KEY, crypt.NAMES).hex() == VECTORS["names"]
    for case in VECTORS["routes"]:
        assert crypt.row_name(KEY, case["route"]) == case["name"]


@pytest.mark.parametrize("case", VECTORS["sealed"], ids=lambda case: case["about"][:10])
def test_the_sealed_vectors_both_ways(case):
    packed, sealed = base64.b64decode(case["packed"]), base64.b64decode(case["sealed"])
    assert crypt.seal(KEY, case["about"], packed, nonce=bytes.fromhex(case["nonce"])) == sealed
    assert crypt.unseal(KEY, case["about"], sealed) == packed
    assert hashlib.sha256(packed).hexdigest() == case["sha256"]
    assert crypt.unpack(packed) == case["value"]
    assert crypt.unpack(crypt.pack(case["value"])) == case["value"]


def test_what_is_not_ours_is_refused():
    sealed = crypt.seal(KEY, "about", crypt.pack({"a": 1}))
    changed = sealed[:-1] + bytes([sealed[-1] ^ 1])
    for key, about, value in (
        (KEY, "about", changed), (KEY, "other", sealed), (bytes(32), "about", sealed), (KEY, "about", sealed[:27]),
    ):
        with pytest.raises(crypt.NotOurs):
            crypt.unseal(key, about, value)


def test_a_new_nonce_each_time_and_the_same_bytes_packed_twice():
    packed = crypt.pack({"name": "Łucja", "resin": 108})
    assert crypt.pack({"name": "Łucja", "resin": 108}) == packed
    first, second = crypt.seal(KEY, "a", packed), crypt.seal(KEY, "a", packed)
    assert first != second and crypt.unseal(KEY, "a", first) == crypt.unseal(KEY, "a", second) == packed


def test_an_empty_value_seals_and_opens():
    assert crypt.unseal(KEY, "", crypt.seal(KEY, "", b"")) == b""
