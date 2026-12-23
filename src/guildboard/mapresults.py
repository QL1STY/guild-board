"""A result of a DPS test in the player's map, before it is kept (the plan of the Results page, R1 and R2).

The report comes from the shell or from the page, which read it from a picture of the map's Report page: it is not trusted,
and nothing of it is kept that does not fit. A character's build is what HoYoLAB had for it at that moment, from what the
store already holds: nothing is asked for."""
from __future__ import annotations

import hashlib
import json
import math
import re
from datetime import date
from typing import Any, Mapping, Sequence

from guildboard.metrics import slug

WINDOWS = (60, 30, 20, 0)  # seconds; 0 is a rotation
TARGETS = (1, 3)
MATCH_WITHIN = 0.15  # how far the page's CRIT Rate, CRIT DMG and Energy Recharge may be from HoYoLAB's
MAX_NUMBER = 10**12  # no count of damage, HP or hits is larger
MAX_SECONDS = 86_400
MAX_PERCENT = 100_000
MAX_MINUTE = 10**9  # UTC minutes since 1970: far past any date a page can show
_CHECK = re.compile(r"[0-9]{16}")  # the digits of the page's check, without its spaces
NUMBERS = ("damage", "dps", "biggest_hit", "crits", "hits", "atk", "max_hp")
PERCENTS = ("crit_rate", "crit_dmg", "energy_recharge")
# HoYoLAB's property ids of the three that are compared (`character/detail`).
PROPS = {"crit_rate": 20, "crit_dmg": 22, "energy_recharge": 23}
_DAY = re.compile(r"\d{4}-\d{2}-\d{2}")

# What the map calls each character on its pages, by the last digits of the id: `NAMES` of web/src/results/report.ts, which
# a test holds these to.
_NAMES = {
    2: "Ayaka", 3: "Jean", 5: "Traveler", 6: "Lisa", 14: "Barbara", 15: "Kaeya", 16: "Diluc", 20: "Razor", 21: "Amber", 22: "Venti",
    23: "Xiangling", 24: "Beidou", 25: "Xingqiu", 26: "Xiao", 27: "Ningguang", 29: "Klee", 30: "Zhongli", 31: "Fischl",
    32: "Bennett", 33: "Tartaglia", 34: "Noelle", 35: "Qiqi", 36: "Chongyun", 37: "Ganyu", 38: "Albedo", 39: "Diona", 41: "Mona",
    42: "Keqing", 43: "Sucrose", 44: "Xinyan", 45: "Rosaria", 46: "Hu Tao", 47: "Kazuha", 48: "Yanfei", 49: "Yoimiya",
    50: "Thoma", 51: "Eula", 52: "Raiden", 53: "Sayu", 54: "Kokomi", 55: "Gorou", 56: "Sara", 57: "Itto", 58: "Yae Miko",
    59: "Heizou", 60: "Yelan", 61: "Kirara", 62: "Aloy", 63: "Shenhe", 64: "Yun Jin", 65: "Shinobu", 66: "Ayato", 67: "Collei",
    68: "Dori", 69: "Tighnari", 70: "Nilou", 71: "Cyno", 72: "Candace", 73: "Nahida", 74: "Layla", 75: "Wanderer", 76: "Faruzan",
    77: "Yaoyao", 78: "Alhaitham", 79: "Dehya", 80: "Mika", 81: "Kaveh", 82: "Baizhu", 83: "Lynette", 84: "Lyney", 85: "Freminet",
    86: "Wriothesley", 87: "Neuvillette", 88: "Charlotte", 89: "Furina", 90: "Chevreuse", 91: "Navia", 92: "Gaming",
    93: "Xianyun", 94: "Chiori", 95: "Sigewinne", 96: "Arlecchino", 97: "Sethos", 98: "Clorinde", 99: "Emilie", 100: "Kachina",
    101: "Kinich", 102: "Mualani", 103: "Xilonen", 104: "Chasca", 105: "Ororon", 106: "Mavuika", 107: "Citlali", 108: "Lan Yan",
    109: "Mizuki", 110: "Iansan", 111: "Varesa", 112: "Escoffier", 113: "Ifa", 114: "Skirk", 115: "Dahlia", 116: "Ineffa",
    117: "Manekin", 118: "Manekina", 119: "Lauma", 120: "Flins", 121: "Aino", 122: "Nefer", 123: "Durin", 124: "Jahoda",
    125: "Columbina", 126: "Zibai", 127: "Illuga", 128: "Varka", 129: "Lohen", 130: "Linnea", 131: "Nicole", 132: "Prune",
    133: "Sandrone", 136: "Mitya", 137: "Valeriy", 140: "Vodyanitsa", 143: "Vesna", 147: "Danica", 148: "Alyosha",
    149: "Anastasya", 150: "Odette",
}
TRAVELER = 10_000_005
NAMES: dict[int, str] = {10_000_000 + number: name for number, name in _NAMES.items()}
# The map's short names that are not the inventory's.
_FULL = {
    "Ayaka": "Kamisato Ayaka", "Kazuha": "Kaedehara Kazuha", "Raiden": "Raiden Shogun", "Kokomi": "Sangonomiya Kokomi",
    "Sara": "Kujou Sara", "Itto": "Arataki Itto", "Heizou": "Shikanoin Heizou", "Shinobu": "Kuki Shinobu",
    "Ayato": "Kamisato Ayato", "Mizuki": "Yumemizuki Mizuki",
}


