import { describe, expect, test } from 'vitest'
import { cardPlace, EDGE, holeOf, unionOf } from './tourview.ts'

const VIEW = { width: 1640, height: 1100 }
const CARD = { width: 360, height: 190 }
const at = (left: number, top: number, width: number, height: number) => ({ left, top, width, height })

describe('the hole', () => {
  test('has 8 pixels of room around the control', () => {
    expect(holeOf(at(100, 200, 80, 30), VIEW)).toEqual(at(92, 192, 96, 46))
  })

  test('takes no part of the rows above and below a row', () => {
    expect(holeOf(at(436, 410, 718, 80), VIEW)).toEqual(at(428, 410, 734, 80))
  })

  test('stays inside the window, however large the control is', () => {
    const hole = holeOf(at(150, 90, 1490, 2400), VIEW)
    expect(hole.left + hole.width).toBeLessThanOrEqual(VIEW.width)
    expect(hole.top + hole.height).toBeLessThanOrEqual(VIEW.height)
  })

  test('takes in every part of a control that has several', () => {
    expect(unionOf([at(0, 100, 150, 38), at(0, 138, 150, 38)])).toEqual(at(0, 100, 150, 76))
    expect(unionOf([])).toBeNull()
  })
})

describe('the card', () => {
  const inside = (place: { left: number; top: number }) => {
    expect(place.left).toBeGreaterThanOrEqual(EDGE)
    expect(place.top).toBeGreaterThanOrEqual(EDGE)
    expect(place.left + CARD.width).toBeLessThanOrEqual(VIEW.width - EDGE)
    expect(place.top + CARD.height).toBeLessThanOrEqual(VIEW.height - EDGE)
  }

  test('goes under a button at the top right, inside the window', () => {
    const place = cardPlace(at(1540, 20, 80, 36), CARD, VIEW)
    expect(place.side).toBe('below')
    inside(place)
  })

  test('goes above where there is no room below', () => {
    const place = cardPlace(at(700, 960, 300, 100), CARD, VIEW)
    expect(place.side).toBe('above')
    inside(place)
  })

  test('goes beside a link of the rail', () => {
    const place = cardPlace(at(0, 300, 150, 76), CARD, VIEW)
    expect(place.side).toBe('right')
    expect(place.left).toBeGreaterThan(150)
    inside(place)
  })

  test('lies over a control that leaves no room on any side, near its foot', () => {
    const place = cardPlace(at(160, 90, 1470, 1004), CARD, VIEW)
    expect(place.side).toBe('over')
    inside(place)
  })

  test('is in the middle where there is nothing to show', () => {
    expect(cardPlace(null, CARD, VIEW)).toEqual({ left: 640, top: 455, side: 'centre' })
  })

  test('stays inside a window smaller than itself needs', () => {
    const place = cardPlace(at(20, 20, 60, 30), CARD, { width: 380, height: 200 })
    expect(place.left).toBeGreaterThanOrEqual(0)
    expect(place.top).toBeGreaterThanOrEqual(0)
  })
})
