"""Makes the site's pictures out of the screenshots of `npm run screens:site`.

    uv run python tools/site-pictures.py [--raw screenshots/site/raw] [--out screenshots/site]

Each PNG becomes a WebP as large as it was taken, for a sharp screen, one two thirds as wide (`-mid`) and one half as wide (`-half`), and the
browser takes the one it needs. The overlay's picture, over the game, is one look alone. `card.jpg`, 1,200 by 630, is what a link to the site
shows where it is shared. They are published from `--out` to the branch `site-assets` (shots/), never committed to this one.
"""
from __future__ import annotations

import argparse
import sys
from pathlib import Path

from PIL import Image

ROOT = Path(__file__).resolve().parent.parent
PAGES = ("board", "board-empty", "results", "simulator", "pulls", "ledger", "achievements", "year")
LOOKS = ("slate", "parchment")
QUALITY = 80
SIZES = {"-mid": 2 / 3, "-half": 1 / 2}


def names() -> list[str]:
    """Every file the site shows, by its name."""
    pictures = [f"{page}-{look}" for page in PAGES for look in LOOKS] + ["overlay"]
    return sorted([f"{name}{size}.webp" for name in pictures for size in ("", *SIZES)] + [f"team-{look}.webp" for look in LOOKS] + ["card.jpg"])


def make(raw: Path, out: Path) -> list[str]:
    """Writes what it can and answers what is missing."""
    missing = []
    out.mkdir(parents=True, exist_ok=True)
    for name in [f"{page}-{look}" for page in PAGES for look in LOOKS] + ["overlay"]:
        source = raw / f"{name}.png"
        if not source.is_file():
            missing.append(f"{name}.png")
            continue
        picture = Image.open(source).convert("RGB")
        picture.save(out / f"{name}.webp", "WEBP", quality=QUALITY, method=6)
        for size, part in SIZES.items():
            smaller = picture.resize((round(picture.width * part), round(picture.height * part)), Image.LANCZOS)
            smaller.save(out / f"{name}{size}.webp", "WEBP", quality=QUALITY, method=6)
    for look in LOOKS:  # see-through, over the page's own card
        if (raw / f"team-{look}.png").is_file():
            Image.open(raw / f"team-{look}.png").convert("RGBA").save(out / f"team-{look}.webp", "WEBP", quality=88, method=6)
        else:
            missing.append(f"team-{look}.png")
    if (raw / "card.png").is_file():
        card = Image.open(raw / "card.png").convert("RGB")
        card.resize((1200, 630), Image.LANCZOS).save(out / "card.jpg", quality=86, optimize=True)
    else:
        missing.append("card.png")
    return missing


def main() -> int:
    parser = argparse.ArgumentParser(description="Make the site's pictures.")
    parser.add_argument("--raw", type=Path, default=ROOT / "screenshots" / "site" / "raw")
    parser.add_argument("--out", type=Path, default=ROOT / "screenshots" / "site")
    args = parser.parse_args()
    missing = make(args.raw, args.out)
    if missing:
        print("Not taken yet: " + ", ".join(missing) + ".", file=sys.stderr)
    print(f"The pictures are in {args.out}.")
    return 1 if missing else 0


if __name__ == "__main__":
    raise SystemExit(main())