def key_of(ident: int) -> str:
    """The key the Characters pages name a character by. "" for an id the map has no name for."""
    name = NAMES.get(ident, "")
    return slug(_FULL.get(name, name)) if name else ""


# ------------------------------------------------------------------ the report


def _whole(value: Any, top: int = MAX_NUMBER) -> bool:
    return isinstance(value, int) and not isinstance(value, bool) and 0 <= value <= top


def _number(value: Any, top: float) -> bool:
    return isinstance(value, (int, float)) and not isinstance(value, bool) and 0 <= value <= top and math.isfinite(value)


def is_day(value: Any) -> bool:
    if not isinstance(value, str) or _DAY.fullmatch(value) is None:
        return False
    try:
        date.fromisoformat(value)
    except ValueError:
        return False
    return True


def is_minute(value: Any) -> bool:
    return _whole(value, MAX_MINUTE)


def is_check(value: Any) -> bool:
    return isinstance(value, str) and _CHECK.fullmatch(value) is not None


def _character(value: Any) -> dict[str, Any] | None:
    if not isinstance(value, Mapping):
        return None
    ident = value.get("id")
    if not _whole(ident) or ident not in NAMES:
        return None
    if not all(_whole(value.get(name)) for name in NUMBERS) or not all(_number(value.get(name), MAX_PERCENT) for name in PERCENTS):
        return None
    if value["crits"] > value["hits"]:
        return None
    return {
        "id": ident, "name": NAMES[ident], **{name: value[name] for name in NUMBERS},
        **{name: float(value[name]) for name in PERCENTS},
    }


def check_report(value: Any) -> dict[str, Any] | None:
    """A report (R1) as it may be kept: its own fields and no others, each of its type and in its range, one to four known
    characters, none twice, under the map's names. None for anything else."""
    if not isinstance(value, Mapping) or "day" not in value:
        return None
    day, window, targets, seconds = value["day"], value.get("window"), value.get("targets"), value.get("seconds")
    if day is not None and not is_day(day):
        return None
    if not _whole(window) or window not in WINDOWS or not _whole(targets) or targets not in TARGETS:
        return None
    if not isinstance(value.get("whole"), bool) or not isinstance(value.get("own"), bool):
        return None
    if not _number(seconds, MAX_SECONDS) or seconds <= 0:
        return None
    if not all(_whole(value.get(name)) for name in ("damage", "dps", "crits", "hits")) or value["crits"] > value["hits"]:
        return None
    minute, check = value.get("minute"), value.get("check")  # a page without a check has neither
    if (minute is not None and not is_minute(minute)) or (check is not None and not is_check(check)):
        return None
    cards = value.get("characters")
    if not isinstance(cards, list) or not 1 <= len(cards) <= 4:
        return None
    characters = [_character(card) for card in cards]
    if any(card is None for card in characters) or len({card["id"] for card in characters}) != len(characters):
        return None
    return {
        "day": day, "window": window, "targets": targets, "whole": value["whole"], "own": value["own"],
        "seconds": float(seconds), **{name: value[name] for name in ("damage", "dps", "crits", "hits")}, "characters": characters,
        "minute": minute, "check": check,
    }


def result_id(report: Mapping[str, Any]) -> str:
    """R2's id: the same page read twice, or on two PCs, is one row. A day that could not be read is written as nothing."""
    cards = ",".join(f"{c['id']}:{c['damage']}" for c in sorted(report["characters"], key=lambda c: c["id"]))
    text = "|".join(str(part) for part in (
        report["day"] or "", report["window"], report["targets"], report["damage"], report["dps"], cards,
    ))
    return hashlib.sha256(text.encode("utf-8")).hexdigest()[:32]


def team_of(report: Mapping[str, Any]) -> str:
    return "-".join(str(ident) for ident in sorted(card["id"] for card in report["characters"]))


