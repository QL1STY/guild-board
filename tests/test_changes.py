import json

import pytest

from guildboard import changes
from guildboard.changes import ChangeItem, load_changes, read_items


def test_a_plain_line_is_an_item_without_a_kind():
    assert read_items(["A line."]) == [{"kind": None, "title": "A line.", "text": ""}]


def test_an_item_keeps_its_kind_title_and_text():
    item = {"kind": "fixed", "title": "T", "text": "Why."}
    assert read_items([item]) == [item]


@pytest.mark.parametrize("bad", [{"kind": "huge", "title": "T", "text": ""}, {"kind": "new", "text": ""}, 7])
def test_an_item_the_file_gets_wrong_is_refused(bad):
    with pytest.raises(ValueError):
        read_items([bad])


def test_the_shipped_notes_hold_the_five_items_of_0_4_1():
    notes = load_changes()
    assert "0.4.1" in notes
    assert [(item["kind"], item["title"]) for item in notes["0.4.1"]] == [
        ("new", "Remove a code from the history"),
        ("better", "Gift codes in a new look"),
        ("better", "Log in before the first code"),
        ("better", "Updates you can't miss"),
        ("fixed", '"Log in again" after a refused code'),
    ]
    assert all(item["text"] for item in notes["0.4.1"])
    assert notes["0.4.0"][0]["kind"] is None  # the older entry stays as plain lines


def test_every_shipped_item_is_valid():
    text = changes.resources.files("guildboard").joinpath("reference", "changes.json").read_text(encoding="utf-8")
    for items in json.loads(text).values():
        read_items(items)
    assert ChangeItem  # the type is public


def test_3_0_0_tells_of_the_results_the_reading_the_rankings_and_the_tour():
    notes = load_changes()
    assert next(iter(notes)) == "3.0.0"
    assert [(item["kind"], item["title"]) for item in notes["3.0.0"]] == [
        ("new", "Results"), ("new", "Read a result from the screen"), ("new", "Rankings with friends and everyone"),
        ("new", "A tour of Guild Board"),
    ]
    results, reading, rankings, tour = (item["text"] for item in notes["3.0.0"])
    assert "Show the tour in Settings, under Help" in tour
    assert "29093341033" in results and "Europe" in results and "60 seconds on one target" in results
    assert "off until you turn on" in reading and "never saved or sent" in reading and "Ctrl+Alt+R" in reading
    assert "Both are off until you turn them on" in rankings and "never your UID" in rankings and "within a day" in rankings


def test_2_3_0_tells_of_the_streak_the_themes_the_winter_the_version_filter_and_7_3():
    notes = load_changes()
    assert "2.3.0" in notes
    assert [(item["kind"], item["title"]) for item in notes["2.3.0"]] == [
        ("new", "Commission streak"), ("new", "Anastasya and Snezhnaya night themes"), ("new", "Winter decorations"),
        ("new", "Achievements by version"), ("better", "Version 7.3"),
    ]
    by_title = {item["title"]: item["text"] for item in notes["2.3.0"]}
    streak = by_title["Commission streak"]
    assert "top bar" in streak and "profile card" in streak and "widget" in streak
    assert "once a calendar month" in streak and "Undo" in streak
    assert "(off by default; in Settings, under Achievements and commissions)" in streak
    themes = by_title["Anastasya and Snezhnaya night themes"]
    assert "Snezhnaya night" in themes and "Anastasya night" in themes and "move" in themes
    winter = by_title["Winter decorations"]
    assert "18 December to 7 January" in winter and "Settings" in winter
    assert "Added in" in by_title["Achievements by version"]
    version = by_title["Version 7.3"]
    assert "Anastasya" in version and "Danica" in version and "7.2 and 7.3" in version
    assert "Genshin Optimizer" in version
    # Mitya and Valeriy have no card and no star chart yet: they are in the list, not "full entries".
    assert "Mitya and Valeriy of 7.2 are now in the list that comes with Guild Board" in version
    assert "full entries" not in version


