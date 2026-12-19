import { describe, expect, test } from 'vitest'
import { THEME_NAMES, type ThemeName } from '../theme.ts'
import {
  capBox, capPath, CLASSIC, flakeSprite, FLAKE_SPRITES, FROST, inSeason, LIGHT_RHYTHMS, lightsLayout, makeCrystals, makeFlakes, seeded,
  seedOf, skyClasses, skyPlan, SNEZHNAYA, stepCrystals, stepFlakes, veilColours, veilLights, winterPalette,
} from './sky.ts'

// Anastasya's veil (the winter design, section 8.1), drawn on the canvas behind the cards as the mockup's two lights moved:
// each 60% of the window wide, from translate(-8vw, -4vh) at its size to translate(10vw, 6vh) at 1.15 times it, eased, there and
// back, the first over 46 seconds and the second over 58 starting from the far end.
describe('her veil', () => {
  const W = 1000
  const H = 800
  test('starts where the mockup\'s lights start', () => {
    const [ice, lavender] = veilLights(0, W, H)
    // The first light's box: 30% across and at the top of a box 20% larger than the window on each side, nudged by -8vw, -4vh.
    expect(ice.size).toBeCloseTo(600, 6)
    expect(ice.x).toBeCloseTo(-200 + 0.3 * 1400 + 300 - 80, 6)
    expect(ice.y).toBeCloseTo(-160 + 0 + 300 - 32, 6)
    // The second starts at its far end: nudged by 10vw, 6vh and 1.15 times as large.
    expect(lavender.size).toBeCloseTo(690, 6)
    expect(lavender.x).toBeCloseTo(-200 + 0.55 * 1400 + 300 + 100, 6)
    expect(lavender.y).toBeCloseTo(-160 + 0.35 * 1120 + 300 + 48, 6)
  })

  test('each light reaches its far end after its own time, comes back, and moves smoothly', () => {
    const far = veilLights(46, W, H)[0]
    expect(far.size).toBeCloseTo(690, 6)
    expect(far.x).toBeCloseTo(-200 + 0.3 * 1400 + 300 + 100, 6)
    expect(veilLights(92, W, H)[0]).toEqual(veilLights(0, W, H)[0])
    expect(veilLights(58, W, H)[1].size).toBeCloseTo(600, 6)
    expect(veilLights(116, W, H)[1]).toEqual(veilLights(0, W, H)[1])
    for (let second = 0; second < 120; second += 0.5) {
      const [a, b] = veilLights(second, W, H)
      const [c, d] = veilLights(second + 0.5, W, H)
      expect(Math.abs(a.x - c.x)).toBeLessThan(5)
      expect(Math.abs(b.y - d.y)).toBeLessThan(5)
    }
  })

  test('is ice and lavender, softer on her night', () => {
    expect(veilColours(false)).toEqual(['rgba(183,216,241,0.55)', 'rgba(172,185,225,0.45)'])
    expect(veilColours(true)).toEqual(['rgba(110,150,225,0.38)', 'rgba(150,140,220,0.28)'])
  })
})

// The flakes are drawn from a few small pictures, never as paths (the canvas then needs no path atlas on the GPU).
describe('the flakes\' pictures', () => {
  test('a flake takes the smallest picture at least its size, and is drawn at its own size', () => {
    expect(FLAKE_SPRITES).toEqual([1, 2, 3.2])
    expect(flakeSprite(0.8)).toBe(0)
    expect(flakeSprite(1)).toBe(0)
    expect(flakeSprite(1.01)).toBe(1)
    expect(flakeSprite(2)).toBe(1)
    expect(flakeSprite(3.2)).toBe(2)
    expect(flakeSprite(9)).toBe(2)
  })
})

// The winter design, section 9: shown from 18 December to 7 January, by the day of the date given.
describe('the season', () => {
  test('starts on 18 December and ends after 7 January', () => {
    expect(inSeason(new Date(2026, 11, 17, 23, 59))).toBe(false)
    expect(inSeason(new Date(2026, 11, 18, 0, 0))).toBe(true)
    expect(inSeason(new Date(2026, 11, 25, 12))).toBe(true)
    expect(inSeason(new Date(2026, 11, 31, 23, 59))).toBe(true)
    expect(inSeason(new Date(2027, 0, 1, 0, 0))).toBe(true)
    expect(inSeason(new Date(2027, 0, 7, 23, 59))).toBe(true)
    expect(inSeason(new Date(2027, 0, 8, 0, 0))).toBe(false)
  })

  test('is no other time of the year', () => {
    for (const [month, day] of [[10, 13], [11, 1], [0, 15], [5, 18], [1, 7]] as const) {
      expect(inSeason(new Date(2026, month, day, 12)), `${month + 1}/${day}`).toBe(false)
    }
  })
})