def counts(window: int, targets: int, whole: bool, own: bool) -> bool:
    """Whether a result is ranked and can be a record (R1)."""
    return window == 60 and targets == 1 and bool(whole) and bool(own)


# ------------------------------------------------------------------ the build


def record_of(ident: int, records: Sequence[Any]) -> Mapping[str, Any] | None:
    """HoYoLAB's record of a character: the one with its id, unless that record's name is plainly another character's (the
    demo numbers its builds by itself); else the one with its name (the Traveler has more than one id)."""
    known = {key_of(other) for other in NAMES}
    own = key_of(ident)
    by_name = None
    for record in records:
        if not isinstance(record, Mapping) or not isinstance(record.get("name"), str):
            continue
        name = slug(record["name"])
        if record.get("id") == ident and (name == own or name not in known):
            return record
        if name == own and by_name is None:
            by_name = record
    return by_name


def _hoyolab_number(props: Any, prop: int) -> float | None:
    for item in props if isinstance(props, (list, tuple)) else ():
        if isinstance(item, Mapping) and item.get("prop") == prop:
            text = item.get("final")
            try:
                number = float(str(text).strip().removesuffix("%"))
            except ValueError:
                return None
            return number if math.isfinite(number) else None
    return None


def _matched(card: Mapping[str, Any], props: Any) -> bool | None:
    held = {name: _hoyolab_number(props, prop) for name, prop in PROPS.items()}
    if any(number is None for number in held.values()):
        return None
    return all(round(abs(card[name] - number), 6) <= MATCH_WITHIN for name, number in held.items())


def build_for(card: Mapping[str, Any], records: Any) -> dict[str, Any] | None:
    """What HoYoLAB had for the character of a checked report's card, from the builds the store holds; None when it has no
    record of it, or one that cannot be read."""
    if not isinstance(records, (list, tuple)):
        return None
    record = record_of(card["id"], records)
    if record is None:
        return None
    weapon = record.get("weapon")
    pieces = record.get("pieces")
    sets: dict[str, int] = {}
    for piece in pieces if isinstance(pieces, (list, tuple)) else ():
        name = piece.get("set_name") if isinstance(piece, Mapping) else None
        if isinstance(name, str) and name:
            sets[name] = sets.get(name, 0) + 1
    build = {
        "constellation": record.get("constellation"), "level": record.get("level"), "rarity": record.get("rarity"),
        "weapon": {name: weapon.get(name) for name in ("name", "rarity", "refinement")} if isinstance(weapon, Mapping) else None,
        "sets": [{"name": name, "pieces": n} for name, n in sorted(sets.items(), key=lambda item: (-item[1], item[0]))],
        "matched": _matched(card, record.get("props")),
    }
    return build if _is_build(build) else None


def _is_build(build: Any) -> bool:
    if not isinstance(build, Mapping):
        return False
    weapon, sets = build.get("weapon"), build.get("sets")
    return (
        all(_whole(build.get(name), 100) for name in ("constellation", "level", "rarity"))
        and isinstance(weapon, Mapping) and isinstance(weapon.get("name"), str)
        and all(_whole(weapon.get(name), 100) for name in ("rarity", "refinement"))
        and isinstance(sets, list)
        and all(isinstance(s, Mapping) and isinstance(s.get("name"), str) and _whole(s.get("pieces"), 5) for s in sets)
        and build.get("matched") in (True, False, None)
    )


def extra(characters: Sequence[Mapping[str, Any]]) -> int | None:
    """The extra copies of a team (R2): the constellations of its 5★ characters but the Traveler's, and the refinements above 1 of their 5★
    weapons, summed; None when a build is missing."""
    total = 0
    for card in characters:
        build = card.get("build")
        if build is None:
            return None
        if build["rarity"] == 5:
            total += 0 if card["id"] == TRAVELER else build["constellation"]  # the Traveler's come free in the story
            if build["weapon"]["rarity"] == 5:
                total += max(build["weapon"]["refinement"] - 1, 0)
    return total


# ------------------------------------------------------------------ a row from another PC


def stored_characters(text: str) -> str:
    """The `characters` column of a row from the account, as the page can read it: one to four cards as `check_report` gives
    them, each with a build or none. ValueError for anything else."""
    cards = json.loads(text)
    if not isinstance(cards, list) or not 1 <= len(cards) <= 4:
        raise ValueError("A result has one to four characters.")
    for card in cards:
        build = card.get("build") if isinstance(card, Mapping) else None
        if _character(card) is None or (build is not None and not _is_build(build)):
            raise ValueError("A result's character has its numbers.")
    return text
