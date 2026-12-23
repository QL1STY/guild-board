import { expect, test } from 'vitest'

import { RESULTS } from '../../fixtures/results.ts'
import type { MapResultMessage } from '../../resultstypes.ts'
import { history, monthsOf, ranking, said, summaryOf, weaponLine } from './resultsview.ts'

const [pyro, hydro, electro] = RESULTS.teams

test('the ranking has the best counting result of each team, the highest first', () => {
  const rows = ranking(RESULTS.teams, null, '')
  expect(rows.map((row) => row.best.dps)).toEqual([346_910, 118_600, 99_870])
  expect(rows[0].team).toBe(electro)
})

test('the extra copies filter takes each team at its best within the limit, and leaves out a team with none', () => {
  // Anastasya C2 R2 with Yae Miko C1 is four extra copies; her C1 and C0 tests are three and two.
  const three = ranking(RESULTS.teams, 3, '')
  expect(three.map((row) => row.best.dps)).toEqual([305_700, 118_600, 99_870])
  expect(ranking(RESULTS.teams, 0, '').map((row) => row.team)).toEqual([pyro])
})

test('finding a character keeps the teams that have one of that name', () => {
  expect(ranking(RESULTS.teams, null, ' fisch').map((row) => row.team)).toEqual([pyro])
  expect(ranking(RESULTS.teams, null, 'zzz')).toEqual([])
})

test("a team's history is its counting tests from the oldest, with the change that came with a test", () => {
  const points = history(electro)
  expect(points).toHaveLength(12)
  expect(points[0].result.dps).toBe(214_300)
  expect(points[0].note).toBeNull()
  expect(points.filter((point) => point.note !== null).map((point) => [point.result.day, point.note])).toEqual([
    ['2026-12-09', 'Anastasya C1'],
    ['2026-12-16', 'New weapon for Odette'],
    ['2026-12-20', 'Anastasya C2'],
  ])
  expect(points.filter((point) => point.record).map((point) => point.result.dps)).toEqual([346_910])
})

test('the months are those with a test that counts, the oldest first', () => {
  expect(monthsOf(RESULTS.teams)).toEqual(['2026-11', '2026-12'])
  expect(monthsOf([])).toEqual([])
})

test('a month is summed up from its counting tests', () => {
  const month = summaryOf(RESULTS.teams, '2026-12', '2026-12-22')
  expect(month.best?.result.dps).toBe(346_910)
  expect(month.first?.day).toBe('2026-12-04')
  expect(month.count).toBe(17)
  expect(month.teamsTried).toBe(3)
  // A first test of a team breaks no record; November's two count for what December beat.
  expect(month.records).toBe(11)
  expect(month.biggest).toEqual({ hit: Math.round(346_910 * 0.63 * 3.1), name: 'Anastasya' })
  expect(month.weeks.map((week) => [week.label, week.dps])).toEqual([
    ['1 to 6 Dec', 259_410], ['7 to 13 Dec', 288_120], ['14 to 20 Dec', 334_480], ['21 to 22 Dec', 346_910],
  ])
  expect(month.weeksLine).toBe('Every week was better than the one before.')
  expect(month.characters).toHaveLength(8)
  expect(month.characters[0].name).toBe('Anastasya')
  expect(month.elements[0].element).toBe('Cryo')
  expect(month.elements.reduce((sum, one) => sum + one.share, 0)).toBeCloseTo(100)
  expect(month.luck?.words).toBeDefined()
})

test('a week with no test has no number, and the line names the best week', () => {
  const month = summaryOf([hydro], '2026-12', '2026-12-31')
  expect(month.weeks.map((week) => week.dps)).toEqual([88_400, 97_250, 118_600, 109_480, null])
  expect(month.weeksLine).toBe('Your best week was 14 to 20 Dec.')
})

