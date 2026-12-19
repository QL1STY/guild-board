import { DARK_THEME_NAMES, MOVING_THEMES, type ThemeName } from '../theme.ts'

/*
 * The sky and the winter decorations (the winter design, sections 8.1, 9 and 10): what they draw, worked out without the page,
 * so that it can be tested. The geometry is the accepted mockup's (2026-12-17-winter-mockups, mockup.js: lights(), capSvg(),
 * seeded() and the canvas's frame()); SkyLayer, WinterLights and SnowCap draw it.
 */

/** Where the winter snow falls (the setting `winter_snow`). */
export type SnowPlace = 'behind' | 'front' | 'off'

/** Whether a day is in the winter season, 18 December to 7 January (the winter design, section 9), by its own date. */
export function inSeason(day: Date): boolean {
  const month = day.getMonth()
  const date = day.getDate()
  return (month === 11 && date >= 18) || (month === 0 && date <= 7)
}

/** The lights' colours: gold, red, green and blue on the warm themes. */
export const CLASSIC: readonly string[] = ['#FFC24D', '#E8413C', '#2FB36A', '#3E9BF0']
/** Warm white, ice, lavender and sky, on Anastasya's two, Mist and Mondstadt. */
export const FROST: readonly string[] = ['#FFF1CF', '#BFE3FF', '#D3CBF8', '#9CCBF5']
/** Snezhnaya's two: the frost colours with crimson in third place. */
export const SNEZHNAYA: readonly string[] = ['#FFF1CF', '#BFE3FF', '#E0505E', '#9CCBF5']

/** The lights' colours on a theme, in the order the bulbs take them. */
export function winterPalette(theme: ThemeName): string[] {
  if (theme === 'snezhnaya' || theme === 'snezhnaya-night') return [...SNEZHNAYA]
  if (theme === 'anastasya' || theme === 'anastasya-night' || theme === 'mist' || theme === 'mondstadt') return [...FROST]
  return [...CLASSIC]
}

/** A number of a path, to a tenth of a pixel, with no trailing zero. */
function fmt(value: number): string {
  return String(Math.round(value * 10) / 10)
}

/** The mockup's random numbers from a seed, from 0 up to 1: the same seed gives the same numbers. */
export function seeded(seed: number): () => number {
  let state = Math.imul(seed, 2654435761) >>> 0 || 1
  return () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0
    return state / 4294967296
  }
}

/** A seed from a name, such as a widget's id, so that its cap is the same each time it is drawn and not like another's. */
export function seedOf(text: string): number {
  let hash = 2166136261
  for (let index = 0; index < text.length; index += 1) hash = Math.imul(hash ^ text.charCodeAt(index), 16777619)
  return (hash >>> 0) % 100_000
}

/** The width of a cap's picture: the card's own width and 5 pixels past each side, as the cap wraps over its corners. */
export function capBox(width: number): number {
  return Math.round(width + 10)
}

/** The height of a cap's picture: it rises 12 pixels above the card's top edge and hangs its drips under it. */
export const CAP_HEIGHT = 30

/**
 * A snow cap for a card of `width` pixels (the mockup's capSvg): soft lumps along the top, wrapping a little over each corner,
 * drips under the edge, the shaded underside (the snow 1.9 pixels lower) and `icicles` icicles. Its picture is capBox(width)
 * by CAP_HEIGHT pixels, laid 12 pixels above the card and 5 to the left of it.
 */
export function capPath(width: number, seed: number, icicles: number): { snow: string; under: string; ice: string[] } {
  const r = seeded(seed)
  const W = capBox(width)
  const y0 = 12
  const pts: [number, number][] = [[3, y0 + 1]]
  for (let x = 8; x < W - 9; x += 13 + r() * 19) pts.push([x, y0 - (3.5 + r() * 5.5 + (r() < 0.22 ? 3 : 0))])
  pts.push([W - 8, y0 - 3.5], [W - 3, y0 + 1])
  // Each curve as [x, y] pairs: the lumps through the midpoints of their points, the right corner, the drips back along
  // the edge and the left corner.
  const curves: number[][] = []
  for (let index = 1; index < pts.length - 1; index += 1) {
    const [x, y] = pts[index]
    const [nx, ny] = pts[index + 1]
    curves.push([x, y, (x + nx) / 2, (y + ny) / 2])
  }
  curves.push([W, y0 + 2, W - 5, y0 + 4])
  let x = W - 5
  while (x > 9) {
    const next = Math.max(5, x - (10 + r() * 16))
    const drop = r() < 0.25 ? 3 + r() * 3.5 : 0.8 + r() * 1.4
    curves.push([(x + next) / 2, y0 + 2 + drop, next, y0 + 2.2])
    x = next
  }
  curves.push([0, y0 + 3, 3, y0 + 1])
  const path = (dy: number) =>
    `M${fmt(pts[0][0])} ${fmt(pts[0][1] + dy)}` +
    curves.map(([cx, cy, ex, ey]) => ` Q${fmt(cx)} ${fmt(cy + dy)} ${fmt(ex)} ${fmt(ey + dy)}`).join('') +
    'Z'
  const ice: string[] = []
  for (let index = 0; index < icicles; index += 1) {
    const ix = 22 + r() * (W - 44)
    const length = 5 + r() * 7
    ice.push(
      `M${fmt(ix - 2.2)} ${fmt(y0 + 2.5)}Q${fmt(ix)} ${fmt(y0 + 3.5)} ${fmt(ix + 2.2)} ${fmt(y0 + 2.5)}L${fmt(ix)} ${fmt(y0 + 2.5 + length)}Z`,
    )
  }
  return { snow: path(0), under: path(1.9), ice }
}

