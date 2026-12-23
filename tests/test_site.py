"""The public site (site/): a static page with no framework, no build step of its own, nothing from a third party, and no number
that is not the real release's. The page is read as text; the release reading is run in Node when it is installed."""
from __future__ import annotations

import importlib.util
import json
import re
import shutil
import subprocess
from html.parser import HTMLParser
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parents[1]
SITE = ROOT / "site"
HTML = (SITE / "index.html").read_text(encoding="utf-8")
CSS = (SITE / "site.css").read_text(encoding="utf-8")
JS = (SITE / "site.js").read_text(encoding="utf-8")
RELEASES = "https://github.com/QL1STY/guild-board/releases/latest"
SOURCE = "https://github.com/QL1STY/guild-board"
PAGES = "https://ql1sty.github.io/guild-board/"
needs_node = pytest.mark.skipif(shutil.which("node") is None, reason="needs Node")


class Page(HTMLParser):
    def __init__(self) -> None:
        super().__init__()
        self.tags: list[tuple[str, dict[str, str | None]]] = []

    def handle_starttag(self, tag, attrs):
        self.tags.append((tag, dict(attrs)))


def _page() -> Page:
    page = Page()
    page.feed(HTML)
    return page


class Links(HTMLParser):
    """Each link of the page with its words, and every control or link found inside a link."""

    def __init__(self) -> None:
        super().__init__()
        self.links: list[dict[str, str]] = []
        self.inside: list[str] = []
        self._open: dict[str, str] | None = None

    def handle_starttag(self, tag, attrs):
        if self._open is not None and tag in {"a", "button", "input", "select", "textarea", "summary"}:
            self.inside.append(tag)
        if tag == "a":
            named = dict(attrs)
            self._open = {"href": named.get("href") or "", "class": named.get("class") or "", "text": ""}
            self.links.append(self._open)

    def handle_endtag(self, tag):
        if tag == "a":
            self._open = None

    def handle_data(self, data):
        if self._open is not None:
            self._open["text"] += data


def _links() -> Links:
    links = Links()
    links.feed(HTML)
    return links


def _words(html: str) -> str:
    return " ".join(re.sub(r"<[^>]+>", " ", html).split())


def test_the_site_is_three_files_and_holds_no_picture():
    assert sorted(path.name for path in SITE.iterdir()) == ["index.html", "site.css", "site.js"]


def test_the_page_loads_nothing_from_a_third_party_and_runs_no_inline_script():
    page = _page()
    for tag, attrs in page.tags:
        if tag in {"script", "link", "img", "iframe", "source", "video", "audio", "embed", "object"}:
            for address in (attrs.get("src") or attrs.get("href") or "", attrs.get("srcset") or ""):
                own = attrs.get("rel") == "canonical" and address == PAGES
                assert own or not re.search(r"(https?:)?//", address.split("data:image/svg+xml", 1)[0]), (tag, address)
        assert "style" not in attrs, f"an inline style on <{tag}> would need 'unsafe-inline'"
        assert not any(name.startswith("on") for name in attrs), f"an inline handler on <{tag}>"
    scripts = [attrs for tag, attrs in page.tags if tag == "script"]
    assert [attrs.get("src") for attrs in scripts] == ["site.js"]
    assert not re.search(r"<script(?![^>]*\bsrc=)[^>]*>", HTML)
    assert "@import" not in CSS and "fonts.googleapis" not in HTML + CSS
    assert not re.search(r"url\((?!['\"]?(fonts/|data:))", CSS), "the stylesheet names only its own fonts"
    policy = next(attrs["content"] for tag, attrs in page.tags if tag == "meta" and attrs.get("http-equiv") == "Content-Security-Policy")
    assert "default-src 'none'" in policy and "connect-src https://api.github.com;" in policy
    assert "unsafe" not in policy and "img-src 'self' data:;" in policy, "no picture comes from anywhere but the page itself"
    # The only request the script makes is GitHub's public API, for the releases repository's latest release. The other address is the
    # name of SVG's own elements, which nothing is asked of.
    assert sorted(re.findall(r"https?://[^'\"\s)]+", JS)) == ["http://www.w3.org/2000/svg", "https://api.github.com/repos/"]
    assert "XMLHttpRequest" not in JS and "sendBeacon" not in JS and "document.cookie" not in JS
    assert "localStorage" not in JS and "sessionStorage" not in JS


