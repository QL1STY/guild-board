# StreakBody

The commission streak as the Board's widget draws it: days in a row with the daily commissions done, today's seal, last week and this week as diamonds, and, when a day was missed, the Restore line. It is the app's own component (web/src/streak/StreakBody.tsx).

## Use

- `streak`: the core's streak answer. `GuildBoard.demoStreaks` has four on the demo's day (`GuildBoard.demoNow`, Sunday 20 December 2026): `done` (16 days, today done), `due` (15 days, 1 of 4 today), `broken` (Saturday missed, a restore offered) and `restored` (Saturday restored, the month's restore used).
- `layout`: `full` from two cells tall (the count large, the seal, two weeks, the Restore line), `row` at one cell (the count and today's state in one line, this week under it).
- `now`: the core's time, as a Date: the words that count down ("resets in 5 h 12 min", "15 h left") are worked out from it.
- `onRestore`: shows the Restore button while a restore is offered. Leave it out where a restore could not be undone (the overlay).
- In a widget, put it in `<div class="sk-widget">` inside a `WidgetCard` (2 × 1, 2 × 2 or 3 × 2, sign `star`, meta "longest 20 days"): that wrapper sizes everything in units of the widget.

## Do

- Write the streak's words as the app does: "16 days in a row", "Done today", "Saturday was missed", "1 restore left in December", "Next restore on 1 January", "Saturday restored".
- Missed days hollow, days to come faded, today dotted while it is due, a restored day filled with a ring: the diamonds say it, with the words beside them.

## Don't

- No flame, no fire, no orange: the streak's mark is the commission's four-point star with its diamonds.
- One restore a month, for a single missed day within the six before today: never draw a second Restore.
