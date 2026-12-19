# PlateCell

One cell of the plate in the top right, as the app draws it: Resin, the primogems, the commission streak, and at the plate's right end the sync part with its round Sync button. Put the cells in a `Plate`, which draws the parchment, the inner frame, the thin rules between cells and, with `snow`, its snow cap with four icicles.

A presentational copy of the app's `Plate` (web/src/frame/Plate.tsx) and the streak's cell (web/src/streak/StreakPanel.tsx), with their classes (`gb-plate`, `gb-plate-cell`, `gb-plate-resin`, `gb-plate-streak`, `gb-two`, `gb-plate-sync`), on demo values, without their panels.

## Use

- `kind: 'resin'`, `value`, `max`, `sub`: "148", "200", "full in 6 h 24 min" (or "Full"). Resin's moon in Resin's blue.
- `kind: 'primogems'`, `value`, `sub`: "12,340", "77 pulls saved". The gem in the progress gold; the cell is a link to Pulls.
- `kind: 'streak'`, `streak`, `now`: the run and its line ("commissions in a row", "commissions due · 17 h left", "Saturday missed · restore it"); amber while today is due or a restore is offered. `GuildBoard.demoStreaks` has the demo's answers.
- `kind: 'sync'`, `state`, `sub`, `dot`, `ring`: "Synced" · "4 min ago" with the `green` dot, "Syncing…" · "reading HoYoLAB" with the `busy` one (the Sync button spins, its ring empty), "Not connected" with `grey`; `ring` is the wait before the next manual sync (1 full). With `action` the part turns amber (`warn-soft`, `warn-line`) and the action takes the button's place: "Log in needed" · "Log in", "Check needed" · "Verify", "Syncing paused" · "Resume".
- Figures in `plate-figure`, units in `plate-unit`, lines in `plate-line`.

## Do

- Keep the plate's order: Resin, the primogems, the streak, then the sync part last, at the right edge.
- Write the lines in the plate's words, lowercase: "full in 6 h 24 min", "next try at 02:45".

## Don't

- Never red for a problem: the amber part says it, with one action.
- No more than these four cells.