def test_no_tracker_and_no_cookie():
    for word in ("analytics", "gtag", "googletagmanager", "plausible", "matomo", "pixel", "cookie"):
        assert word not in (HTML + JS + CSS).lower(), word


def test_the_download_buttons_point_to_the_latest_release():
    page = _page()
    release_links = [attrs["href"] for tag, attrs in page.tags if tag == "a" and "data-release-link" in attrs]
    assert len(release_links) == 3 and set(release_links) == {RELEASES}
    # Every other address to the downloads is the same page, and none is the old releases repository's (2.0.1 moved the
    # releases into the code's repository).
    assert set(re.findall(r"https://github\.com/QL1STY/guild-board/releases[^\"'<> ]*", HTML)) == {RELEASES}
    assert "guild-board-releases" not in HTML + JS


def test_no_number_of_the_mockup_is_written_into_the_page():
    text = re.sub(r"<[^>]+>", " ", HTML)
    assert not re.search(r"\b1\.0\.0\b", HTML + JS), "no version is written in: it comes from the release"
    assert not re.search(r"\b\d+ ?MB\b", text), "no size is written in: it comes from the release"
    assert not re.search(r"\b[0-9a-f]{64}\b", HTML)
    for hidden_until_known in ('data-release="size-facts" hidden', 'data-release="hash" hidden'):
        assert hidden_until_known in HTML, hidden_until_known


def test_the_support_part_is_there_and_off_with_no_link_in_it():
    section = re.search(r"((?:<!--(?:(?!-->).)*-->\s*)?)<section id=\"support\"([^>]*)>(.*?)</section>", HTML, flags=re.S)
    assert section, "the support part is in the page"
    comment, attributes, body = section.groups()
    assert re.search(r"\bhidden\b", attributes)
    assert "stays off until the player turns it on" in comment
    assert "<a " not in body and "href" not in body
    assert 'href="#support"' not in HTML, "nothing in the page leads to a part that is off"


def test_the_footer_links_go_to_real_files_of_the_source_repository():
    footer = re.search(r"<footer.*?</footer>", HTML, flags=re.S).group(0)
    links = re.findall(r'href="([^"]+)"', footer)
    assert links and all(link == SOURCE or link.startswith(SOURCE + "/") for link in links), links
    for link in links:
        if "/blob/main/" in link:
            name = link.split("/blob/main/", 1)[1]
            assert (ROOT / name).is_file() or name in {"PRIVACY.md", "SECURITY.md", "LICENSE", "THIRD-PARTY-NOTICES.txt"}, name
    assert {"/blob/main/PRIVACY.md", "/blob/main/LICENSE", "/blob/main/THIRD-PARTY-NOTICES.txt"} <= {
        link[len(SOURCE):] for link in links
    }
    assert "Not affiliated with or endorsed by HoYoverse or COGNOSPHERE" in footer
    assert f"{SOURCE}/blob/main/tests/test_handsoff.py" in HTML and (ROOT / "tests" / "test_handsoff.py").is_file()


# ------------------------------------------------------------------------------------------------- the two looks and the pictures
def _tool(name: str):
    spec = importlib.util.spec_from_file_location(name.replace("-", "_"), ROOT / "tools" / f"{name}.py")
    tool = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(tool)
    return tool


def test_the_page_opens_in_slate_and_a_button_turns_it_to_parchment():
    assert re.search(r'<html lang="en" data-look="slate">', HTML)
    looks = [(attrs["data-look-is"], attrs["aria-pressed"]) for tag, attrs in _page().tags if tag == "button" and "data-look-is" in attrs]
    assert looks == [("slate", "true"), ("parchment", "false")]
    assert ":root[data-look='parchment'] {" in CSS and "var look = 'slate';" in JS
    # The same whatever the system prefers, and nothing of it is kept.
    assert "prefers-color-scheme" not in CSS + JS
    # Every colour of one look has its other.
    slate = set(re.findall(r"(--[\w-]+):", _block(CSS, "\n:root {")))
    parchment = set(re.findall(r"(--[\w-]+):", _block(CSS, ":root[data-look='parchment'] {")))
    assert slate - parchment == {"--sans", "--mono", "--ease"} and parchment <= slate


