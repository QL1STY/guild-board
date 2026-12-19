# SegmentRing

Resin's ring: the whole circle is the maximum, cut every `segment` by a small gap in the widget's ground, and the value is filled clockwise from the top in the progress gold. Also the pity ring of the Pulls page, with a mark where soft pity starts.

## Use

- `value`, `max`: the share filled. `segment`: the size of one part (20 for Resin's 200, ten parts); 0 for no gaps.
- `mark`: a short dash across the ring at that point of the maximum, in `w-pity-mark`.
- `children`: sit in the middle, centred, in a box measured in `cqi` (a share of the ring's own width): a sign, the figure, "of 200".
- The ring is as wide as its place and square. It is hidden from screen readers: write the value as text inside or beside it.
- Colours: `w-fill` on `w-track`, gaps in `w-gap`.

## Motion

It sweeps once from the top when it appears (`--t-enter`); under reduced motion it is drawn at once.

## Don't

- No second colour for a full ring: a full Resin says so with a Seal ("Full"), not a red or green ring.
