# The Characters reference

Made at build time by the scripts in `tools/research/` and the research runs of the Characters pages. Guild Board only reads these files; it never
fetches them. Checked 2026-10-29 and 2026-10-30, for game version 7.1; the inventory, stars, weapons and sets read again
on 2026-12-17, for game version 7.3, with the cards of 7.3's Anastasya and Danica.

| File | Holds | Made by |
|---|---|---|
| `schema/*.json` | One JSON Schema per file below | Task 1 |
| `inventory.json` | 131 released characters, 255 weapons and 65 sets from the HoYoLAB wiki: keys, names, entry ids, elements, weapon types, rarities, icons; for characters also version, ascension stat, local specialty, and the art's and the chart's addresses | `inventory.py` |
| `stars.json` | Six constellation stars per chart, C1 to C6, in the chart's pixels (121 charts) | `stars.py`, with `stars_corrections.json` |
| `cards/<key>.json` | One card per released character but 7.2's Mitya and Valeriy: role, damage talent, goals, main stats, weights, sets, weapons, partners, pronouns, sources and confidence (56 high, 68 medium, 5 low) | `builds.py` drafts, then four agents; 7.3's two by hand |
| `weapons.json`, `sets.json` | Base stats at level 90 and the passives' and set bonuses' stat effects, per refinement | `weapons.py`, `sets.py`, from the hand-written `tools/research/effects/*.txt` |
| `tables.json` | Yields per run, artifact main stats and odds, substat weights and average rolls, reactions, and EXP to each level (cumulative from level 1) | `tables.py` |
| `flowers.json` | 60 local specialties: places and how many one pass of the map's harvest route gives | `flowers.py` |
| `kits.json` | Every character's, weapon's and set's kit from Genshin Optimizer's Waverider sheets at a pinned commit: each talent row's kind of damage, infusions, the effects of passives, constellations, states, weapons and sets (with GO's file per entry), and the comparison characters' decided toggles. Generated: do not edit | `tools/go-reference/run.py kits`, with the decision files in `tools/go-reference/decided/` |
| `LICENSE-genshin-optimizer.txt` | Genshin Optimizer's MIT licence, which THIRD-PARTY-NOTICES.txt carries | by hand |

## Sources

- The HoYoLAB wiki (`sg-wiki-api.hoyolab.com`) for the inventory, kits, weapons, sets and specialties.
- KQM's Quick Guides and Game8's "Best Builds and Teams" pages for the cards, with genshin.gg or genshin-builds.com as a
  third source for the lowest-confidence cards. KQM had no quick guide for Anastasya or Danica on 2026-12-17, a day after
  their release, and genshin.gg no page, so their cards are written from Game8 and Icy Veins' build guides.
- The AnimeGameData datamine, the fandom wiki's Loot System pages and Genshin Optimizer's constants for the tables.
- The official HoYoLAB interactive map for the flowers' counts.

Each file and card names its sources with their addresses and the date checked.

## Open items

- Left out of the inventory, which needs an element, a weapon type and a rarity: the Traveler with no element,
  Manekin and Manekina. An owned character without a card falls back to the role's defaults (design §5): 7.2's Mitya
  and Valeriy, in the inventory since 2026-12-17, have no card yet.
- 13 released characters have no constellation chart on the wiki (most Travelers, Manekin, Manekina, Lohen, Nicole,
  Mitya, Valeriy), so they have no stars; their profile draws the ring.
- Blazing Lionfang, 7.3's free 4-star claymore from an event that begins on 2026-12-31, had no wiki entry on 2026-12-17,
  so it is in no file yet.
- Anastasya's and Danica's cards are of low confidence: two sources a day after release, which read them as carries and
  as supports. Read them again when KQM writes their quick guides.
- Forked and closed-loop charts keep an order chosen by eye (medium confidence); no source gives the game's own order. On 39
  charts the lines fork, so no order follows them all and at least one step joins two stars the chart does not join.
  `tools/research/stars_check.py` (`npm run proof:stars` first) measures the stars on the real page.
- Goals no source gives are left out of the cards; the app fills them from the role's defaults.
- `yields.weekly` (0.8 of each material a claim) and the flowers' route counts are not confirmed by a second source.
- Sets carry no version on the wiki; Epochal Advent and Empyrean Sojourn are 7.3's (`tools/research/effects/sets_newer.json`),
  and no other was found newer than 7.1.
- Every card's `teams` is empty: the sources give no team lists. The endgame builds teams by itself.

## Adding a version's new characters

1. Run `uv run python tools/research/inventory.py`, then `uv run --with pillow python tools/research/stars.py` and look at
   the new characters' contact sheets.
2. Run `uv run python tools/research/builds.py` for the new drafts. Its Game8 lookup goes through the site's menu, which
   missed Lan Yan once; check a new character that seems missing by hand.
3. One agent writes the new characters' cards as in R3, Steps 2 and 3, and runs
   `uv run pytest tests/test_characters_reference.py -q`.
4. New weapons and sets: add their effects to `tools/research/effects/` and run `weapons.py` and `sets.py`.

Until then, the app's fallback covers a new character (design §5).