def _contrast(one: str, other: str) -> float:
    def light(colour: str) -> float:
        parts = [int(colour[i:i + 2], 16) / 255 for i in (1, 3, 5)]
        linear = [p / 12.92 if p <= 0.04045 else ((p + 0.055) / 1.055) ** 2.4 for p in parts]
        return 0.2126 * linear[0] + 0.7152 * linear[1] + 0.0722 * linear[2]
    high, low = sorted((light(one), light(other)), reverse=True)
    return (high + 0.05) / (low + 0.05)


@pytest.mark.parametrize("opening", ["\n:root {", ":root[data-look='parchment'] {"])
def test_words_are_readable_in_both_looks(opening):
    colours = dict(re.findall(r"(--[\w-]+): (#[0-9A-F]{6});", _block(CSS, opening)))
    for ground in ("--page", "--deep", "--surface"):
        for words in ("--ink", "--soft", "--muted"):
            assert _contrast(colours[words], colours[ground]) >= 4.5, (words, ground)
    assert _contrast(colours["--button-ink"], colours["--button"]) >= 4.5
    assert _contrast(colours["--gold"], colours["--page"]) >= 4.5  # the mark's words


def test_every_picture_the_page_asks_for_is_one_the_tools_make_and_put_in_the_site():
    made = set(_tool("site-pictures").names())
    assert made == set(_tool("assemble-site").SHOTS)
    asked = set(re.findall(r"shots/([\w.-]+)", HTML))
    assert asked <= made, asked - made
    # The script names the rest: each page of a tab in both looks and in three widths, and the overlay in its one.
    tabs = [attrs["data-page"] for tag, attrs in _page().tags if tag == "button" and "data-page" in attrs]
    assert tabs == ["simulator", "pulls", "ledger", "achievements", "results", "year", "overlay"]
    for page in tabs + ["board", "board-empty"]:
        for name in ([page] if page == "overlay" else [f"{page}-slate", f"{page}-parchment"]):
            assert {f"{name}.webp", f"{name}-mid.webp", f"{name}-half.webp"} <= made, name
    alt = re.search(r"var ALT = \{(.*?)\n  \};", JS, flags=re.S).group(1)
    assert re.findall(r"^    (\w+): '", alt, flags=re.M) == tabs, "each says in words what it shows"


def test_only_what_is_seen_first_is_loaded_first():
    images = [attrs for tag, attrs in _page().tags if tag == "img"]
    assert all(attrs.get("width") and attrs.get("height") and "alt" in attrs for attrs in images), "nothing moves as a picture comes"
    first = [attrs["src"] for attrs in images if attrs.get("fetchpriority") == "high"]
    assert first == ["shots/board-empty-slate-half.webp"]
    later = [attrs["src"] for attrs in images if attrs.get("loading") == "lazy"]
    assert later == ["shots/team-slate.webp", "shots/simulator-slate-half.webp"]
    assert "parchment" not in "".join(attrs["src"] + (attrs.get("srcset") or "") for attrs in images), "the other look comes when asked for"
    # The page itself stays small: its words, its look and its script together.
    assert len((HTML + CSS + JS).encode()) < 60_000


def test_a_shared_link_shows_the_boards_picture_and_the_pages_words():
    meta = {attrs.get("property") or attrs.get("name"): attrs.get("content") for tag, attrs in _page().tags if tag == "meta"}
    assert meta["og:image"] == PAGES + "shots/card.jpg" and (meta["og:image:width"], meta["og:image:height"]) == ("1200", "630")
    assert meta["og:url"] == PAGES and meta["twitter:card"] == "summary_large_image"
    assert meta["og:title"] and meta["og:description"] and "Unofficial and fan-made" in meta["description"]


def test_the_board_puts_itself_together_from_nine_pieces_inside_the_picture():
    pieces = [[float(n) for n in row.split(",")] for row in re.findall(r"\[([\d., -]+)\]", re.search(r"var PIECES = \[(.*?)\n  \];", JS, flags=re.S).group(1))]
    assert len(pieces) == 9 and all(len(piece) == 6 for piece in pieces)
    assert all(x >= 0 and y >= 0 and x + w <= 100 and y + h <= 100 for x, y, w, h, _, _ in pieces)
    # Without a script the whole Board is there at once.
    assert re.search(r'<noscript><img class="over" src="shots/board-slate\.webp" alt="[^"]+"', HTML)


