"""The demo core as the site's recording needs it (tools/record-site-demo.py starts it).

The demo bundles no picture of the game's, so its models hold no picture address and its pages show the drawn signs. The site's demo
shows the official pictures instead, read by the visitor's browser from HoYoverse's own addresses, which `pictures.json` lists key
by key. For the recording to name them, this core counts every picture of that list as one it has (as `/api/art/<key>`), where the
demo's own core counts only those that name a file. In the same way it gives the demo's expeditions and the calendar's banners, which have
no face of their own, the wiki's address of each (`inventory.json`). It serves none of them, downloads nothing, and changes nothing in the app's own
demo (`guildboard --demo` is as it was). It prints the launch link as `guildboard --no-shell` does, and starts only on a new, empty
data folder.

    uv run python tools/site_demo_core.py --data-dir DIR --demo-now 2026-12-22T19:30:00+00:00 [--endgame] [--verdict]
"""
from __future__ import annotations

import argparse
import asyncio
import json
from dataclasses import replace
from datetime import datetime
from pathlib import Path
from typing import Any

from guildboard import characters
from guildboard.__main__ import default_web_dir, serve
from guildboard.config import AppPaths
from guildboard.core import Core
from guildboard.records import CalendarRecord, NotesRecord
from guildboard.sources import demo

INVENTORY = Path(characters.__file__).resolve().parents[1] / "reference" / "characters" / "inventory.json"
# Who is out on the demo's five expeditions.
AWAY = ("Fischl", "Sucrose", "Arlecchino", "Durin", "Chevreuse")


def give_faces() -> None:
    """The demo's records as `demo.build` makes them, with the official address of each face they name."""
    listed = json.loads(INVENTORY.read_text(encoding="utf-8"))
    address = {one["name"]: one["icon"] for kind in ("characters", "weapons") for one in listed[kind]}
    build = demo.build

    def built(*arguments: Any, **named: Any) -> Any:
        record = build(*arguments, **named)
        if isinstance(record, NotesRecord):
            return replace(record, expeditions=tuple(replace(one, icon_url=address[who]) for one, who in zip(record.expeditions, AWAY)))
        if isinstance(record, CalendarRecord) and record.board is not None:
            banners = tuple(
                replace(banner, faces=tuple(replace(face, icon_url=address.get(face.name, "")) for face in banner.faces))
                for banner in record.board.banners
            )
            return replace(record, board=replace(record.board, banners=banners))
        return record

    demo.build = built


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--data-dir", type=Path, required=True)
    parser.add_argument("--demo-now", required=True)
    parser.add_argument("--endgame", action="store_true")
    parser.add_argument("--verdict", action="store_true")
    args = parser.parse_args()
    if args.data_dir.exists() and any(args.data_dir.iterdir()):  # never the player's folder, nor anything else that holds files
        parser.error("--data-dir must be a new, empty folder.")
    if args.endgame:
        characters.ENDGAME = True
    if args.verdict:
        characters.VERDICT = True
    give_faces()
    paths = AppPaths(args.data_dir)
    paths.ensure()
    # An empty process list: the demo's pictures never show a game being played on this PC.
    core = Core(paths, demo=True, demo_now=datetime.fromisoformat(args.demo_now), process_lister=lambda: set())
    listed = json.loads((core.art.demo_dir / "pictures.json").read_text(encoding="utf-8"))
    core.art._pictures = lambda: listed  # every listed picture has an address; none is served
    asyncio.run(serve(core, port=0, web_dir=default_web_dir()))


if __name__ == "__main__":
    main()
