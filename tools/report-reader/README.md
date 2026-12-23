# The reader of the map's Report page

`web/src/results/` reads a result of the player's Miliastra map from a picture of its Report page (the design of 2026-12-22,
`guild-board-read-a-result-design.md`): `place.ts` finds the page's frame, `lines.ts` reads a line of the game's type, `report.ts`
knows where the numbers stand and what they must agree in, and `shapes.ts` holds the shapes of the letters. It has no dependency and
no letter of the game's font file: the shapes are what screenshots show.

`learn.mjs` writes `shapes.ts` again from screenshots, for a map or a game that draws its letters another way:

```
node --experimental-strip-types tools/report-reader/learn.mjs <folder> --check --write
```

The folder is not in the repository: the screenshots show the player's UID. It holds each picture as raw RGBA bytes and `all.json`:

- `pictures`: `{ file, n, kind, width, height }`, where `n` is the page the picture shows and `kind` its size (`full`, `1080p` and `900p` teach, any other
  kind is only read);
- `truth`: for each page what it says, read by eye: `head`, `day`, `dayIso`, `total`, `dps`, `line`, `peak`, `reactions`, `elements` and `cards`, each a
  character's name, damage, share, DPS, biggest hit, crits, CRIT Rate, CRIT DMG, ATK, Max HP and Recharge as the page writes them. A sheet of letters or
  names has `rows` in place of these, each a `text` with its place in the map's design (`x`, `y`, `w`, `h`, `size`); `teaches: false` keeps it for the check.

The map makes the two sheets itself (`scripts/alphabet-lua.mjs` in its own repository): the alphabet in five sizes and the damage digits in eight colours, and every
character's name.

`--check` leaves each page out in turn, learns from the others and reads it; takes one letter at a time away and sees that no name is then taken for another; and reads the
sheet of names, which taught nothing. On 2026-12-22, from three pages, the alphabet and the names: 27 of 27 pages in nine sizes and qualities, and 127 of 127 names in each of six
sizes, none in doubt.

**The map's check** (since its version of 23 December 2026) stands under the target: 16 digits and the minute in UTC. The page says them once, so nothing here
can hold them against anything: read in doubt they are no check, and the result is kept without one and can be read again. From one real page in nine sizes and
three qualities: 27 of 27 right, and the online project's database agrees with them.

**A new character** needs a name in `NAMES` (`web/src/results/report.ts`) and no new letter.