def test_the_demo_opens_from_the_hero_and_from_under_the_pages():
    links = _links()
    assert [" ".join(link["text"].split()) for link in links.links if link["href"] == "demo/"] == ["Try it in your browser", "Click through all of them in your browser."]
    assert links.inside == [], "no link holds a button or another link"
    assert re.search(r'<div class="acts">\s*<a class="btn big" href="[^"]+" data-release-link>Download for Windows</a>\s*<a class="btn big quiet" href="demo/">', HTML)


def test_buttons_in_a_row_are_one_size():
    acts = re.search(r"\n\.acts \{([^}]*)\}", CSS).group(1)
    assert "display: grid" in acts and "grid-auto-flow: column" in acts and "grid-auto-columns: 1fr" in acts
    assert re.search(r"\.acts \{ grid-auto-flow: row; width: 100%; \}", _block(CSS, "@media (max-width: 760px) {")), "stacked, one width"


def test_what_it_never_does_and_the_risk_are_said_plainly():
    safe = re.search(r'<section class="safe" id="safe">(.*?)</section>', HTML, flags=re.S).group(1)
    assert [_words(item) for item in re.findall(r"<li>(.*?)</li>", safe, flags=re.S)] == [
        "Never opens the game's process or reads its memory",
        "Never sends it a key or a click",
        "Never changes a file of the game's",
        "Never sends your HoYoLAB login anywhere but HoYoverse",
    ]
    words = _words(safe)
    assert "HoYoverse has not made or approved Guild Board" in words and "at your own risk" in words
    # What it does look at and what it does change are in the answers.
    faq = _words(re.search(r'<section class="faq" id="faq">(.*?)</section>', HTML, flags=re.S).group(1))
    assert "one picture of the screen when you press the key" in faq and "only after you turn that on" in faq
    assert "redeeming a gift code and claiming the daily check-in" in faq


def test_the_bar_leads_to_parts_that_are_there():
    nav = re.search(r'<nav aria-label="Sections">(.*?)</nav>', HTML, flags=re.S).group(1)
    ids = [attrs.get("id") for _, attrs in _page().tags]
    assert re.findall(r'href="#([\w-]+)"', nav) == ["ranking", "pages", "safe", "faq"]
    for section in re.findall(r'href="#([\w-]+)"', HTML):
        assert ids.count(section) == 1, section


def _block(css: str, opening: str) -> str:
    """The text of the `@media` block that opens with `opening`, up to its closing brace."""
    start = css.index(opening) + len(opening)
    depth, end = 1, start
    while depth:
        depth += {"{": 1, "}": -1}.get(css[end], 0)
        end += 1
    return css[start:end]


def test_on_a_narrow_screen_a_picture_keeps_a_readable_size_inside_a_frame_that_scrolls_by_itself():
    phone = _block(CSS, "@media (max-width: 760px) {")
    assert int(re.search(r"\.pane img \{ width: (\d+)px; max-width: none;", phone).group(1)) >= 860
    assert re.search(r"\.pane \{[^}]*overflow-x: auto", phone), "the frame scrolls sideways by itself"
    assert re.search(r"\.tabs \{ display: flex;[^}]*overflow-x: auto", _block(CSS, "@media (max-width: 1080px) {")), "the tabs are one row of chips"
    assert not re.search(r"^(html|body)\s*\{[^}]*overflow-x", CSS, flags=re.M), "the page itself is never made to scroll sideways"
    assert "pane.scrollLeft = 0" in JS, "a new picture is read from its left edge"


def test_a_phone_has_tap_targets_a_thumb_can_hit():
    phone = _block(CSS, "@media (max-width: 760px) {")
    assert re.search(r"\.btn\.big \{ min-height: 54px", phone) and re.search(r"\.faq summary, \.foot \.links a \{ min-height: 44px", phone)
    assert re.search(r"\.tab \{[^}]*min-height: 44px", _block(CSS, "@media (max-width: 1080px) {"))


def test_the_page_works_without_a_mouse_and_with_reduced_motion():
    assert ":focus-visible" in CSS and "prefers-reduced-motion: reduce" in CSS
    assert 'role="tablist"' in HTML and 'role="radiogroup"' in HTML and "ArrowRight" in JS
    # What moves by script asks first: the Board's pieces, the ranking's fall, the turn of the look and the change of a picture.
    assert JS.count("still.matches") >= 5
    assert re.search(r"<meta name=\"viewport\" content=\"width=device-width", HTML)


