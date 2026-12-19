# Bar

A meter: a value of a maximum in the progress gold on its track, 6 pixels tall and as wide as its place. Realm currency, a region's achievements, a week cut into days.

## Use

- `value`, `max`: the share filled; `value` is kept between 0 and `max`.
- `notches`: cuts the track into that many parts with thin gaps in the widget's ground (`w-gap`), such as the seven days of a week.
- The place gives the width, and a height when 6 pixels is not right. Write the value as text beside it: the bar is hidden from screen readers.
- Colours: `w-fill` on `w-track`.

## Motion

It grows once from its start when it appears (`--t-enter`, `--ease-out`); under reduced motion it is drawn full at once.

## Don't

- One gold for every progress: never a second fill colour for "good" or "bad" bars.
- No gradients, stripes or glow on the fill.
