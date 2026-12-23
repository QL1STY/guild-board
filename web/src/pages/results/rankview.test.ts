import { expect, test } from 'vitest'
import { RESULTS } from '../../fixtures/results.ts'
import type { RankRow, RankTeamAnswer } from '../../resultstypes.ts'
import { buildMark, dotWords, leadOf, missingCheck, swarm, tableOf, tone } from './rankview.ts'

const row = (place: number, changes: Partial<RankRow> = {}): RankRow => ({
  place,
  name: `Player${place}`,
  tag: '0001',
  mine: false,
  dps: 400_000 - place * 1_000,
  day: '2026-12-20',
  extra: 0,
  matched: true,
  checked: true,
  characters: [],
  ...changes,
})

const answer = (rows: RankRow[], players = rows.length, my_place: number | null = null): RankTeamAnswer => ({
  state: 'ok',
  team: '1-2-3-4',
  players,
  my_place,
  rows,
  dots: [],
})

const places = (items: readonly (RankRow | null)[]) => items.map((one) => one?.place ?? '...')
const upTo = (count: number) => Array.from({ length: count }, (_, index) => row(index + 1))

test('the player leads with her own result, her place and how far the next is', () => {
  const rows = [row(1), row(2), row(3, { mine: true, dps: 397_000 })]
  const lead = leadOf(answer(rows, 212, 3), 'everyone', { max: null, matched: false })
  expect(lead).toEqual({ label: 'Your best', row: rows[2], rank: '#3 of 212', text: ' players, 1,000 DPS behind #2' })
  expect(leadOf(answer([row(1, { mine: true }), row(2)], 2, 1), 'friends', { max: 3, matched: false })).toMatchObject({ rank: '#1 of 2', text: ' among friends with up to 3 extra copies, in front' })
  expect(leadOf(answer([row(1, { mine: true })], 1, 1), 'everyone', { max: null, matched: true }).text).toBe(' players with matching stats, in front')
})

test('without a result of her own the best leads, and it is said', () => {
  const rows = [row(1), row(2)]
  expect(leadOf(answer(rows, 2), 'friends', { max: null, matched: false })).toEqual({ label: 'The best', row: rows[0], rank: null, text: 'The best of 2 results. You have none with this team here.' })
  expect(leadOf(answer([row(1)], 1), 'everyone', { max: 0, matched: true }).text).toBe('The best of 1 result with no extra copies and with matching stats. You have none with this team here.')
  expect(leadOf(answer([], 0), 'everyone', { max: null, matched: false }).row).toBeNull()
})

test('where her best has no check, Everyone says that it is why she has no place', () => {
  const none = { max: null, matched: false }
  expect(leadOf(answer([row(1), row(2)], 2), 'everyone', none, 'none').text).toBe('The best of 2 results. Your best with this team has no check from the map, so it is not in this ranking.')
  // Under a filter the filter may be why, so nothing is claimed.
  expect(leadOf(answer([row(1)], 1), 'everyone', { max: 3, matched: false }, 'none').text).toContain('You have none with this team here.')
})

test('the table shows six, then the place around her own', () => {
  const rows = upTo(40)
  rows[31] = { ...rows[31], mine: true }
  expect(places(tableOf(rows, 40, false).rows)).toEqual([1, 2, 3, 4, 5, 6, '...', 31, 32, 33])
  expect(tableOf(rows, 40, false).more).toBe('Show all 40')
  expect(places(tableOf(rows, 40, true).rows)).toHaveLength(40)
  expect(tableOf(rows, 40, true).more).toBe('Show fewer')
  // Her own among the first: no gap, and no button where there is nothing more.
  expect(places(tableOf([row(1), row(2, { mine: true })], 2, false).rows)).toEqual([1, 2])
  expect(tableOf([row(1)], 1, false).more).toBeNull()
  // Her own just after the sixth has no gap before it.
  const near = upTo(12)
  near[6] = { ...near[6], mine: true }
  expect(places(tableOf(near, 12, false).rows)).toEqual([1, 2, 3, 4, 5, 6, 7, 8])
})

