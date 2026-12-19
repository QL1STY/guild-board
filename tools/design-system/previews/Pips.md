# Pips

A few steps counted in diamonds: the filled ones in the progress gold, the rest outlined, all dotted when the number is not known yet. Commissions (3 of 4), boss discounts, the days of a streak.

## Use

- `total`, `filled`: whole numbers; `filled` is kept between 0 and `total`.
- `unknown`: dots every outline, for a count not read since its reset.
- `label`: what a screen reader hears for the whole row, such as "3 of 4 done". Always also write the count as text beside the pips.
- Colours are the widget roles: `w-fill` filled, `w-outline` empty. On a dark ground set the roles again (as the overlay's dark panel does) rather than recolouring the pips.

## Motion

Each filled diamond lands once with a small overshoot (`--t-state`, `--ease-stamp`), one after another (`--stagger`). Under reduced motion they are drawn at once.

## Don't

- Not for more than about fourteen steps: use a Bar.
- Never round dots, stars or flames in their place: the diamond is Guild Board's own mark.
