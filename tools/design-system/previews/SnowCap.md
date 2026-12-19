# SnowCap

A snow cap on a card, for the winter season (18 December to 7 January): soft lumps of snow above the card's top edge, wrapping a little over each corner, a few drips below it, a shaded underside and a soft shadow, drawn at the card's own width. It is the app's own component (web/src/sky/SnowCap.tsx).

## Use

- Put it last in a positioned card: it measures that card and sits over its top edge. `WidgetCard`'s `snow`, `Plate`'s `snow` and `ProfileCard`'s `snow` do it for you.
- `seed`: a number, so that no two caps are alike; give each card its own.
- `icicles`: icicles hanging under it, as the app gives the plate (4) and the profile card (2). Widgets have none.
- Its snow is white with a pale blue underside (darker on the dark themes); it takes no theme colour.

## Do

- Cap the plate, the profile card and every widget of a winter scene, each with its own seed.

## Don't

- Never on the overlay over the game, and never outside the season in a post about the app's ordinary days.
- It never moves: falling snow is the window's own canvas, not a component here.
