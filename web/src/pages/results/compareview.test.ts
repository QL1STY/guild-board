import { describe, expect, it } from 'vitest'
import { RESULTS } from '../../fixtures/results.ts'
import type { MapResult, ResultTeam } from '../../resultstypes.ts'
import { buildBefore, differenceOf, nearest, otherOf, statsOf, testName, totalsOf } from './compareview.ts'
import { clockOf } from './resultsview.ts'

const team = RESULTS.teams.reduce<ResultTeam>((most, one) => (one.tests.length > most.tests.length ? one : most), RESULTS.teams[0])
const [last, short, before] = team.tests
const oldest = team.tests[team.tests.length - 1]

describe('which test the pointer is at', () => {
  it('is the nearest one, wherever the pointer is on the chart', () => {
    expect(nearest([10, 50, 60], 0)).toBe(0)
    expect(nearest([10, 50, 60], 31)).toBe(1)
    expect(nearest([10, 50, 60], 56)).toBe(2)
    expect(nearest([10, 50, 60], 900)).toBe(2)
    expect(nearest([], 5)).toBe(-1)
  })
})

describe('the test another is compared with', () => {
  it('is the one of its kind before it until another is chosen', () => {
    expect(short.window).toBe(30) // of half a minute, which says nothing beside a whole one
    expect(otherOf(team, last, undefined)).toBe(before)
    expect(otherOf(team, last, short.id)).toBe(short)
    expect(otherOf(team, short, undefined)).toBeNull()
    expect(otherOf(team, last, oldest.id)).toBe(oldest)
    expect(otherOf(team, oldest, last.id)).toBe(last)
  })
  it('is none for the first test, where none is wanted, and never the test itself', () => {
    expect(otherOf(team, oldest, undefined)).toBeNull()
    expect(otherOf(team, last, null)).toBeNull()
    expect(otherOf(team, last, last.id)).toBe(before)
    expect(otherOf(team, last, 'a test that was removed')).toBe(before)
  })
})

describe('a difference', () => {
  it('has its sign, and a percentage keeps one decimal', () => {
    expect(differenceOf(396_680, 371_200)).toEqual({ text: '+25,480', way: 'up' })
    expect(differenceOf(371_200, 396_680)).toEqual({ text: '−25,480', way: 'dn' })
    expect(differenceOf(66.6, 54.3, true)).toEqual({ text: '+12.3%', way: 'up' })
  })
  it('that would show as nothing is said as the same', () => {
    expect(differenceOf(66.61, 66.6, true)).toEqual({ text: '=', way: 'same' })
    expect(differenceOf(5, 5)).toEqual({ text: '=', way: 'same' })
  })
})

it('a test is named by its day, with its time where it was read that day', () => {
  expect(testName({ ...last, day: '2026-12-22', read_at: '2026-12-22T12:05:00+00:00' })).toBe(`22 Dec, ${clockOf('2026-12-22T12:05:00+00:00')}`)
  expect(testName({ ...last, day: '2026-12-20', read_at: '2026-12-22T12:05:00+00:00' })).toBe('20 Dec')
})

describe('the numbers of a test', () => {
  const one = { ...last.characters[0], damage: 600_000, biggest_hit: 90_000, crits: 30, hits: 40, crit_rate: 70, crit_dmg: 200, atk: 2_000, max_hp: 20_000, energy_recharge: 120 }
  const now: MapResult = { ...last, dps: 10_000, damage: 600_000, crits: 30, hits: 40, characters: [one] }
  const then: MapResult = { ...now, dps: 9_000, damage: 540_000, crits: 20, hits: 40, characters: [{ ...one, crit_dmg: 187.7, atk: 2_100, biggest_hit: 80_000, damage: 540_000, crits: 20 }] }

  it('of the whole team are its DPS, damage, crits and biggest hit, each beside the other test', () => {
    expect(totalsOf(now, then)).toEqual([
      { label: 'DPS', value: '10,000', change: { text: '+1,000', way: 'up' } },
      { label: 'Damage', value: '600,000', change: { text: '+60,000', way: 'up' } },
      { label: 'Hits that crit', value: '75.0%', change: { text: '+25.0%', way: 'up' } },
      { label: 'Biggest hit', value: '90,000', change: { text: '+10,000', way: 'up' } },
    ])
    expect(totalsOf(now, null).every((row) => row.change === null)).toBe(true)
  })
  it('of a character are what the Report page says of them', () => {
    const rows = statsOf(one, then.characters[0])
    expect(rows.map((row) => row.label)).toEqual(['Damage', 'Biggest hit', 'Hits that crit', 'CRIT Rate', 'CRIT DMG', 'ATK', 'Max HP', 'Recharge'])
    expect(rows[4]).toEqual({ label: 'CRIT DMG', value: '200.0%', change: { text: '+12.3%', way: 'up' } })
    expect(rows[5]).toEqual({ label: 'ATK', value: '2,000', change: { text: '−100', way: 'dn' } })
    expect(rows[6].change).toEqual({ text: '=', way: 'same' })
  })
  it('a character with no hit has no share of crits', () => {
    expect(statsOf({ ...one, crits: 0, hits: 0 }, then.characters[0])[2]).toEqual({ label: 'Hits that crit', value: '0.0%', change: { text: '−50.0%', way: 'dn' } })
  })
})

describe('what a build was in the other test', () => {
  const build = { constellation: 2, level: 90, weapon: { name: 'Freedom-Sworn', rarity: 5, refinement: 1 }, sets: [{ name: 'Viridescent Venerer', pieces: 4 }], rarity: 5, matched: true }
  it('is said where it was another one, and only what was', () => {
    expect(buildBefore(build, build)).toBeNull()
    expect(buildBefore(build, { ...build, constellation: 0 })).toBe('C0')
    expect(buildBefore(build, { ...build, weapon: { name: 'Favonius Sword', rarity: 4, refinement: 5 } })).toBe('Favonius Sword R5')
    expect(buildBefore(build, { ...build, constellation: 1, sets: [{ name: 'Noblesse Oblige', pieces: 4 }] })).toBe('C1, 4 Noblesse Oblige')
  })
  it('is not said where either is unknown', () => {
    expect(buildBefore(null, build)).toBeNull()
    expect(buildBefore(build, null)).toBeNull()
  })
})
