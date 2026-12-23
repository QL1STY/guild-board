import { describe, expect, it } from 'vitest'

import { pixels } from '../fixtures/png.ts'
import { cutLine, mostLike, type Pixels } from './lines.ts'
import { findReport } from './place.ts'
import { believed, cards, NAMES, readReport } from './report.ts'
import { SHAPES } from './shapes.ts'

/* Three real pages of the player's, at 1600 × 900, without the UID, the portraits and the world around them. */
const page = (name: string) => pixels(new URL(`../fixtures/report-pages/${name}.png`, import.meta.url))
const FIRST = page('danica-yae-odette-anastasya')
/* And one from the map's next version, with a check under the target: 16 digits and the test's minute. */
const CHECKED = page('danica-odette-anastasya-sandrone')

/** A copy of the picture with one place of it laid over another. */
function moved(picture: ReturnType<typeof page>, from: [number, number], to: [number, number], w: number, h: number): Pixels {
  const data = picture.data.slice()
  for (let y = 0; y < h; y += 1) {
    const at = ((from[1] + y) * picture.width + from[0]) * 4
    data.set(picture.data.subarray(at, at + w * 4), ((to[1] + y) * picture.width + to[0]) * 4)
  }
  return { ...picture, data }
}

describe('a result read from the Report page', () => {
  it('has every number of the page', () => {
    expect(readReport(FIRST, SHAPES)).toEqual({ report: {
      day: '2026-12-22', window: 60, targets: 1, whole: true, own: true, seconds: 60, damage: 23798964, dps: 396649, crits: 191, hits: 268,
      minute: null, check: null,
      characters: [
        { id: 10000147, name: 'Danica', damage: 443768, dps: 7396, biggestHit: 75106, crits: 6, hits: 48, critRate: 14.3, critDmg: 98.2, atk: 3231, maxHp: 19778, energyRecharge: 217.8 },
        { id: 10000058, name: 'Yae Miko', damage: 5687964, dps: 94799, biggestHit: 281253, crits: 64, hits: 78, critRate: 68.5, critDmg: 252.2, atk: 2412, maxHp: 16927, energyRecharge: 135.6 },
        { id: 10000150, name: 'Odette', damage: 2403391, dps: 40057, biggestHit: 697886, crits: 54, hits: 62, critRate: 80.4, critDmg: 212.8, atk: 2188, maxHp: 19510, energyRecharge: 126.6 },
        { id: 10000149, name: 'Anastasya', damage: 15263853, dps: 254398, biggestHit: 1507005, crits: 67, hits: 80, critRate: 63.3, critDmg: 264.6, atk: 2618, maxHp: 17785, energyRecharge: 116.2 },
      ],
    } })
  })

  it.each([
    ['columbina-ineffa-sucrose-flins', 122844, 7370646, [['Columbina', 2600686], ['Ineffa', 2513419], ['Sucrose', 213857], ['Flins', 2042683]]],
    ['arlecchino-durin-fischl-chevreuse', 111144, 6668667, [['Arlecchino', 3944635], ['Durin', 1410810], ['Fischl', 1206266], ['Chevreuse', 106955]]],
  ])('%s, the dimmed colours too', (name, dps, damage, characters) => {
    const reading = readReport(page(name), SHAPES)
    expect(reading).toMatchObject({ report: { dps, damage } })
    expect('report' in reading && reading.report.characters.map((c) => [c.name, c.damage])).toEqual(characters)
  })

  it('has the check of the map and the minute it was made in, by the clock of the world', () => {
    const reading = readReport(CHECKED, SHAPES)
    expect(reading).toMatchObject({ report: { day: '2026-12-23', dps: 396680, damage: 23800823, check: '5013301331856132', minute: Date.UTC(2026, 11, 23, 14, 10) / 60_000 } })
  })

  it('has no check where a part of it cannot be read, and is a result still', () => {
    const without = { report: expect.objectContaining({ dps: 396680, check: null, minute: null }) }
    expect(readReport(moved(CHECKED, [64, 832], [250, 852], 60, 20), SHAPES)).toEqual(without) // the last four digits
    expect(readReport(moved(CHECKED, [64, 832], [366, 852], 40, 20), SHAPES)).toEqual(without) // the hour
    expect(readReport(moved(CHECKED, [64, 832], [334, 56], 124, 24), SHAPES)).toEqual(without) // the day
    expect(readReport(moved(CHECKED, [282, 716], [124, 852], 40, 24), SHAPES)).toEqual(without) // letters in the place of four digits
  })

  it('is the same from a picture with blue and red the other way round, as the screen gives it', () => {
    const data = FIRST.data.slice()
    for (let i = 0; i < data.length; i += 4) [data[i], data[i + 2]] = [data[i + 2], data[i]]
    expect(readReport({ ...FIRST, data }, SHAPES)).toEqual(readReport(FIRST, SHAPES))
  })

  it('is refused when two numbers of the page do not agree', () => {
    expect(readReport(moved(FIRST, [780, 286], [516, 286], 200, 40), SHAPES)).toEqual({ problem: 'unreadable', at: 'damage' }) // Yae Miko's damage on Danica's card
    expect(readReport(moved(FIRST, [890, 407], [626, 407], 112, 24), SHAPES)).toEqual({ problem: 'unreadable', at: 'crits' })
  })

  it('is refused when a character stands twice, or a name is not one', () => {
    expect(readReport(moved(FIRST, [810, 248], [546, 248], 190, 36), SHAPES)).toMatchObject({ problem: 'unreadable' })
    expect(readReport(moved(FIRST, [810, 540], [546, 248], 190, 36), SHAPES)).toEqual({ problem: 'unreadable', at: 'name 1' })
  })

  it('is not there in a picture without the page', () => {
    const { width, height } = FIRST
    expect(readReport({ width, height, data: new Uint8ClampedArray(width * height * 4) }, SHAPES)).toEqual({ problem: 'no_report' })
    expect(readReport(moved(FIRST, [600, 100], [0, 0], 700, 900), SHAPES)).toEqual({ problem: 'no_report' })
    expect(readReport({ width: 2, height: 2, data: new Uint8ClampedArray(16) }, SHAPES)).toEqual({ problem: 'no_report' })
  })
})

