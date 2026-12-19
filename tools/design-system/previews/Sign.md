# Sign

One of Guild Board's own line drawings, on a 20 pixel square, in the colour of the text around it. They stand where the game gives no picture: the widget types, the rail's pages, the plate, the tools.

## Use

- `name`: one of `GuildBoard.signNames` (the list is in `index.d.ts` as `SignName`).
- `className`: added after `sign`. Size a sign with a rule for that class (`width` and `height`); the lines scale with it. Set `stroke-width` only where a sign must read heavier, as the tick on a small badge does (2.6).
- Colour comes from `color`: `w-icon` on a widget's heading plate, `rail-muted` on the rail and `gold` for the current page, `resin` and `fill` in the plate, `ink` elsewhere.

## Do

- Put a sign before the words that name the same thing: a widget's name, a page in the rail, a row.
- Keep the 1.5 line and the round ends; draw new signs in the same hand (20 × 20, about 2 units inside the edge, faint fills at 20%).

## Don't

- Never fill a sign with a colour of its own or put it on a coloured disc to make an "app icon".
- Never use a sign alone as the only way to say something: screen readers skip it, and the words beside it say it.
- No emoji in its place, no flame: the commission streak's sign is the four-point `star`.