/** A bulb of the lights: where it hangs, its tilt, which colour of the palette, and which of LIGHT_RHYTHMS it breathes in. */
export type Bulb = { x: number; y: number; tilt: number; colour: number; rhythm: number }

/**
 * The rhythms the bulbs breathe in, each a length and a start (seconds), from the mockup's range of 2.9 to 4.1 seconds. The
 * bulbs of one rhythm are drawn together and their glow breathes as one layer, which the compositor fades alone (the bulbs'
 * own shapes in SVG would be painted again at every frame); bulbs side by side are never of the same rhythm.
 */
export const LIGHT_RHYTHMS: readonly { duration: number; delay: number }[] = [
  { duration: 3.4, delay: 0 },
  { duration: 2.9, delay: -1.3 },
  { duration: 3.8, delay: -2.6 },
  { duration: 3.1, delay: -0.7 },
  { duration: 4.1, delay: -1.9 },
]

/** The cable's highest points, at its hooks, and how far it sags between two. */
export const CABLE_TOP = 3
const SAG = 19

/**
 * The lights across a width (the mockup's lights()): a cable draped from hook to hook, a span about every 170 pixels and at
 * least three, with four bulbs hanging under each span, taking `colours` colours in turn.
 */
export function lightsLayout(width: number, colours: number): { cable: string; hooks: number[]; bulbs: Bulb[] } {
  const spans = Math.max(3, Math.round(width / 170))
  const S = width / spans
  const low = CABLE_TOP + SAG * 1.33
  const point = (x0: number, t: number): [number, number] => {
    const u = 1 - t
    const xs = [x0, x0 + S * 0.25, x0 + S * 0.75, x0 + S]
    const ys = [CABLE_TOP, low, low, CABLE_TOP]
    const at = (p: number[]) => u * u * u * p[0] + 3 * u * u * t * p[1] + 3 * u * t * t * p[2] + t * t * t * p[3]
    return [at(xs), at(ys)]
  }
  let cable = `M0 ${CABLE_TOP}`
  const hooks: number[] = []
  const bulbs: Bulb[] = []
  let k = 0
  for (let index = 0; index < spans; index += 1) {
    const x0 = index * S
    cable += ` C${fmt(x0 + S * 0.25)} ${fmt(low)} ${fmt(x0 + S * 0.75)} ${fmt(low)} ${fmt(x0 + S)} ${CABLE_TOP}`
    hooks.push(Math.round(x0 * 10) / 10)
    for (const t of [0.15, 0.38, 0.62, 0.85]) {
      const [x, y] = point(x0, t)
      bulbs.push({
        x: Math.round(x * 10) / 10,
        y: Math.round(y * 10) / 10,
        tilt: Math.round(Math.sin(k * 2.7) * 70) / 10,
        colour: k % colours,
        rhythm: k % LIGHT_RHYTHMS.length,
      })
      k += 1
    }
  }
  hooks.push(width)
  return { cable, hooks, bulbs }
}

/**
 * What the window's two canvases and the veil draw (the winter design, sections 8.1, 9 and 10): Anastasya's crystals and veil
 * behind the cards on her two themes; in the season with the decorations on, snow behind the cards (the default), or small
 * snow in front of them with a fainter fall behind, or none. `backSnow` and `frontSnow` are the flakes' opacity.
 */
export type SkyPlan = {
  back: boolean
  front: boolean
  veil: boolean
  crystals: boolean
  backSnow: number | null
  frontSnow: number | null
}

