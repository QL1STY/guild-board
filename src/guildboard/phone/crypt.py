"""Sealing the phone's copy (contract C1): the copy's JSON, gzipped, under AES-256-GCM by Windows' own CNG. A sealed value is
nonce (12 bytes), ciphertext and tag (16 bytes); the associated data says which row it is, so that none can be put in
another's place. The phone does the same with Web Crypto, and both are held to web/src/fixtures/phone-vectors.json."""
from __future__ import annotations

import ctypes
import functools
import gzip
import hashlib
import hmac
import json
import secrets
from ctypes import wintypes
from typing import Any

CONTENT = b"guildboard phone content 1"  # the key the values are sealed with is K's HMAC of this
NAMES = b"guildboard phone names 1"  # and the key of the rows' names is K's HMAC of this
NONCE_BYTES = 12
TAG_BYTES = 16
_MODE_INFO_VERSION = 1
_AUTH_TAG_MISMATCH = 0xC000A002


class NotOurs(Exception):
    """A sealed value that this key, for this row, did not seal."""


class _ModeInfo(ctypes.Structure):
    """BCRYPT_AUTHENTICATED_CIPHER_MODE_INFO."""

    _fields_ = [
        ("cbSize", wintypes.ULONG), ("dwInfoVersion", wintypes.ULONG),
        ("pbNonce", ctypes.c_void_p), ("cbNonce", wintypes.ULONG),
        ("pbAuthData", ctypes.c_void_p), ("cbAuthData", wintypes.ULONG),
        ("pbTag", ctypes.c_void_p), ("cbTag", wintypes.ULONG),
        ("pbMacContext", ctypes.c_void_p), ("cbMacContext", wintypes.ULONG),
        ("cbAAD", wintypes.ULONG), ("cbData", ctypes.c_ulonglong), ("dwFlags", wintypes.ULONG),
    ]


@functools.cache
def _bcrypt() -> Any:
    """CNG's library, loaded once, when something is first sealed."""
    bcrypt = ctypes.WinDLL("bcrypt")
    handle, out = ctypes.c_void_p, ctypes.POINTER(ctypes.c_void_p)
    cipher = (
        handle, ctypes.c_char_p, wintypes.ULONG, ctypes.POINTER(_ModeInfo), ctypes.c_void_p, wintypes.ULONG,
        ctypes.c_void_p, wintypes.ULONG, ctypes.POINTER(wintypes.ULONG), wintypes.ULONG,
    )
    for name, arguments in (
        ("BCryptOpenAlgorithmProvider", (out, wintypes.LPCWSTR, wintypes.LPCWSTR, wintypes.ULONG)),
        ("BCryptSetProperty", (handle, wintypes.LPCWSTR, ctypes.c_void_p, wintypes.ULONG, wintypes.ULONG)),
        ("BCryptGenerateSymmetricKey", (
            handle, out, ctypes.c_void_p, wintypes.ULONG, ctypes.c_char_p, wintypes.ULONG, wintypes.ULONG,
        )),
        ("BCryptEncrypt", cipher),
        ("BCryptDecrypt", cipher),
        ("BCryptDestroyKey", (handle,)),
        ("BCryptCloseAlgorithmProvider", (handle, wintypes.ULONG)),
    ):
        function = getattr(bcrypt, name)
        function.argtypes, function.restype = arguments, wintypes.LONG  # an NTSTATUS: 0 is success
    return bcrypt


def _done(status: int) -> None:
    if status != 0:
        raise OSError(f"Windows' cipher failed: 0x{status & 0xFFFFFFFF:08X}")


def _gcm(key: bytes, nonce: bytes, aad: bytes, data: bytes, *, seal: bool) -> bytes:
    """AES-GCM: sealing gives the ciphertext and then the tag; opening takes the same and gives the plain bytes, or NotOurs."""
    bcrypt = _bcrypt()
    if not seal:
        if len(data) < TAG_BYTES:
            raise NotOurs
        data, expected = data[:-TAG_BYTES], data[-TAG_BYTES:]
    tag = ctypes.create_string_buffer(TAG_BYTES) if seal else ctypes.create_string_buffer(expected, TAG_BYTES)
    nonce_buffer = ctypes.create_string_buffer(nonce, len(nonce))
    aad_buffer = ctypes.create_string_buffer(aad, len(aad)) if aad else None
    info = _ModeInfo(
        cbSize=ctypes.sizeof(_ModeInfo), dwInfoVersion=_MODE_INFO_VERSION,
        pbNonce=ctypes.cast(nonce_buffer, ctypes.c_void_p), cbNonce=len(nonce),
        pbAuthData=ctypes.cast(aad_buffer, ctypes.c_void_p) if aad_buffer is not None else None, cbAuthData=len(aad),
        pbTag=ctypes.cast(tag, ctypes.c_void_p), cbTag=TAG_BYTES,
    )
    algorithm, handle = ctypes.c_void_p(), ctypes.c_void_p()
    _done(bcrypt.BCryptOpenAlgorithmProvider(ctypes.byref(algorithm), "AES", None, 0))
    try:
        chaining = ctypes.create_unicode_buffer("ChainingModeGCM")
        _done(bcrypt.BCryptSetProperty(algorithm, "ChainingMode", chaining, ctypes.sizeof(chaining), 0))
        _done(bcrypt.BCryptGenerateSymmetricKey(algorithm, ctypes.byref(handle), None, 0, key, len(key), 0))
        try:
            out = ctypes.create_string_buffer(max(1, len(data)))
            written = wintypes.ULONG()
            function = bcrypt.BCryptEncrypt if seal else bcrypt.BCryptDecrypt
            status = function(
                handle, data, len(data), ctypes.byref(info), None, 0, out, len(data), ctypes.byref(written), 0,
            )
            if not seal and status & 0xFFFFFFFF == _AUTH_TAG_MISMATCH:
                raise NotOurs
            _done(status)
            result = out.raw[: written.value]
            return result + tag.raw if seal else result
        finally:
            bcrypt.BCryptDestroyKey(handle)
    finally:
        bcrypt.BCryptCloseAlgorithmProvider(algorithm, 0)


def _derived(key: bytes, label: bytes) -> bytes:
    return hmac.new(key, label, hashlib.sha256).digest()


def row_name(key: bytes, route: str) -> str:
    """A route's name on the server, which says nothing of the route to one without the key."""
    return hmac.new(_derived(key, NAMES), route.encode("utf-8"), hashlib.sha256).hexdigest()


def pack(value: Any) -> bytes:
    """A value as compact JSON, gzipped with no time in it, so that the same value gives the same bytes."""
    text = json.dumps(value, ensure_ascii=False, separators=(",", ":"), allow_nan=False)
    return gzip.compress(text.encode("utf-8"), mtime=0)


def unpack(packed: bytes) -> Any:
    return json.loads(gzip.decompress(packed))


def seal(key: bytes, about: str, packed: bytes, *, nonce: bytes | None = None) -> bytes:
    """`packed` sealed under K for the row (or the manifest) `about`. A nonce is given by tests alone."""
    nonce = secrets.token_bytes(NONCE_BYTES) if nonce is None else nonce
    return nonce + _gcm(_derived(key, CONTENT), nonce, about.encode("utf-8"), packed, seal=True)


def unseal(key: bytes, about: str, sealed: bytes) -> bytes:
    if len(sealed) < NONCE_BYTES + TAG_BYTES:
        raise NotOurs
    nonce, data = sealed[:NONCE_BYTES], sealed[NONCE_BYTES:]
    return _gcm(_derived(key, CONTENT), nonce, about.encode("utf-8"), data, seal=False)