// The lights' colours (the winter design, section 9): classic on the warm themes, frost on Anastasya's two, Mist and
// Mondstadt, and Snezhnaya's two with crimson in third place.
describe('the lights\' palette', () => {
  test('has the accepted colours', () => {
    expect(CLASSIC).toEqual(['#FFC24D', '#E8413C', '#2FB36A', '#3E9BF0'])
    expect(FROST).toEqual(['#FFF1CF', '#BFE3FF', '#D3CBF8', '#9CCBF5'])
    expect(SNEZHNAYA).toEqual(['#FFF1CF', '#BFE3FF', '#E0505E', '#9CCBF5'])
  })

  test('is frost on Anastasya, Anastasya night, Mist and Mondstadt', () => {
    for (const theme of ['anastasya', 'anastasya-night', 'mist', 'mondstadt'] as const) expect(winterPalette(theme)).toEqual(FROST)
  })

  test('is Snezhnaya\'s on Snezhnaya and Snezhnaya night', () => {
    for (const theme of ['snezhnaya', 'snezhnaya-night'] as const) expect(winterPalette(theme)).toEqual(SNEZHNAYA)
  })

  test('is classic on every other theme', () => {
    const others = THEME_NAMES.filter((theme) => !['anastasya', 'anastasya-night', 'mist', 'mondstadt', 'snezhnaya', 'snezhnaya-night'].includes(theme))
    expect(others).toEqual(['parchment', 'midnight', 'slate', 'dusk', 'liyue', 'inazuma', 'sumeru', 'fontaine', 'natlan'])
    for (const theme of others) expect(winterPalette(theme)).toEqual(CLASSIC)
  })

  test('is a copy, so a caller cannot change the table', () => {
    const colours = winterPalette('parchment')
    colours[0] = '#000000'
    expect(winterPalette('parchment')[0]).toBe('#FFC24D')
  })
})

describe('the snow caps', () => {
  test('are the same for the same card and seed, and differ by seed', () => {
    expect(capPath(320, 7, 2)).toEqual(capPath(320, 7, 2))
    expect(capPath(320, 7, 0).snow).not.toBe(capPath(320, 8, 0).snow)
  })

  test('are drawn across the card\'s width and 5 pixels past each side', () => {
    expect(capBox(320)).toBe(330)
    expect(capBox(1203.6)).toBe(1214)
    for (const width of [168, 320, 900]) {
      const xs = numbers(capPath(width, 3, 0).snow).filter((_, index) => index % 2 === 0)
      expect(Math.min(...xs)).toBeGreaterThanOrEqual(0)
      expect(Math.max(...xs)).toBeLessThanOrEqual(capBox(width))
      expect(Math.max(...xs)).toBeGreaterThan(capBox(width) - 6)
    }
  })

  test('a wider card has a wider cap, with more lumps', () => {
    const narrow = capPath(200, 11, 0)
    const wide = capPath(800, 11, 0)
    const right = (path: string) => Math.max(...numbers(path).filter((_, index) => index % 2 === 0))
    expect(right(wide.snow)).toBeGreaterThan(right(narrow.snow) + 500)
    expect(wide.snow.split('Q').length).toBeGreaterThan(narrow.snow.split('Q').length)
  })

  test('the underside is the snow 1.9 pixels lower', () => {
    const { snow, under } = capPath(400, 5, 0)
    const top = numbers(snow)
    const low = numbers(under)
    expect(low.length).toBe(top.length)
    low.forEach((value, index) => {
      expect(value).toBeCloseTo(index % 2 === 0 ? top[index] : top[index] + 1.9, 1)
    })
  })

  test('have the icicles asked for, hanging under the edge inside the card', () => {
    expect(capPath(400, 5, 0).ice).toEqual([])
    const { ice } = capPath(400, 5, 4)
    expect(ice).toHaveLength(4)
    for (const path of ice) {
      const values = numbers(path)
      const xs = values.filter((_, index) => index % 2 === 0)
      const ys = values.filter((_, index) => index % 2 === 1)
      expect(Math.min(...xs)).toBeGreaterThanOrEqual(19)
      expect(Math.max(...xs)).toBeLessThanOrEqual(capBox(400) - 19)
      expect(Math.min(...ys)).toBeGreaterThanOrEqual(14)
      expect(Math.max(...ys)).toBeLessThanOrEqual(30)
    }
  })

  test('stay inside the 30 pixels of their picture', () => {
    for (const seed of [1, 2, 3, 40, 500]) {
      const { snow, under } = capPath(640, seed, 2)
      for (const path of [snow, under]) {
        const ys = numbers(path).filter((_, index) => index % 2 === 1)
        expect(Math.min(...ys)).toBeGreaterThanOrEqual(0)
        expect(Math.max(...ys)).toBeLessThanOrEqual(30)
      }
    }
  })

  test('a widget\'s seed comes from its id, the same each time', () => {
    expect(seedOf('w-clock')).toBe(seedOf('w-clock'))
    expect(seedOf('w-clock')).not.toBe(seedOf('w-calendar'))
    expect(Number.isInteger(seedOf('anything'))).toBe(true)
  })
})