test('weeks that rise with an empty one between them are not each better than the one before', () => {
  const [first, , , fourth] = summaryOf([hydro], '2026-12', '2026-12-31').weeks
  expect(first.dps).toBeLessThan(fourth.dps!)
  const tests = hydro.tests.filter((test) => test.dps === first.dps || test.dps === fourth.dps)
  expect(tests).toHaveLength(2)
  expect(summaryOf([{ ...hydro, tests }], '2026-12', '2026-12-31').weeksLine).toBe('Your best week was 21 to 27 Dec.')
})

test('a test the map dates after today is in a week as well', () => {
  const [newest] = electro.tests
  const month = summaryOf([{ ...electro, tests: [{ ...newest, day: '2026-12-23' }] }], '2026-12', '2026-12-22')
  expect(month.weeks.at(-1)).toEqual({ label: '21 to 23 Dec', dps: newest.dps })
})

test('a weapon is named, with the refinement of a 4 star always and of a 5 star from the second copy', () => {
  expect(weaponLine({ name: 'Silverdawn', rarity: 5, refinement: 1 })).toBe('Silverdawn')
  expect(weaponLine({ name: 'Silverdawn', rarity: 5, refinement: 2 })).toBe('Silverdawn R2')
  expect(weaponLine({ name: 'Deathmatch', rarity: 4, refinement: 5 })).toBe('Deathmatch R5')
  expect(weaponLine({ name: 'Deathmatch', rarity: 4, refinement: 1 })).toBe('Deathmatch R1')
})

const message = (changes: Partial<MapResultMessage>): MapResultMessage => ({
  outcome: 'record', dps: 396_649, characters: [1], by: 12_480, best: 396_649, at: null, ...changes,
})

test('what became of a reading is said in plain words', () => {
  expect(said(message({}))).toEqual({ title: 'New record with this team', dps: 396_649, text: '+12,480 on your best.' })
  expect(said(message({ by: null })).text).toBe('Your first result with this team.')
  expect(said(message({ outcome: 'kept', dps: 122_844, by: 8_206, best: 131_050 }))).toEqual({
    title: 'Result kept', dps: 122_844, text: '8,206 under your record with this team, 131,050.',
  })
  expect(said(message({ outcome: 'not_ranked' }))).toMatchObject({
    title: 'Kept, not ranked', text: 'The rankings take a whole test of your own, 60 s on one target.',
  })
  const known = said(message({ outcome: 'known', at: '2026-12-22T20:06:00+00:00' }))
  expect(known.title).toBe('You have this result already')
  expect(known.dps).toBeNull()
  expect(known.text).toMatch(/^396,649 DPS, read on 2[23] Dec at \d\d:\d\d\.$/)
  expect(said(message({ outcome: 'no_report' }))).toEqual({
    title: 'No result on the screen', dps: null, text: 'Open Report in the map after a test, then press the key again.',
  })
  expect(said(message({ outcome: 'unreadable' })).text).toBe(
    'Some numbers on the page were not clear. Nothing was kept. Press the key again when nothing covers the page.',
  )
  expect(said(message({ outcome: 'no_picture' }))).toEqual({
    title: 'The screen could not be read', dps: null, text: 'Windows gave no picture. A game in full screen can be the cause: borderless works.',
  })
})

test('a screenshot added on the page is not told to press the key', () => {
  expect(said(message({ outcome: 'no_report' }), 'picture').text).toBe('Take a screenshot with Report open in the map after a test.')
  expect(said(message({ outcome: 'unreadable' }), 'picture').text).toBe(
    'Some numbers on the page were not clear. Nothing was kept. Try a screenshot where nothing covers the page.',
  )
})

test('a result that went up says its place among everyone with the team', () => {
  expect(said(message({ place: 32, players: 212 })).text).toBe('+12,480 on your best. Now #32 of 212 among everyone with this team.')
  expect(said(message({ outcome: 'kept', dps: 122_844, by: 8_206, best: 131_050, place: 1, players: 2 })).text).toBe(
    '8,206 under your record with this team, 131,050. Now #1 of 2 among everyone with this team.',
  )
  expect(said(message({ place: null, players: null })).text).toBe('+12,480 on your best.')
  expect(said(message({ outcome: 'no_report', place: 3, players: 4 })).text).toBe('Open Report in the map after a test, then press the key again.')
})
