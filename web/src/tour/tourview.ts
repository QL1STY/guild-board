/* Where the tour's light and its card stand: numbers alone, in the window's own pixels. */

export type Rect = { left: number; top: number; width: number; height: number }
export type Size = { width: number; height: number }
export type Side = 'below' | 'above' | 'right' | 'left' | 'over' | 'centre'

/** The card never comes nearer to the window's edge than this, nor to the hole than GAP. */
export const EDGE = 16
const GAP = 14
/** The hole's room around the control, and how near the window's edge it may come. */
const PAD = 8
const HOLE_EDGE = 6
/** A control that ends this far from the window's left edge is the rail's: its card goes beside it. */
const RAIL = 0.25

const between = (value: number, low: number, high: number) => Math.max(low, Math.min(value, Math.max(low, high)))

/** The smallest place around all of `rects`, or null where there is none. */
export function unionOf(rects: readonly Rect[]): Rect | null {
  if (rects.length === 0) return null
  const left = Math.min(...rects.map((one) => one.left))
  const top = Math.min(...rects.map((one) => one.top))
  const right = Math.max(...rects.map((one) => one.left + one.width))
  const bottom = Math.max(...rects.map((one) => one.top + one.height))
  return { left, top, width: right - left, height: bottom - top }
}

/**
 * The hole over a control: a little larger than it, and never past the window's edge. A row of a list has room of its own above and
 * below, and another row right after it, so it gets none there.
 */
export function holeOf(rect: Rect, view: Size, pad = PAD): Rect {
  const row = rect.width > 400 && rect.height < 320
  const left = Math.max(HOLE_EDGE, rect.left - pad)
  const top = Math.max(HOLE_EDGE, rect.top - (row ? 0 : pad))
  const right = Math.min(view.width - HOLE_EDGE, rect.left + rect.width + pad)
  const bottom = Math.min(view.height - HOLE_EDGE, rect.top + rect.height + (row ? 0 : pad))
  return { left, top, width: Math.max(0, right - left), height: Math.max(0, bottom - top) }
}

/** Where the card stands: on the first side of the hole with room for it, over the hole's foot where none has, in the middle without a hole. */
export function cardPlace(hole: Rect | null, card: Size, view: Size): { left: number; top: number; side: Side } {
  const inside = (left: number, top: number, side: Side) => ({
    left: Math.round(between(left, EDGE, view.width - card.width - EDGE)), top: Math.round(between(top, EDGE, view.height - card.height - EDGE)), side,
  })
  if (hole === null) return inside((view.width - card.width) / 2, (view.height - card.height) / 2, 'centre')
  const right = hole.left + hole.width
  const bottom = hole.top + hole.height
  const across = hole.left + (hole.width - card.width) / 2
  const down = hole.top + (hole.height - card.height) / 2
  const sides: Record<'below' | 'above' | 'right' | 'left', () => ReturnType<typeof inside> | null> = {
    below: () => (bottom + GAP + card.height + EDGE <= view.height ? inside(across, bottom + GAP, 'below') : null),
    above: () => (hole.top - GAP - card.height >= EDGE ? inside(across, hole.top - GAP - card.height, 'above') : null),
    right: () => (right + GAP + card.width + EDGE <= view.width ? inside(right + GAP, down, 'right') : null),
    left: () => (hole.left - GAP - card.width >= EDGE ? inside(hole.left - GAP - card.width, down, 'left') : null),
  }
  const order = right < view.width * RAIL ? (['right', 'below', 'above', 'left'] as const) : (['below', 'above', 'left', 'right'] as const)
  for (const side of order) {
    const place = sides[side]()
    if (place !== null) return place
  }
  return inside(across, bottom - card.height - 3 * EDGE, 'over')
}
