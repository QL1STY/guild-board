// Copied from web/src/results/lines.ts by shell/scripts/copy-reader.mjs: do not edit here.
/*
 * Reading lines of the game's type from a picture (the design of 2026-12-22, section 4). A line is cut out at a known place, made
 * the same height whatever the screen's size, and matched as a whole against the shapes of the letters: cutting it into letters
 * first fails where two of them touch. No imports but the picture's type, so that the shell, the page and the phone can all use it.
 */

/** A picture's pixels, four bytes each. Red and blue may stand either way round: only the brightest of the three is read. */
export interface Pixels {
  width: number
  height: number
  data: ArrayLike<number>
}

/** Where the map's 1600 × 900 design lies in the picture. */
export interface Place {
  scale: number
  x: number
  y: number
}

/** A place in the map's design, and the size of the type in it. */
export interface Box {
  x: number
  y: number
  w: number
  h: number
  size: number
}

/** A cut-out line: `rows` × `cols`, 0 for the ground and 1 for the brightest ink, column by column. */
export interface Line {
  cols: number
  ink: Float32Array
}

/** A letter's shape, as wide as it is, in the lines' height. */
export interface Shape {
  cols: number
  ink: Float32Array
}
export type Shapes = Record<string, Shape>

/** Type is brought to this many pixels, in a line this many rows high. */
export const TYPE = 26
export const ROWS = 38
/** How far each letter moves the next one, in hundredths of the type's size (the map's own table, by which it lays its pages). */
const ADVANCE: Record<string, number> = {
  ' ': 30, A: 67, B: 70, C: 73, D: 78, E: 64, F: 59, G: 78, H: 79, I: 39, J: 36, K: 73, L: 60, M: 97, N: 83, O: 81,
  P: 68, Q: 81, R: 73, S: 61, T: 69, U: 82, V: 78, W: 105, X: 73, Y: 68, Z: 67, a: 57, b: 63, c: 59, d: 64, e: 59, f: 52,
  g: 61, h: 62, i: 34, j: 34, k: 64, l: 37, m: 93, n: 64, o: 63, p: 64, q: 65, r: 52, s: 53, t: 46, u: 66, v: 61, w: 90,
  x: 60, y: 62, z: 55, '\uFB00': 104, '\uFB01': 86, '\uFB02': 89,
}
/** The letters of a text as the game draws them: ff, fi and fl are one sign each. */
export const signs = (text: string): string[] =>
  [...text.replaceAll(' ', '').replaceAll('ff', '\uFB00').replaceAll('fi', '\uFB01').replaceAll('fl', '\uFB02')]
const PER_LETTER = 1.2 // what laying a letter costs, so that two thin ones do not stand for a wide one
const BLANK = 0.02 // and an empty column

/** For each of `count` steps of `step` pixels from `from`: which pixels it covers and how much of each (a triangle, as wide as a step). */
function weights(from: number, step: number, count: number, limit: number): { first: number; share: number[] }[] {
  const reach = Math.max(1, step)
  return Array.from({ length: count }, (_, i) => {
    const middle = from + (i + 0.5) * step - 0.5
    const first = Math.ceil(middle - reach)
    const share: number[] = []
    for (let at = first; at <= middle + reach; at += 1) share.push(at < 0 || at >= limit ? 0 : 1 - Math.abs(at - middle) / reach)
    const sum = share.reduce((a, b) => a + b, 0) || 1
    return { first, share: share.map((v) => v / sum) }
  })
}

