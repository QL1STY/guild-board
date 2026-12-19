# Dial

A ring of the time passed round a sign or a picture: the share of the wait in the progress gold, and, when the thing is ready, the ring full and green with a tick badge. Timers, the Parametric Transformer, a character's face on an expedition.

## Use

- `progress`: 0 to 1, or `null` for an empty track (no start time known).
- `ready`: full and green with the tick, whatever `progress` says.
- `size`: a CSS length, 36 px without it; the ring's line follows the size (5.5% of it, 3 to 9 px).
- `children`: a `Sign` (drawn in `w-icon` at 58% of the art) or a picture.
- It is hidden from screen readers: the time is the text beside it.
- Colours: `w-fill` on `w-track`, `w-done` when ready, the art on `w-plate`.

## Motion

It sweeps once when it appears, and once more when it turns ready on the screen, then holds still. Under reduced motion it is drawn at once.

## Don't

- Never a countdown that spins or pulses: a dial moves only when its time does.