test('the server sends the first 100 and her neighbours: the places left out are shown as a gap', () => {
  const rows = [...upTo(100), row(149), row(150, { mine: true }), row(151)]
  expect(places(tableOf(rows, 400, true).rows).slice(98)).toEqual([99, 100, '...', 149, 150, 151])
  expect(tableOf(rows, 400, false).more).toBe('Show the first 100')
})

test('a build is marked in one of three ways, each with a sentence', () => {
  expect(buildMark(row(1), 'everyone')).toEqual([{ text: '✓ Stats match', ok: true, title: 'CRIT Rate, CRIT DMG and Energy Recharge on the Report page are those HoYoLAB has for this build.' }])
  expect(buildMark(row(1, { matched: false }), 'everyone')[0]).toMatchObject({ text: 'Stats differ', ok: false, title: 'The stats differ from what HoYoLAB had: the build may have been changed since.' })
  expect(buildMark(row(1, { matched: null }), 'everyone')[0].title).toBe('The stats could not be compared with what HoYoLAB had.')
  expect(buildMark(row(1, { checked: false }), 'friends').map((mark) => mark.text)).toEqual(['✓ Stats match', 'Not checked'])
  expect(buildMark(row(1, { checked: false }), 'friends')[1].title).toBe('No check from the map proves the numbers of this result.')
  expect(buildMark(row(1, { checked: false }), 'everyone')).toHaveLength(1)
})

test('a dot has one of four colours by its extra copies', () => {
  expect([0, 1, 3, 4, 8, 9, 30].map(tone)).toEqual([1, 2, 2, 3, 3, 4, 4])
  expect(dotWords(3, 546_214, 1)).toBe('#3: 546,214 DPS, 1 extra copy')
  expect(dotWords(1, 1_000, 0)).toBe('#1: 1,000 DPS, 0 extra copies')
})

const many = (count: number): [number, number][] => Array.from({ length: count }, (_, index) => [400_000 - index * 200, index % 12])

test('the dots stand inside the chart by their DPS, stacked, the player marked', () => {
  const drawn = swarm(many(1000), 900, 190, { place: 500, dps: many(1000)[499][0] })
  expect(drawn.dots).toHaveLength(999) // hers is drawn as the mark
  expect(drawn.mine).not.toBeNull()
  for (const dot of drawn.dots) {
    expect(dot.cx).toBeGreaterThanOrEqual(0)
    expect(dot.cx).toBeLessThanOrEqual(900)
    expect(dot.cy).toBeGreaterThanOrEqual(0)
    expect(dot.cy).toBeLessThanOrEqual(190)
  }
  expect(drawn.dots[0].cx).toBeGreaterThan(drawn.dots[drawn.dots.length - 1].cx)
  expect(drawn.ticks.length).toBeGreaterThan(1)
  expect(drawn.ticks.length).toBeLessThan(10)
})

test('a player below the thousand dots sent is still marked, and one with no result is not', () => {
  const low = swarm(many(20), 900, 190, { place: 1400, dps: 10_000 })
  expect(low.dots).toHaveLength(20)
  expect(low.mine!.cx).toBeLessThan(Math.min(...low.dots.map((dot) => dot.cx)))
  expect(swarm(many(20), 900, 190, null).mine).toBeNull()
  expect(swarm([[5_000, 0]], 900, 190, null).dots).toHaveLength(1)
})

test('Everyone misses what has no check, or one the server did not take, and nothing where one stands', () => {
  const [team] = RESULTS.teams
  const plain = { ...team.tests[0], counts: true, hidden: false, check: null }
  const checked = { ...plain, check: '4825260363229385' }
  expect(missingCheck({ ...team, tests: [plain] }, [])).toBe('none')
  expect(missingCheck({ ...team, tests: [plain, checked] }, [])).toBeNull()
  expect(missingCheck({ ...team, tests: [plain, checked] }, [checked.id])).toBe('late')
  expect(missingCheck({ ...team, tests: [plain, { ...checked, hidden: true }] }, [])).toBe('none')
  expect(missingCheck({ ...team, tests: [{ ...plain, counts: false }] }, [])).toBeNull()
})