/** The line in `box`, or null where nothing stands out from the ground. */
export function cutLine(picture: Pixels, place: Place, box: Box): Line | null {
  const step = box.size / TYPE * place.scale // screen pixels for one of the line's
  const cols = Math.max(1, Math.round((box.w * place.scale) / step))
  const across = weights(place.x + box.x * place.scale, step, cols, picture.width)
  const down = weights(place.y + (box.y + box.h / 2) * place.scale - (ROWS / 2) * step, step, ROWS, picture.height)
  const top = down[0].first
  const bottom = down[ROWS - 1].first + down[ROWS - 1].share.length
  const rows = new Map<number, Float32Array>()
  for (let y = Math.max(0, top); y < Math.min(picture.height, bottom); y += 1) {
    const row = new Float32Array(cols)
    for (let c = 0; c < cols; c += 1) {
      const { first, share } = across[c]
      let sum = 0
      for (let k = 0; k < share.length; k += 1) {
        if (share[k] === 0) continue
        const at = (y * picture.width + first + k) * 4
        sum += share[k] * Math.max(picture.data[at], picture.data[at + 1], picture.data[at + 2])
      }
      row[c] = sum
    }
    rows.set(y, row)
  }
  const ink = new Float32Array(cols * ROWS)
  for (let r = 0; r < ROWS; r += 1) {
    const { first, share } = down[r]
    for (let k = 0; k < share.length; k += 1) {
      const row = rows.get(first + k)
      if (row === undefined || share[k] === 0) continue
      for (let c = 0; c < cols; c += 1) ink[c * ROWS + r] += share[k] * row[c]
    }
  }
  const sorted = Float32Array.from(ink).sort()
  const ground = sorted[Math.floor(sorted.length * 0.3)]
  const bright = sorted[Math.floor(sorted.length * 0.998)]
  if (bright - ground < 24) return null
  for (let i = 0; i < ink.length; i += 1) ink[i] = Math.min(1, Math.max(0, (ink[i] - ground) / (bright - ground)))
  return { cols, ink }
}

/** The runs of columns with ink in them, from one to the next empty column. */
export function runs(line: Line, level = 0.3): [number, number][] {
  const found: [number, number][] = []
  let from = -1
  for (let c = 0; c <= line.cols; c += 1) {
    let most = 0
    if (c < line.cols) for (let r = 0; r < ROWS; r += 1) most = Math.max(most, line.ink[c * ROWS + r])
    if (most > level && from < 0) from = c
    if (most <= level && from >= 0) {
      found.push([from, c])
      from = -1
    }
  }
  return found
}

export const part = (line: Line, from: number, to: number): Line => ({
  cols: to - from, ink: line.ink.slice(Math.max(0, from) * ROWS, to * ROWS),
})

/** What stands after the line's last wide gap: a value without the label before it. */
export function lastWord(line: Line, gap: number): Line {
  const found = runs(line)
  let from = 0
  for (let i = 1; i < found.length; i += 1) if (found[i][0] - found[i - 1][1] >= gap) from = found[i][0] - 2
  return from > 0 ? part(line, from, line.cols) : line
}

/** The line with empty columns on both sides, so that a letter at its edge can be laid whole. */
function padded(line: Line, by = 3): Line {
  const ink = new Float32Array((line.cols + 2 * by) * ROWS)
  ink.set(line.ink, by * ROWS)
  return { cols: line.cols + 2 * by, ink }
}

/** What a letter costs at each column: the difference of its shape from what stands there. */
function costs(line: Line, shape: Shape): Float32Array {
  const out = new Float32Array(Math.max(0, line.cols - shape.cols + 1))
  const size = shape.cols * ROWS
  for (let c = 0; c < out.length; c += 1) {
    let sum = 0
    for (let i = 0, at = c * ROWS; i < size; i += 1, at += 1) {
      const d = line.ink[at] - shape.ink[i]
      sum += d * d
    }
    out[c] = sum
  }
  return out
}

function blanks(line: Line): Float32Array {
  const out = new Float32Array(line.cols)
  for (let c = 0; c < line.cols; c += 1) {
    let sum = 0
    for (let r = 0; r < ROWS; r += 1) sum += line.ink[c * ROWS + r] ** 2
    out[c] = sum + BLANK
  }
  return out
}