def test_the_fonts_are_self_hosted():
    names = set(re.findall(r"url\('fonts/([\w.-]+)'\)", CSS))
    assert names == set(_tool("assemble-site").font_files())
    assert set(re.findall(r'<link rel="preload" href="fonts/([\w.-]+)"', HTML)) <= names


def _facts(release: object) -> object:
    program = "const s = require(process.argv[1]); console.log(JSON.stringify(s.releaseFacts(JSON.parse(process.argv[2]))))"
    done = subprocess.run(["node", "-e", program, str(SITE / "site.js"), json.dumps(release)], capture_output=True, text=True, timeout=60)
    assert done.returncode == 0, done.stderr
    return json.loads(done.stdout)


SHA = "ab" * 32


@needs_node
def test_the_release_gives_its_real_version_size_and_hash():
    release = {"tag_name": "v0.8.0", "assets": [
        {"name": "notes.txt", "size": 5},
        {"name": "Guild.Board.Setup.0.8.0.exe", "size": 157286400, "digest": f"sha256:{SHA.upper()}"},
    ]}
    assert _facts(release) == {
        "name": "Guild.Board.Setup.0.8.0.exe", "version": "0.8.0", "size": "150 MB", "sha256": SHA,
        "verify": 'gh attestation verify "Guild.Board.Setup.0.8.0.exe" -R QL1STY/guild-board',
    }


@needs_node
def test_a_part_the_release_does_not_give_is_none_and_never_a_guess():
    odd = _facts({"tag_name": "nightly", "assets": [{"name": "Guild Board Setup beta.exe", "size": 0, "digest": "md5:abc"}]})
    assert odd == {"name": "Guild Board Setup beta.exe", "version": None, "size": None, "sha256": None,
                   "verify": 'gh attestation verify "Guild Board Setup beta.exe" -R QL1STY/guild-board'}
    # The version falls back to the tag when the file's name has none.
    assert _facts({"tag_name": "v1.2.3", "assets": [{"name": "Guild Board Setup.exe", "size": 1048576}]})["version"] == "1.2.3"


@needs_node
@pytest.mark.parametrize("release", [None, "x", {}, {"assets": "no"}, {"assets": []}, {"assets": [{"name": "other.exe", "size": 3}]}, {"assets": [None]}])
def test_a_release_without_an_installer_gives_nothing(release):
    assert _facts(release) is None


# ------------------------------------------------------------------------------------------------- the ranking to play with
def _node(program: str) -> object:
    done = subprocess.run(["node", "-e", "const s = require(process.argv[1]);" + program, str(SITE / "site.js")], capture_output=True, text=True, timeout=60)
    assert done.returncode == 0, done.stderr
    return json.loads(done.stdout)


@needs_node
def test_the_ranking_counts_the_players_and_the_visitors_place_for_each_filter():
    got = _node("console.log(JSON.stringify([99, 8, 3, 0].map((most) => { const r = s.ranked(most); return [r.players, r.place]; })))")
    assert got == [[212, 132], [181, 101], [122, None], [41, None]]
    assert "#132 of 212 players" in HTML and '<b id="dps">346,910</b>' in HTML, "the page says the same before the script runs"
    assert [int(n) for n in re.findall(r'data-most="(\d+)"', HTML)] == [99, 8, 3, 0]
    assert "These players are made up." in HTML


@needs_node
@pytest.mark.parametrize("width", [320, 700])
def test_no_two_dots_stand_in_one_place_and_all_stand_in_the_chart(width):
    places = _node(f"console.log(JSON.stringify(s.stacked(s.ranked(99).kept, {width}, 240, Math.max(5.4, Math.min({width} / 58, 13)))))")
    spots = [(round(p["x"], 3), round(p["y"], 3)) for p in places["places"].values()]
    assert len(spots) == 212 == len(set(spots))
    assert all(0 < x < width and 40 < y < 240 for x, y in spots)
    assert len(places["ticks"]) >= 4 and all(re.fullmatch(r"\d+K", tick["text"]) for tick in places["ticks"])