export function skyPlan({ theme, winter, snow }: { theme: ThemeName; winter: boolean; snow: SnowPlace }): SkyPlan {
  const moving = MOVING_THEMES.includes(theme)
  const backSnow = !winter ? null : snow === 'behind' ? 0.8 : snow === 'front' ? 0.55 : null
  const frontSnow = winter && snow === 'front' ? 0.7 : null
  return { back: moving || backSnow !== null, front: frontSnow !== null, veil: moving, crystals: moving, backSnow, frontSnow }
}

/**
 * The classes `<html>` wears: `winter` while the decorations show; `sky` over a sky that shows between the cards (a moving
 * theme, or snow behind the cards: all of it, or with the snow in front the fainter fall that skyPlan draws behind them), where
 * a part that paints the page's colour is drawn as a card instead; `sky-still` while nothing may move (the window hidden, the
 * game running, reduced motion), when the CSS animations are paused.
 */
export function skyClasses({ theme, winter, snow, still }: { theme: ThemeName; winter: boolean; snow: SnowPlace; still: boolean }) {
  return { winter, sky: MOVING_THEMES.includes(theme) || (winter && snow !== 'off'), 'sky-still': still }
}

/** Whether a theme is dark: its snow is white, and on a light one a soft blue-grey. */
export function darkTheme(theme: ThemeName): boolean {
  return DARK_THEME_NAMES.includes(theme)
}

/** A snowflake: its place as a share of the window, its radius and speed in pixels, and its sway. */
export type Flake = { x: number; y: number; r: number; v: number; s: number; w: number }
/** One of Anastasya's six-armed crystals: as a flake, with its angle, its turn and its twinkle. */
export type Crystal = { x: number; y: number; r: number; v: number; a: number; spin: number; tw: number }

const between = (rand: () => number, a: number, b: number) => a + rand() * (b - a)

/** `n` flakes anywhere on the window: those behind the cards larger, those in front small. */
export function makeFlakes(n: number, small: boolean, rand: () => number): Flake[] {
  return Array.from({ length: n }, () => ({
    x: rand(),
    y: rand(),
    r: small ? between(rand, 0.8, 2) : between(rand, 1, 3.2),
    v: between(rand, 0.25, 0.9),
    s: between(rand, 0, 6.28),
    w: between(rand, 0.3, 1),
  }))
}

/** `n` crystals anywhere on the window. */
export function makeCrystals(n: number, rand: () => number): Crystal[] {
  return Array.from({ length: n }, () => ({
    x: rand(),
    y: rand(),
    r: between(rand, 3.5, 8.5),
    v: between(rand, 0.08, 0.25),
    a: between(rand, 0, 6.28),
    spin: between(rand, -0.004, 0.004),
    tw: between(rand, 0, 6.28),
  }))
}

/**
 * Moves the flakes on by `k` frames of 25 ms (the mockup's step at 40 frames a second), in a window `height` pixels tall; a
 * flake that leaves the bottom comes back at the top, at a new place across.
 */
export function stepFlakes(list: Flake[], height: number, k: number, rand: () => number): void {
  for (const flake of list) {
    flake.y += (flake.v / height) * 1.6 * k
    flake.s += 0.01 * k
    if (flake.y > 1.02) {
      flake.y = -0.02
      flake.x = rand()
    }
  }
}

/** Moves the crystals on by `k` frames of 25 ms: down, turning and twinkling. */
export function stepCrystals(list: Crystal[], height: number, k: number, rand: () => number): void {
  for (const crystal of list) {
    crystal.y += (crystal.v / height) * 1.6 * k
    crystal.a += crystal.spin * k
    crystal.tw += 0.02 * k
    if (crystal.y > 1.03) {
      crystal.y = -0.03
      crystal.x = rand()
    }
  }
}

/*
 * Anastasya's veil (the winter design, section 8.1): two slow lights of ice and lavender, the mockup's two blurred circles,
 * each 60% of the window wide, laid in a box 20% larger than the window on every side (the first 30% across at its top, the
 * second 55% across and 35% down), each moving from translate(-8vw, -4vh) at its size to translate(10vw, 6vh) at 1.15 times
 * it and back, eased: the first over 46 seconds, the second over 58 from its far end. They are drawn on the canvas behind the
 * cards, under the snow and the crystals, so that nothing under the cards is a layer that moves.
 */
const VEIL = [
  { duration: 46, reverse: false, left: 0.3, top: 0 },
  { duration: 58, reverse: true, left: 0.55, top: 0.35 },
]