/** The letters of `alphabet` that the line is most like, laid side by side, and what they differ from it by, a letter. */
export function readLine(line: Line, shapes: Shapes, alphabet: string): { text: string; cost: number } {
  const wide = padded(line)
  const blank = blanks(wide)
  const letters = [...alphabet].filter((letter) => letter in shapes).map((letter) => ({ letter, cols: shapes[letter].cols, cost: costs(wide, shapes[letter]) }))
  const best = new Float64Array(wide.cols + 1).fill(Infinity)
  const back: { from: number; letter: string }[] = []
  best[0] = 0
  const reach = (to: number, value: number, from: number, letter: string) => {
    if (value < best[to]) {
      best[to] = value
      back[to] = { from, letter }
    }
  }
  for (let c = 0; c < wide.cols; c += 1) {
    if (best[c] === Infinity) continue
    reach(c + 1, best[c] + blank[c], c, '')
    for (const { letter, cols, cost } of letters) {
      if (c + cols > wide.cols) continue
      reach(c + cols - 1, best[c] + cost[c] + PER_LETTER, c, letter) // neighbours may share a column
    }
  }
  let text = ''
  for (let at = wide.cols; at > 0; at = back[at].from) text = back[at].letter + text
  return { text, cost: best[wide.cols] / Math.max(1, text.length) }
}

/** How wide `text` stands, in the line's columns, by the map's table. */
export const widthOf = (text: string): number => ([...text].reduce((sum, letter) => sum + (ADVANCE[letter] ?? 60), 0) * TYPE) / 100

/** A letter with no shape costs this, which is more than a letter that is there ever does. */
const UNKNOWN = 14
/** And one that is known never costs more than this: a shape learnt from a few touching letters is not always true. */
const AT_WORST = 32
/** How many columns two letters may share: the game draws pairs such as Ka and Ye close together. */
const CLOSE = 4

/**
 * What it costs to say that the line is `text`, a letter: infinite where the text would be clearly wider or narrower than the
 * line. Spaces are blanks. A letter whose shape is not known costs a little and has to have its right width.
 */
export function likeness(line: Line, shapes: Shapes, text: string, known: Map<string, Float32Array> = new Map()): number {
  const wide = padded(line)
  const found = runs(wide)
  if (found.length === 0) return Infinity
  const inked = found[found.length - 1][1] - found[0][0]
  const due = widthOf(text)
  if (Math.abs(inked - due) > 5 + due * 0.05) return Infinity
  const blank = blanks(wide)
  const letters = signs(text)
  let now = new Float64Array(wide.cols + 1).fill(Infinity)
  now[0] = 0
  const settle = (row: Float64Array) => {
    for (let c = 0; c < wide.cols; c += 1) row[c + 1] = Math.min(row[c + 1], row[c] + blank[c])
  }
  settle(now)
  for (const letter of letters) {
    const next = new Float64Array(wide.cols + 1).fill(Infinity)
    const shape = shapes[letter]
    if (shape === undefined) {
      const w = Math.round(widthOf(letter))
      for (let c = 0; c + w <= wide.cols; c += 1) next[c + w] = Math.min(next[c + w], now[c] + UNKNOWN)
    } else {
      let cost = known.get(letter)
      if (cost === undefined) {
        cost = costs(wide, shape)
        known.set(letter, cost)
      }
      for (let c = 0; c < cost.length; c += 1) {
        const paid = now[c] + Math.min(cost[c], AT_WORST)
        if (paid === Infinity) continue
        for (let shared = 1; shared <= CLOSE && shared < shape.cols; shared += 1) next[c + shape.cols - shared] = Math.min(next[c + shape.cols - shared], paid)
      }
    }
    settle(next)
    now = next
  }
  return now[wide.cols] / Math.max(1, letters.length)
}

/** Of `texts`, the one the line is most like, what it costs, and by how much it is better than the next. */
export function mostLike(line: Line, shapes: Shapes, texts: readonly string[]): { text: string; cost: number; lead: number } {
  const known = new Map<string, Float32Array>()
  const ranked = texts.map((text) => ({ text, cost: likeness(line, shapes, text, known) })).sort((a, b) => a.cost - b.cost)
  return { ...ranked[0], lead: (ranked[1]?.cost ?? Infinity) - ranked[0].cost }
}
