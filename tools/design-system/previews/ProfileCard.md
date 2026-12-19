# ProfileCard

The card at the top of the rail: the player's picture in a gold ring with the Adventure Rank on a tab at its foot, the name, and the UID with the server; at its foot, when it is on, the commission streak. With no account it says "Not logged in".

A presentational copy of the app's `ProfileCard` (web/src/frame/ProfileCard.tsx) and the streak's foot (web/src/streak/StreakFoot.tsx), with their classes (`gb-who-card`, `gb-who`, `gb-ava`, `gb-ar`, `gb-who-foot`), without the card's panel. No picture is drawn: the person's sign stands in the ring, as in the app when HoYoLAB gives none.

## Use

- `name`, `line`, `ar`: demo values only, "Traveler", "UID 700000001 · Europe", "AR 60". `ar` null hides the tab; an empty `line` hides the line.
- `streak`, `now`: the streak at the card's foot: the star, "16 days in a row", the last seven days as diamonds, the time left while today is due, and the missed day with a small Restore while one is offered. `GuildBoard.demoStreaks` has the demo's answers.
- `snow`: the winter's snow cap with two icicles.
- `rail`: true (the default) stands the card on a piece of the rail (`rail`, `rail-text`), 150 pixels wide (`rail-w`), as in the window. False gives the card alone, for a rail of your own.

## Do

- Show it on the rail's navy, never on parchment: its ink is `rail-text` and `rail-muted`.

## Don't

- Never a real player's name, UID or picture: Traveler and 700000001 are the demo's.
- No other picture in the ring than the game's own profile picture or the sign.