describe('the lights\' string', () => {
  test('hangs a span every 170 pixels or so, at least three, with four bulbs a span', () => {
    const narrow = lightsLayout(300, 4)
    expect(narrow.hooks).toEqual([0, 100, 200, 300])
    expect(narrow.bulbs).toHaveLength(12)
    const wide = lightsLayout(2400, 4)
    expect(wide.hooks).toHaveLength(15)
    expect(wide.bulbs).toHaveLength(56)
  })

  test('reaches from the left edge to the right', () => {
    const { cable, hooks } = lightsLayout(1250, 4)
    expect(hooks[0]).toBe(0)
    expect(hooks.at(-1)).toBe(1250)
    expect(cable.startsWith('M0 3')).toBe(true)
    expect(cable.endsWith(' 1250 3')).toBe(true)
  })

  test('takes the colours in turn, and hangs every bulb under the cable', () => {
    const { bulbs } = lightsLayout(1250, 4)
    expect(bulbs.slice(0, 6).map((bulb) => bulb.colour)).toEqual([0, 1, 2, 3, 0, 1])
    for (const bulb of bulbs) {
      expect(bulb.y).toBeGreaterThan(3)
      expect(bulb.y).toBeLessThan(26)
      expect(bulb.x).toBeGreaterThan(0)
      expect(bulb.x).toBeLessThan(1250)
      expect(Math.abs(bulb.tilt)).toBeLessThanOrEqual(7)
    }
  })

  test('the bulbs breathe in five rhythms of their own, slowly, and no bulb breathes with the one beside it', () => {
    expect(LIGHT_RHYTHMS).toHaveLength(5)
    expect(new Set(LIGHT_RHYTHMS.map((rhythm) => rhythm.duration)).size).toBe(5)
    for (const rhythm of LIGHT_RHYTHMS) {
      expect(rhythm.duration).toBeGreaterThanOrEqual(2.9)
      expect(rhythm.duration).toBeLessThanOrEqual(4.1)
      expect(rhythm.delay).toBeLessThanOrEqual(0)
    }
    const { bulbs } = lightsLayout(2400, 4)
    for (const [index, bulb] of bulbs.entries()) {
      expect(bulb.rhythm).toBeGreaterThanOrEqual(0)
      expect(bulb.rhythm).toBeLessThan(LIGHT_RHYTHMS.length)
      if (index > 0) expect(bulb.rhythm).not.toBe(bulbs[index - 1].rhythm)
    }
    for (let rhythm = 0; rhythm < LIGHT_RHYTHMS.length; rhythm += 1) expect(bulbs.some((bulb) => bulb.rhythm === rhythm)).toBe(true)
  })
})

