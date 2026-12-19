# ThemeSwatch

A theme's tile from the theme picker: a tiny Board drawn with that theme's own colours (the rail, a heading bar, two cards with a progress bar, a wide card), the theme's name and its two words. The chosen one is ringed in the progress gold with a tick.

A presentational copy of the picker's tile (web/src/pages/ThemePicker.tsx), with its classes (`tp-tile`, `tp-mini`, `tp-board`).

## Use

- `theme`: a theme's id, as `data-theme` takes it; `GuildBoard.themes` lists them all with their names, two words and whether they are dark.
- `chosen`: the ring and the tick.
- The tiny Board carries `data-theme`, so it shows its theme whatever the page around it wears; the name and the words are in the page's own theme.

## Do

- Use it to show the themes side by side, or to say which theme a picture was taken in.

## Don't

- Never mix two themes' colours in one design: a design wears one theme, set once with `data-theme` on its root.
