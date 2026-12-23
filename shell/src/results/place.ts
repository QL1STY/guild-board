// Copied from web/src/results/place.ts by shell/scripts/copy-reader.mjs: do not edit here.
/*
 * Finding the map's Report page in a picture (the design of 2026-12-22, section 4). The page is one rounded frame, a thin
 * light line on night blue, 1558 wide and 858 high from line to line in the map's 1600 × 900 design. Two upright lines and two
 * level ones in just that proportion are the page, whatever the screen's size and wherever the game's window stands.
 */
import type { Pixels, Place } from './lines.js'

const LEFT = 21
const RIGHT = 1579
const TOP = 21
const BOTTOM = 879

/** The brightest of a pixel's three colours. */
function light(picture: Pixels, x: number, y: number): number {
  const at = (y * picture.width + x) * 4
  return Math.max(picture.data[at], picture.data[at + 1], picture.data[at + 2])
}

const STANDS_OUT = 16 // how much lighter the line is than what lies on both sides of it
const DARK = 80 // which is dark

/** The middles of the lines, among `length` rows or columns, that stand out in at least `share` of the `across` places looked at. */
function lines(length: number, across: number[], lightAt: (along: number, across: number) => number, share: number): number[] {
  const counts = new Float32Array(length)
  for (let i = 3; i < length - 3; i += 1) {
    let count = 0
    for (const j of across) {
      const sides = Math.max(lightAt(i - 3, j), lightAt(i + 3, j))
      if (sides < DARK && lightAt(i, j) - sides > STANDS_OUT) count += 1
    }
    counts[i] = count / across.length
  }
  const found: number[] = []
  for (let i = 3; i < length - 3; i += 1) {
    if (counts[i] < share) continue
    let sum = 0
    let mass = 0
    while (counts[i] >= share * 0.6) {
      sum += counts[i] * i
      mass += counts[i]
      i += 1
    }
    found.push(sum / mass)
  }
  return found
}

const steps = (from: number, to: number, count: number) =>
  Array.from({ length: count }, (_, i) => Math.round(from + ((i + 0.5) * (to - from)) / count))

/** Where the Report page stands in the picture, or null when it is not there. */
export function findReport(picture: Pixels): Place | null {
  const upright = lines(picture.width, steps(0, picture.height, 160), (x, y) => light(picture, x, y), 0.25)
  for (let a = 0; a < upright.length; a += 1) {
    for (let b = upright.length - 1; b > a; b -= 1) {
      const scale = (upright[b] - upright[a]) / (RIGHT - LEFT)
      if (scale < 0.5) break
      const across = steps(upright[a] + 40 * scale, upright[b] - 40 * scale, 160)
      const level = lines(picture.height, across, (y, x) => light(picture, x, y), 0.5)
      for (const top of level) {
        const bottom = level.find((y) => Math.abs(y - top - (BOTTOM - TOP) * scale) < 4 * scale)
        if (bottom !== undefined) return { scale, x: upright[a] + 0.5 - LEFT * scale, y: (top + bottom + 1) / 2 - ((TOP + BOTTOM) / 2) * scale }
      }
    }
  }
  return null
}
