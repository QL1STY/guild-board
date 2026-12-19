# WidgetCard

A widget's frame on the Board: the card with its inner hairline, the heading plate with the widget's sign, its name and a short meta, and a body that lays itself out by the widget's size. Every card on the Board and the overlay is one.

A presentational copy of the app's `WidgetFrame` (web/src/pages/Arrangement.tsx): the same markup and classes (`gb-panel w`, `w-head`, `w-name`, `w-meta`, `w-body w-scroll`), without the Board's editing, data and panels.

## Use

- `sign`, `title`: the widget's sign and name ("Resin", "Daily notes", "Commission streak").
- `meta`: a few words at the right of the heading, in `w-muted`: when it was read ("read 10:02"), a count ("3 of 4 back"), "longest 20 days".
- `w`, `h`: its size in cells, as on the Board (1 to 8 each): 171 by 96 pixels a cell in the usual window, 12 pixels apart. `cellWidth` sets another column width (168 on the overlay).
- `snow`: a seed number, for the winter's snow cap on the card, as the Board draws one on each widget in the season. Give each card its own seed.
- `children`: the body. The frame is a size container, so the body can choose its layout with container queries, as the app's widgets do; bundle.css holds every widget's own classes (`resin`, `daily`, `dn`, …).

## Do

- Draw everything inside with the `w-` colour roles only (`w-ink`, `w-fill`, `w-muted`…), never a theme colour by name: the overlay sets the roles again over the game.
- Put the widget's one strong figure in `figure` type, its unit in `figure-unit`.
- Lay widgets out on the grid: whole cells, 12 pixel gaps.

## Don't

- No drop shadow, no lift on hover, no coloured left border: the card's edge is the border and the inner hairline (`shadow-card`).
- No scrollbars: a body that is too tall fades out at its foot (`w-scroll`).
