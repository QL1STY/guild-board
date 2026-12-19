Guild Board is a Windows companion for Genshin Impact: "Your Genshin day on one board." Resin, commissions, achievements, wishes, primogems and the characters' plans, on a Board of widgets the player arranges. It is unofficial and fan-made. Build every post, picture and animation from these tokens and components, and it looks like the app.

## Voice

Plain, factual English. Say what is, as the app says it, and stop.

- Sentence case everywhere: page titles, buttons, widget names, panel headings ("Daily notes", "Redeem a code", "See the sync log").
- No exclamation marks, no emoji, no hype ("Amazing!", "Don't miss out"), no jokes, no "Oops".
- Name things as the game does (Resin, primogems, daily commissions, Spiral Abyss, Imaginarium Theater) and as the app does (the Board, a widget, the plate, the rail, the Ledger).
- Times are 24-hour and follow the game's server day: "resets at 04:00", "next at 10:32". Dates are day first, the month in words: "1 January", "Saturday 19 December". Durations are short: "6 h 24 min", "4 d 6 h".
- A figure carries its unit or its whole: "148/200", "3 of 4 done", "6 days in a row", "longest 20 days", "77 pulls saved".
- A message says what happened and, when there is one, what to do: "Log in to HoYoLAB to see your resin.", "The daily limit of 24 syncs is reached.", "Expedition details come with the next sync."
- Where a post presents the app, say once: "Unofficial and fan-made."

Real lines from the app, to copy the tone from:

| Where | Words |
| --- | --- |
| A widget reading | Reading the notes… |
| A count not read since its reset | Not read since 04:00 |
| Nothing to show | No expeditions are out. |
| The plate, synced | Synced · 4 min ago |
| The plate, asking | Log in needed · you were signed out · Log in |
| The commission streak | 6 days · commissions in a row |
| A missed day | Saturday was missed · 1 restore left in December |
| After a restore | Saturday restored |
| No history yet | Your streak is counted from your primogem history, which Guild Board has not read yet. |

## The base: parchment and gold

Parchment is the brand, and the first theme of the tokens. A warm paper page (`page-light` falling to `page-dark`), cards in `surface` with a double edge (a `border`, and a `hairline` 3 px inside it: `shadow-card`), a slate-navy rail down the left (`rail`) with the pale `gold` on it, ink text (`ink`, `ink2`, `muted`) and one gold for all progress (`fill` on `track`). The brand star ✦ (U+2726) stands before the name and every page title, in the `brand` gold.

- Body text: `body` (Alegreya Sans 14/1.35) in `ink` on `surface`, `tint` and the page. Second-rank text in `ink2`; small text, units and times in `muted`, on `surface` and `tint` only: on the page's own ground small text is `ink`.
- Progress is always `fill` on `track`: bars, rings, filled pips. Ready marks are `done`, ready words `good`. Never a second progress colour.
- Inside a widget draw only with the `w-` roles (`w-bg`, `w-ink`, `w-ink2`, `w-muted`, `w-fill`, `w-track`, `w-icon`, `w-done`, `w-good`…): the overlay sets them again over the game, and a widget must read on both.
- A solid button is `button` with `button-text`, a pill (`radius-pill`) in `button-label` type; a quiet one is transparent with a `border` outline and `ink` words. One solid button per group.
- A part that asks the player to act is pale amber (`warn-soft`, outlined `warn-line`) with one action. A refused change is the brown note (`refused`, `rail-text` on it). There is no red error colour in the frame.
- The keyboard focus is a 2 px `focus` outline, 2 px out.
- Charts: the gold first, `series` beside it, `r0` to `r4` for heat, `grid` and `axis` for the frame; the Pulls wishes in `wish-*`, the Ledger's sources in `src-*`, the endgame modes in `mode-*`.
- An element's colour (`el-pyro` … `el-geo`) always stands beside the element's name: colour never says it alone.

## Themes