describe('the place of the page', () => {
  it('is found in a window that stands anywhere', () => {
    const width = 2000
    const data = new Uint8ClampedArray(width * 1200 * 4).fill(120)
    for (let y = 0; y < 900; y += 1) data.set(FIRST.data.subarray(y * 1600 * 4, (y + 1) * 1600 * 4), ((y + 207) * width + 311) * 4)
    const place = findReport({ width, height: 1200, data })!
    expect(place.scale).toBeCloseTo(1, 2)
    expect(Math.abs(place.x - 311)).toBeLessThan(1)
    expect(Math.abs(place.y - 207)).toBeLessThan(1)
  })

  it('has the cards where the map puts them, for one to four characters', () => {
    expect(cards(4)).toEqual({ xs: [500, 764, 1028, 1292], width: 248 })
    expect(cards(3)).toEqual({ xs: [500, 852, 1204], width: 336 })
    expect(cards(2)).toEqual({ xs: [672, 1028], width: 340 })
    expect(cards(1)).toEqual({ xs: [850], width: 340 })
  })
})

describe('the names', () => {
  const names = Object.values(NAMES)

  it('are all read, from a sheet of them the map drew, and none is taken for another', () => {
    const sheet = page('names')
    const place = findReport(sheet)!
    const known = [...new Set(names)].sort()
    expect(known).toHaveLength(127)
    const read = known.map((name, i) => {
      const line = cutLine(sheet, place, { x: 62 + Math.floor(i / 22) * 250, y: 52 + (i % 22) * 36, w: 190, h: 36, size: 27 })!
      const found = mostLike(line, SHAPES, names)
      return believed(found) ? found.text : `${name}?`
    })
    expect(read).toEqual(known)
  }, 30_000) // each of 127 names is held against all the others
})