/** Each light of the veil after `seconds`: its centre and its width, in CSS pixels of a window `width` by `height`. */
export function veilLights(seconds: number, width: number, height: number): { x: number; y: number; size: number }[] {
  return VEIL.map(({ duration, reverse, left, top }) => {
    const turn = (seconds / duration) % 2
    const there = turn < 1 ? turn : 2 - turn
    const eased = (1 - Math.cos(Math.PI * (reverse ? 1 - there : there))) / 2
    const size = 0.6 * width
    return {
      x: -0.2 * width + left * 1.4 * width + size / 2 + ((-8 + 18 * eased) / 100) * width,
      y: -0.2 * height + top * 1.4 * height + size / 2 + ((-4 + 10 * eased) / 100) * height,
      size: size * (1 + 0.15 * eased),
    }
  })
}

/** The veil's two colours, at their centres: ice and lavender, softer on her night. */
export function veilColours(night: boolean): [string, string] {
  return night ? ['rgba(110,150,225,0.38)', 'rgba(150,140,220,0.28)'] : ['rgba(183,216,241,0.55)', 'rgba(172,185,225,0.45)']
}

/** The radii of the flakes' pictures: a flake is drawn from the smallest at least its size, scaled to its own. */
export const FLAKE_SPRITES: readonly number[] = [1, 2, 3.2]

/** Which of FLAKE_SPRITES a flake of radius `r` is drawn from. */
export function flakeSprite(r: number): number {
  const index = FLAKE_SPRITES.findIndex((size) => size >= r)
  return index < 0 ? FLAKE_SPRITES.length - 1 : index
}

/** A picture on the sky's sheet: where it is on it, and its size. */
type Cell = { x: number; y: number; w: number; h: number }

/**
 * The sky's pictures, each drawn once on one small sheet: the flakes, each crystal and the veil's two lights. The canvases then
 * draw only pictures, never paths or gradients, so the GPU keeps no atlas of paths for them, only this sheet.
 */
export type SkySheet = { image: CanvasImageSource; flakes: Cell[]; crystals: Cell[]; veil: Cell[]; close(): void }

const VEIL_SPRITE = 256

/** Draws one crystal's six arms with their barbs, about the origin, as the mockup draws them (its turn is added when drawn). */
function crystalArms(ctx: OffscreenCanvasRenderingContext2D | CanvasRenderingContext2D, r: number): void {
  ctx.beginPath()
  for (let arm = 0; arm < 6; arm += 1) {
    ctx.rotate(Math.PI / 3)
    ctx.moveTo(0, 0)
    ctx.lineTo(0, r)
    ctx.moveTo(0, r * 0.55)
    ctx.lineTo(r * 0.22, r * 0.75)
    ctx.moveTo(0, r * 0.55)
    ctx.lineTo(-r * 0.22, r * 0.75)
  }
  ctx.stroke()
}

/**
 * Draws the sheet: the flakes in `flake` (an opaque colour; their opacity is given when they are drawn), each crystal in
 * `crystal`, and the veil's two lights in their colours, fading to nothing at 65% of the way to their square's corner, as the
 * mockup's radial gradients do.
 */
export function makeSheet(crystals: Crystal[], colours: { flake: string; crystal: string; veil: [string, string] }): SkySheet {
  const gap = 2
  const cells: Cell[] = []
  let across = 0
  const place = (w: number, h: number): Cell => {
    const cell = { x: across, y: 0, w, h }
    across += w + gap
    cells.push(cell)
    return cell
  }
  const flakes = FLAKE_SPRITES.map((r) => place(Math.ceil(2 * r + 2), Math.ceil(2 * r + 2)))
  const stars = crystals.map((crystal) => place(Math.ceil(2 * crystal.r + 4), Math.ceil(2 * crystal.r + 4)))
  const veil = [place(VEIL_SPRITE, VEIL_SPRITE), place(VEIL_SPRITE, VEIL_SPRITE)]
  const width = Math.max(1, across)
  const height = Math.max(...cells.map((cell) => cell.h))
  const offscreen = typeof OffscreenCanvas === 'function'
  const canvas = offscreen ? new OffscreenCanvas(width, height) : Object.assign(document.createElement('canvas'), { width, height })
  const ctx = canvas.getContext('2d') as OffscreenCanvasRenderingContext2D | CanvasRenderingContext2D
  ctx.fillStyle = colours.flake
  FLAKE_SPRITES.forEach((r, index) => {
    const cell = flakes[index]
    ctx.beginPath()
    ctx.arc(cell.x + cell.w / 2, cell.h / 2, r, 0, 2 * Math.PI)
    ctx.fill()
  })
  ctx.strokeStyle = colours.crystal
  ctx.lineWidth = 1.1
  crystals.forEach((crystal, index) => {
    const cell = stars[index]
    ctx.setTransform(1, 0, 0, 1, cell.x + cell.w / 2, cell.h / 2)
    crystalArms(ctx, crystal.r)
  })
  ctx.setTransform(1, 0, 0, 1, 0, 0)
  colours.veil.forEach((colour, index) => {
    const cell = veil[index]
    const middle = cell.x + VEIL_SPRITE / 2
    const gradient = ctx.createRadialGradient(middle, VEIL_SPRITE / 2, 0, middle, VEIL_SPRITE / 2, (VEIL_SPRITE / 2) * Math.SQRT2)
    gradient.addColorStop(0, colour)
    gradient.addColorStop(0.65, colour.replace(/[\d.]+\)$/, '0)'))
    ctx.fillStyle = gradient
    ctx.fillRect(cell.x, 0, VEIL_SPRITE, VEIL_SPRITE)
  })
  const image = offscreen ? (canvas as OffscreenCanvas).transferToImageBitmap() : (canvas as HTMLCanvasElement)
  return { image, flakes, crystals: stars, veil, close: () => (image instanceof ImageBitmap ? image.close() : undefined) }
}