Every theme gives every colour token a value of its own. Set `data-theme` on the root (or on any element, as the theme picker's tiles do) and everything follows; never mix two themes' colours in one design.

{{THEMES}}

- Parchment for Guild Board's own posts. A dark look (Midnight, Slate, Dusk) for a night scene or a dark post; Mist for a cool light one.
- A nation's theme (Mondstadt to Snezhnaya) when the post is about that nation; Natlan, Liyue, Inazuma and Fontaine are dark, and Snezhnaya night is Snezhnaya's dark one (a slate-blue page, frost-white ink, a crimson button).
- Anastasya (pearl-ice light, her navy and royal cobalt) and Anastasya night (a royal navy page, ice-blue progress) for her release and the winter. They are the only themes that move: her six-armed crystals and a veil of light behind the cards, a frost sheen down the rail, a glint over the plate.
- The dark themes keep the same layout, lighten the meaning colours (wishes, modes, elements, the 5★ gold) and put a dark `on-mark` on the gold.

### The character style

One exception to the parchment base: a character's own pages (her profile and her planner) are a dark card in her element's colours, on every theme. Use that dark element look only for one character's own page or post, never for the Board, the rail or anything else.

## Type

Alegreya Sans, one family (`font-sans`), four weights: 400 for text, 500 for the rail and small labels, 700 for names and buttons, 800 for figures and titles. The files are in `fonts/` (latin).

- Running text in `body`. Page titles in `page-title` after the ✦. Panel headings in `panel-title`. Group headings in `section-label`: small capitals, letter-spaced, in `muted`.
- A widget's name in `widget-name` on its heading plate, its meta in `widget-meta`.
- Figures in `figure` (800, tight, line height 1) with the unit after them in `figure-unit`; in the plate, `plate-figure`, `plate-unit` and `plate-line`.
- Tabular figures (`font-variant-numeric: tabular-nums`) for any number that ticks.
- Never a second family, never a display face: Alegreya Sans at 800 is the display.

## Space, layout, radii, edges

- The Board is a grid of cells `space-cell-height` (96 px) tall and about 171 px wide in the usual window (`space-cell-width`, 168, on the overlay), `space-cell-gap` (12 px) apart. A widget is whole cells, 1 to 8 each way.
- The rail is `rail-w` (150 px) wide; the page has `space-page-top` and `space-page-x` of room beside it.
- A card's or panel's content sits `space-card-y` by `space-card-x` in; a widget's body `space-widget-body-x` in, under its heading plate (`space-widget-head-height`, `space-widget-head-inset` from the card's edge).
- Pages are capped in width: never stretch content across a wide screen; use columns.
- Radii: `radius-12` for cards and widgets, `radius-14` for the plate and its panels, `radius-pill` for buttons, badges and tabs, `radius-10` for tiles inside a card, `radius-8` for rows and fields, `radius-6` for seals.
- Edges: every card has the double edge (`shadow-card`). Only the plate and the panels that drop from it float, with a soft shadow below (`shadow-plate`, `shadow-panel`). Cards never lift, glow or cast a shadow.

## The marks

Guild Board draws its own marks, and each says its value in words beside it.

- **Signs**: {{SIGN_COUNT}} line drawings on a 20 px square, 1.5 px lines with round ends, in the colour of the text around them (`Sign`; the files are in `assets/Signs`).
- **Pips**: diamonds, 10 px squares turned 45°: filled in the gold, outlined when empty, dotted when not known (`Pips`). The commission streak's days are pips: missed hollow, days to come faded, today dotted while it is due.
- **Bars**: 6 px, the gold on its track, cut by notches into days (`Bar`).
- **Seals**: the ✦ and a word in the ready green on its tint, with scooped corners (`Seal`).
- **Rings**: Resin's ring of ten segments, the pity ring with its soft-pity mark (`SegmentRing`); the dial of time passed round a sign, green with a tick when ready (`Dial`).
- **The commission streak**: the commission's four-point `star`, the run ("16 days in a row") and the days as pips, on the plate, at the profile card's foot and as a widget (`StreakBody`, `PlateCell`, `ProfileCard`).
- **The winter** (18 December to 7 January): lights across the top of the page, classic or frost by theme (`WinterLights`), and a snow cap on the plate, the profile card and every widget (`SnowCap`). Never over the game's overlay.
- **The icon**: the four-point star in the pale gold on the rail's navy (`assets/Logos`).

Pictures of the game (characters, weapons, banners, the primogem) are HoYoverse's: they appear in the app only as the player's own data. Never make them part of Guild Board's own marks, and never draw a character.

## Motion

Motion answers a change, plays once and stops.

{{MOTION}}

- A mark appears once: a bar grows from its start, a ring sweeps from the top, pips land one after another with a small overshoot. A value a sync changed glints once with a gold sheen. A panel drops in (`--t-state`), a theme cross-fades (200 ms).
- Nothing loops in the frame but a busy dot or a spinning sync while it works. Anastasya's themes and the winter decorations are the only moving backgrounds; an endless animation moves only `opacity`, `transform`, `translate`, `rotate` or `scale`, on one canvas behind the cards and one in front, at most 40 frames a second.
- Everything stops when the window is hidden, while the game runs, and under reduced motion: then durations are 0, every mark is drawn at its end, and the picture is still complete. Animations made with this system do the same under `prefers-reduced-motion`.

## Do and don't

Do:

- Build from the tokens by name; set the theme once with `data-theme`.
- Put a mark's value beside it in words, and an element's name beside its colour.
- Keep the double edge on cards and one progress gold.
- Use demo values: Traveler, UID 700000001, AR 60, the demo's days and counts.

Don't:

- No flame, no orange, no fire for streaks: the streak's mark is the commission's four-point star with its diamonds.
- No emoji, no exclamation marks, no blue-purple gradients, no glow, no glassmorphism, no coloured left-border cards.
- No new hues: every colour is a token.
- Never the dark character look on the Board or the rail.
- Never a real player's name, UID, picture or data.

## Footage

{{FOOTAGE}}

## Components

{{COMPONENTS}}

The bundle runs on React 18 and reads it from the page (`window.React`, `window.ReactDOM`); its stylesheet holds the app's own classes for the frame, the marks and every widget.

## Not synced

{{NOT_SYNCED}}