def test_2_2_2_tells_of_the_weapons_icons_and_the_gallery_s_folders_and_videos():
    notes = load_changes()
    assert "2.2.2" in notes
    assert [(item["kind"], item["title"]) for item in notes["2.2.2"]] == [
        ("new", "More folders and videos in the Gallery"), ("fixed", "Every weapon's icon"), ("new", "Next up"),
        ("new", "Calendar"), ("new", "Endgame resets"), ("new", "Friends online"), ("better", "Savings is now Primogems"),
        ("better", "Clock styles"), ("better", "Playtime in all"),
    ]
    by_title = {item["title"]: item["text"] for item in notes["2.2.2"]}
    assert "three ways" in by_title["Next up"] and "gauges" in by_title["Next up"]
    assert "tile for each mode" in by_title["Endgame resets"] and "dimmed" in by_title["Endgame resets"]
    assert "MP4 and WebM" in notes["2.2.2"][0]["text"] and "Add a folder" in notes["2.2.2"][0]["text"]


def test_2_2_1_tells_of_the_plan_pages_materials():
    notes = load_changes()
    assert "2.2.1" in notes
    assert [(item["kind"], item["title"]) for item in notes["2.2.1"]] == [
        ("fixed", "Materials on the Plan page"), ("better", "The verdict at every constellation"),
    ]
    assert "Xiao" in notes["2.2.1"][0]["text"]


def test_2_2_0_tells_of_the_plan_page_the_stat_simulator_and_the_verdict():
    notes = load_changes()
    assert "2.2.0" in notes
    assert [(item["kind"], item["title"]) for item in notes["2.2.0"]] == [
        ("new", "The Plan page"),
        ("new", "Crit Value"),
        ("new", "A stat simulator in the planner"),
        ("new", "The planner's damage verdict"),
        ("better", "Exact weapon numbers"),
        ("fixed", "A set's own-element bonus"),
        ("better", "Achievements in one list"),
        ("better", "Readiness from your goals"),
    ]
    assert all(item["text"] for item in notes["2.2.0"])


def test_2_1_1_tells_of_the_steady_ledger_chart():
    notes = load_changes()
    assert "2.1.1" in notes
    assert notes["2.1.1"] == [
        {
            "kind": "fixed",
            "title": "A steady Ledger chart",
            "text": "Moving the pointer along a chart on the Ledger no longer makes its card jump in height.",
        },
    ]


def test_2_1_0_tells_of_the_themes_and_the_ledger():
    notes = load_changes()
    assert notes["2.1.0"] == [
        {
            "kind": "new",
            "title": "Themes",
            "text": "Choose how the window looks in Settings: Parchment, Midnight, Slate, Dusk, Mist, or Match Windows, which follows Windows' light or dark mode. There are also seven looks, one for each nation, from Mondstadt to Snezhnaya.",
        },
        {
            "kind": "better",
            "title": "A new Ledger",
            "text": "The Ledger shows your primogems as a chart and a history of days, with what came from where, your commissions and your wishes; what you spent can be hidden.",
        },
    ]


def test_2_0_2_tells_of_the_rarity_filters():
    notes = load_changes()
    assert [(item["kind"], item["title"]) for item in notes["2.0.2"]] == [
        ("new", "Wish history by rarity"), ("new", "Characters by rarity"),
    ]
    assert "reverse" in notes["2.0.2"][1]["text"]


def test_2_0_1_tells_of_the_page_size():
    notes = load_changes()
    assert [(item["kind"], item["title"]) for item in notes["2.0.1"]] == [
        ("new", "Page size"), ("new", "A Board for a full screen"), ("better", "Updates from the code's own page"),
    ]
    assert "Ctrl" in notes["2.0.1"][0]["text"]
    assert "github.com/QL1STY/guild-board" in notes["2.0.1"][2]["text"]


def test_2_0_0_tells_of_the_new_stats_and_of_the_pictures_from_outside_hoyoverse():
    notes = load_changes()
    newest = "2.0.0"
    titles = [item["title"] for item in notes[newest]]
    # The window comes first, as the headline of 2.0.0; the earlier, unreleased entry's five follow it in their order.
    assert titles[0] == "A smoother window"
    assert titles[1:6] == ["A fuller Overview", "The Endgame card", "Months", "The Year", "Public pictures"]
    # The one-time note of the Stats design, section 1, word for word.
    picture = next(item for item in notes[newest] if item["title"] == "Public pictures")
    assert picture["text"] == (
        "Guild Board now also downloads public pictures from outside HoYoverse, such as the Endgame headers. "
        "Nothing of yours is sent with them."
    )