/** Draws the flakes at `alpha` on a canvas of `width` by `height` pixels, each from its picture on the sheet. */
export function drawFlakes(ctx: CanvasRenderingContext2D, list: Flake[], width: number, height: number, sheet: SkySheet, alpha: number): void {
  ctx.globalAlpha = alpha
  for (const flake of list) {
    const index = flakeSprite(flake.r)
    const cell = sheet.flakes[index]
    const k = flake.r / FLAKE_SPRITES[index]
    const x = (flake.x + Math.sin(flake.s) * 0.004 * flake.w) * width
    const y = flake.y * height
    ctx.drawImage(sheet.image, cell.x, cell.y, cell.w, cell.h, x - (cell.w * k) / 2, y - (cell.h * k) / 2, cell.w * k, cell.h * k)
  }
  ctx.globalAlpha = 1
}

/** Draws Anastasya's crystals, turned and twinkling: brighter on her night than her cobalt on her light, as the mockup's. */
export function drawCrystals(ctx: CanvasRenderingContext2D, list: Crystal[], width: number, height: number, sheet: SkySheet, night: boolean): void {
  list.forEach((crystal, index) => {
    const cell = sheet.crystals[index]
    if (cell === undefined) return
    const glow = 0.45 + 0.45 * Math.sin(crystal.tw)
    ctx.globalAlpha = night ? 0.35 + glow * 0.5 : 0.18 + glow * 0.25
    const cos = Math.cos(crystal.a)
    const sin = Math.sin(crystal.a)
    ctx.setTransform(cos, sin, -sin, cos, crystal.x * width, crystal.y * height)
    ctx.drawImage(sheet.image, cell.x, cell.y, cell.w, cell.h, -cell.w / 2, -cell.h / 2, cell.w, cell.h)
  })
  ctx.setTransform(1, 0, 0, 1, 0, 0)
  ctx.globalAlpha = 1
}

/** Draws the veil as it is after `seconds`, at `alpha` (it fades in when her theme is chosen). */
export function drawVeil(ctx: CanvasRenderingContext2D, seconds: number, width: number, height: number, sheet: SkySheet, alpha: number): void {
  ctx.globalAlpha = alpha
  veilLights(seconds, width, height).forEach((light, index) => {
    const cell = sheet.veil[index]
    ctx.drawImage(sheet.image, cell.x, cell.y, cell.w, cell.h, light.x - light.size / 2, light.y - light.size / 2, light.size, light.size)
  })
  ctx.globalAlpha = 1
}

// What SnowCap and WinterLights read: whether the decorations show and on which theme. SkyLayer, mounted once for the
// window, keeps it; the overlay's window never mounts it, so nothing there is decorated.
type Shown = { winter: boolean; theme: ThemeName }
let shown: Shown = { winter: false, theme: 'parchment' }
const listeners = new Set<() => void>()

export function winterShown(): Shown {
  return shown
}

export function setWinterShown(next: Shown): void {
  if (next.winter === shown.winter && next.theme === shown.theme) return
  shown = next
  for (const listener of [...listeners]) listener()
}

export function subscribeWinter(listener: () => void): () => void {
  listeners.add(listener)
  return () => void listeners.delete(listener)
}