def test_the_page_names_the_map_where_a_team_is_tested():
    words = _words(HTML)
    assert "Perygeum DPS Lab" in words and "Miliastra Wonderland" in words and "Europe server" in words
    assert re.search(r'Stage GUID <b id="guid">29093341033</b>', HTML)


def test_the_assembled_site_holds_the_page_and_the_fonts_and_refuses_a_folder_that_holds_files(tmp_path):
    tool = _tool("assemble-site")
    if not tool.FONT_PACKAGE.is_dir():
        pytest.skip("the fonts are not installed (npm ci in web/)")
    out = tmp_path / "site"
    missing = tool.assemble(out)
    assert sorted(path.name for path in out.iterdir()) == [".nojekyll", "fonts", "index.html", "site.css", "site.js"]
    assert {path.name for path in (out / "fonts").glob("*.woff2")} == set(tool.font_files())
    assert (out / "fonts" / "LICENSE.txt").is_file()
    assert "demo/" in missing and "shots/board-slate.webp" in missing
    shots = tmp_path / "shots"
    shots.mkdir()
    (shots / "board-slate.webp").write_bytes(b"x")
    again = tool.assemble(tmp_path / "second", None, shots)
    assert "shots/board-slate.webp" not in again and "shots/pulls-slate.webp" in again


# ---------------------------------------------------------------------------------------- the screenshots
SPEC = ROOT / "web" / "screens" / "site.spec.ts"


def test_the_screenshots_are_taken_from_the_real_interface_at_one_size_and_kept_out_of_the_repository():
    spec = SPEC.read_text(encoding="utf-8")
    package = json.loads((ROOT / "web" / "package.json").read_text(encoding="utf-8"))["scripts"]
    # The picture of a link is made after the Board's, which it holds.
    assert re.search(r'--grep "@site\( \|\$\)" && .*--grep @site-card$', package["screens:site"]) and "@site" in package["screens"].split("--grep-invert")[1]
    assert "width: 1640, height: 1000" in spec
    assert "{ width: 2360, height: 1440 }" in spec  # the overlay's own: a player's display
    taken = re.findall(r"take\(page, [`']([\w-]+?)(?:-\$\{theme\})?[`']\)", spec)
    assert taken == ["board", "board-empty", "results", "simulator", "pulls", "ledger", "achievements", "year", "overlay"]
    assert "from './out.ts'" in spec and "path.join(SCREENS_OUT, 'site', 'raw')" in spec
    # The pictures of the demo's lists (the art cache's, and the icon cache's by the recording's icons.json) are read from the official
    # addresses by the test alone.
    assert "page.route('**/api/art/**'" in spec and "pictures.json" in spec and "route.fetch({ url })" in spec
    assert "page.route('**/api/icon/**'" in spec and "icons.json" in spec
    # No picture is written anywhere but the ignored folder, and no game's picture is kept in the site.
    assert not re.search(r"writeFile|copyFile", spec)
    done = subprocess.run(["git", "check-ignore", "-q", "screenshots/site/board.png"], cwd=ROOT)
    assert done.returncode == 0, "screenshots/ must be ignored by git"
    assert not [path for path in SITE.rglob("*") if path.suffix.lower() in {".png", ".jpg", ".jpeg", ".webp", ".gif", ".avif", ".svg"}]
    tracked = subprocess.run(["git", "ls-files", "site", "screenshots", "shots"], cwd=ROOT, capture_output=True, text=True).stdout
    assert not re.search(r"\.(png|jpe?g|webp|gif|avif)$", tracked, flags=re.MULTILINE)


def test_the_overlays_picture_is_made_over_an_official_view_of_the_game():
    # HoYoverse's own picture, read from its own host as the test runs and never kept in the repository.
    spec = SPEC.read_text(encoding="utf-8")
    view = re.search(r"const SNEZHNAYA = '(https://[^']+)'", spec).group(1)
    assert view.startswith("https://fastcdn.hoyoverse.com/") and "route.fetch({ url: SNEZHNAYA })" in spec
    assert "pinned: true" in spec and "test.skip(" not in spec
    assert set(re.findall(r"['\"]([^'\"]*\.(?:png|jpe?g))['\"]", spec)) == {
        view, "**/snezhnaya.png", "/snezhnaya.png", "board-slate.png", "card.png",
    }, "the view by its address, and the test's own pictures"
