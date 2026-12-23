"""A developer's command: the demo core's parts of the phone's copy, unsealed, as two files, for the phone build's browser
tests to seal with their own stand-in of the server.

    uv run python -m guildboard.phone.record --out <folder> [--demo-now 2026-10-13T08:00:00+00:00]

`parts.json` is {route: part} (contract C2) and `manifest.json` the manifest (C3), its rows named with the key of the
test vectors, 00 01 02 ... 1f. The demo has just synced, as a running one has. It reads nothing of the player's: the demo
runs in a folder of its own, which goes with it."""
from __future__ import annotations

import argparse
import asyncio
import hashlib
import json
import sys
import tempfile
from datetime import datetime
from pathlib import Path
from typing import Sequence

from guildboard.config import AppPaths
from guildboard.core import Core
from guildboard.phone import crypt, parts
from guildboard.phone.service import manifest_of
from guildboard.records import GROUPS
from guildboard.store import iso

KEY = bytes(range(32))  # the vectors' key, which is used nowhere else


async def _at_once(seconds: float) -> None:
    """The demo's sync waits for nothing between its groups."""


def record(out: Path, demo_now: datetime | None = None) -> None:
    with tempfile.TemporaryDirectory(ignore_cleanup_errors=True) as folder:
        core = Core(AppPaths(Path(folder) / "data"), demo=True, demo_now=demo_now, sleep=_at_once, process_lister=lambda: set())
        try:
            asyncio.run(core.runner.run("start", GROUPS))
            built = parts.build(core)
            last_ok = core.store.last_ok_at()
            manifest = manifest_of(
                KEY, 1, iso(core.clock.now()), iso(last_ok) if last_ok is not None else None, "Demo PC",
                core.settings.theme, {route: hashlib.sha256(crypt.pack(part)).hexdigest() for route, part in built.items()},
            )
        finally:
            core.store.close()
    out.mkdir(parents=True, exist_ok=True)
    for name, value in (("parts.json", built), ("manifest.json", manifest)):
        (out / name).write_text(json.dumps(value, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")


def main(argv: Sequence[str] | None = None) -> int:
    parser = argparse.ArgumentParser(prog="guildboard.phone.record", description="Record the demo's copy for the phone")
    parser.add_argument("--out", type=Path, required=True, help="the folder the two files are written to")
    parser.add_argument("--demo-now", type=datetime.fromisoformat, default=None, help="the instant the demo starts at")
    args = parser.parse_args(argv)
    if args.demo_now is not None and args.demo_now.tzinfo is None:
        parser.error("--demo-now needs a time zone")
    record(args.out, args.demo_now)
    return 0


if __name__ == "__main__":
    sys.exit(main())