describe('the sky', () => {
  const plan = (theme: ThemeName, winter: boolean, snow: 'behind' | 'front' | 'off') => skyPlan({ theme, winter, snow })

  test('out of the season or with the decorations off, only Anastasya\'s themes have one', () => {
    expect(plan('parchment', false, 'behind')).toEqual({ back: false, front: false, veil: false, crystals: false, backSnow: null, frontSnow: null })
    expect(plan('anastasya', false, 'behind')).toEqual({ back: true, front: false, veil: true, crystals: true, backSnow: null, frontSnow: null })
    expect(plan('anastasya-night', false, 'front')).toEqual({ back: true, front: false, veil: true, crystals: true, backSnow: null, frontSnow: null })
  })

  test('snow falls behind the cards, in front of them with a fainter fall behind, or not at all', () => {
    expect(plan('parchment', true, 'behind')).toMatchObject({ back: true, front: false, backSnow: 0.8, frontSnow: null })
    expect(plan('parchment', true, 'front')).toMatchObject({ back: true, front: true, backSnow: 0.55, frontSnow: 0.7 })
    expect(plan('parchment', true, 'off')).toMatchObject({ back: false, front: false, backSnow: null, frontSnow: null })
    expect(plan('anastasya-night', true, 'off')).toMatchObject({ back: true, front: false, crystals: true, backSnow: null })
  })

  test('the root classes: winter, sky (a moving theme, or snow behind the cards, full or fainter) and sky-still', () => {
    expect(skyClasses({ theme: 'parchment', winter: false, snow: 'behind', still: false })).toEqual({ winter: false, sky: false, 'sky-still': false })
    expect(skyClasses({ theme: 'parchment', winter: true, snow: 'behind', still: false })).toEqual({ winter: true, sky: true, 'sky-still': false })
    // Snow in front still falls behind the cards, fainter: the bars that paint the page's colour are cards over it.
    expect(skyClasses({ theme: 'parchment', winter: true, snow: 'front', still: true })).toEqual({ winter: true, sky: true, 'sky-still': true })
    expect(skyClasses({ theme: 'parchment', winter: false, snow: 'front', still: false })).toEqual({ winter: false, sky: false, 'sky-still': false })
    expect(skyClasses({ theme: 'midnight', winter: true, snow: 'off', still: false })).toEqual({ winter: true, sky: false, 'sky-still': false })
    expect(skyClasses({ theme: 'anastasya', winter: false, snow: 'off', still: false })).toEqual({ winter: false, sky: true, 'sky-still': false })
  })
})

describe('the falling snow and the crystals', () => {
  test('are the same from the same seed', () => {
    expect(makeFlakes(5, false, seeded(3))).toEqual(makeFlakes(5, false, seeded(3)))
    expect(makeCrystals(5, seeded(3))).toEqual(makeCrystals(5, seeded(3)))
  })

  test('flakes are larger behind the cards than in front, and start anywhere on the window', () => {
    const back = makeFlakes(200, false, seeded(1))
    const front = makeFlakes(200, true, seeded(1))
    for (const flake of back) {
      expect(flake.r).toBeGreaterThanOrEqual(1)
      expect(flake.r).toBeLessThanOrEqual(3.2)
    }
    for (const flake of front) {
      expect(flake.r).toBeGreaterThanOrEqual(0.8)
      expect(flake.r).toBeLessThanOrEqual(2)
    }
    for (const flake of [...back, ...front]) {
      expect(flake.x).toBeGreaterThanOrEqual(0)
      expect(flake.x).toBeLessThan(1)
      expect(flake.y).toBeGreaterThanOrEqual(0)
      expect(flake.y).toBeLessThan(1)
    }
  })

  test('a flake falls by its speed in the time that passed, and comes back at the top when it leaves the bottom', () => {
    const [flake] = makeFlakes(1, false, seeded(9))
    const start = { ...flake }
    stepFlakes([flake], 1000, 1, seeded(1))
    expect(flake.y).toBeCloseTo(start.y + (start.v / 1000) * 1.6, 6)
    stepFlakes([flake], 1000, 2, seeded(1))
    expect(flake.y).toBeCloseTo(start.y + (start.v / 1000) * 1.6 * 3, 6)
    flake.y = 1.021
    stepFlakes([flake], 1000, 1, () => 0.25)
    expect(flake.y).toBe(-0.02)
    expect(flake.x).toBe(0.25)
  })

  test('a crystal drifts down, turns and twinkles, and comes back at the top', () => {
    const [crystal] = makeCrystals(1, seeded(4))
    const start = { ...crystal }
    stepCrystals([crystal], 800, 1, seeded(1))
    expect(crystal.y).toBeCloseTo(start.y + (start.v / 800) * 1.6, 6)
    expect(crystal.a).toBeCloseTo(start.a + start.spin, 6)
    expect(crystal.tw).toBeCloseTo(start.tw + 0.02, 6)
    crystal.y = 1.031
    stepCrystals([crystal], 800, 1, () => 0.5)
    expect(crystal.y).toBe(-0.03)
    expect(crystal.x).toBe(0.5)
  })
})

/** Every number of an SVG path, in order. */
function numbers(path: string): number[] {
  return [...path.matchAll(/-?\d+(?:\.\d+)?/g)].map((match) => Number(match[0]))
}
