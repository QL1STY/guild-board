/*
 * What the Results page says of the results it is given (the plan of the Results page, part 1, part C): the ranking of one's
 * own teams, a team's history, a month, and the words for a reading (contract R6). No React here.
 */

import { monthTitle } from '../../charts/months.ts'
import { dayMonth, MONTHS, num } from '../../format.ts'
import type { MapResult, MapResultMessage, ResultBuild, ResultTeam, TeamCharacter } from '../../resultstypes.ts'
import type { Element } from '../../types.ts'

const two = (value: number) => String(value).padStart(2, '0')

/** The day of an instant in the PC's own time, as the core writes a day: "2026-12-22". */
export function isoDay(at: Date | string): string {
  const then = new Date(at)
  return `${then.getFullYear()}-${two(then.getMonth() + 1)}-${two(then.getDate())}`
}

/** The time of an instant in the PC's own time: "20:06". */
export function clockOf(instant: string): string {
  const then = new Date(instant)
  return `${two(then.getHours())}:${two(then.getMinutes())}`
}

/** The day of a test: the day the map wrote on the page, or, where it could not be read, the day it was read. */
export const testDay = (result: MapResult): string => result.day ?? isoDay(result.read_at)

/** A team's tests that count, the oldest first. */
function counting(team: ResultTeam): MapResult[] {
  return team.tests.filter((test) => test.counts).reverse()
}

const highest = (tests: readonly MapResult[]): MapResult | null =>
  tests.reduce<MapResult | null>((best, test) => (best === null || test.dps > best.dps ? test : best), null)

export type Row = { team: ResultTeam; best: MapResult }

/**
 * The ranking of one's own teams: the best test of each that counts, the highest first. `max` keeps the tests with that many
 * extra copies at most (one whose builds are unknown is then left out), `find` the teams with a character of that name.
 */
export function ranking(teams: readonly ResultTeam[], max: number | null, find: string): Row[] {
  const wanted = find.trim().toLowerCase()
  const rows: Row[] = []
  for (const team of teams) {
    if (wanted !== '' && !team.characters.some((one) => one.name.toLowerCase().includes(wanted))) continue
    const tests = counting(team)
    const best = highest(max === null ? tests : tests.filter((test) => test.extra !== null && test.extra <= max))
    if (best !== null) rows.push({ team, best })
  }
  return rows.sort((a, b) => b.best.dps - a.best.dps)
}

/** What changed in the builds from one test to the next: a constellation first, else a weapon. */
function change(before: MapResult, after: MapResult): string | null {
  const paired = after.characters.map((now) => ({ now, then: before.characters.find((one) => one.id === now.id) }))
  for (const { now, then } of paired) {
    if (now.build && then?.build && now.build.constellation > then.build.constellation) return `${now.name} C${now.build.constellation}`
  }
  for (const { now, then } of paired) {
    if (now.build && then?.build && now.build.weapon.name !== then.build.weapon.name) return `New weapon for ${now.name}`
  }
  return null
}

export type Point = { result: MapResult; note: string | null; record: boolean }

/** A team's tests that count, from the oldest, each with the change that came with it; the highest is the record. */
export function history(team: ResultTeam): Point[] {
  const tests = counting(team)
  const best = highest(tests)
  return tests.map((result, index) => ({ result, note: index === 0 ? null : change(tests[index - 1], result), record: result === best }))
}

/** "2026-12" as "December"; with its year where the months beside it are of more than one year. */
export function monthLabel(month: string, among: readonly string[] = []): string {
  const title = monthTitle(month)
  return new Set(among.map((each) => each.slice(0, 4))).size > 1 ? title : title.split(' ')[0]
}

/** The months with a test that counts, the oldest first: the newest twelve. */
export function monthsOf(teams: readonly ResultTeam[]): string[] {
  const months = new Set(teams.flatMap((team) => counting(team).map((test) => testDay(test).slice(0, 7))))
  return [...months].sort().slice(-12)
}

export type Week = { label: string; dps: number | null }
export type Summed = TeamCharacter & { damage: number }

export type Month = {
  best: { result: MapResult; team: ResultTeam } | null
  /** The first test of the best's team in the month, with its day. */
  first: (MapResult & { day: string }) | null
  count: number
  teamsTried: number
  records: number
  biggest: { hit: number; name: string } | null
  weeks: Week[]
  weeksLine: string
  characters: Summed[]
  elements: { element: Element; damage: number; share: number }[]
  luck: { hits: number; expected: number; words: string } | null
}

/** The month's weeks from Monday, cut to the month and to `end`, the last day there is anything to say of. */
function weekSpans(month: string, end: string): [number, number][] {
  const [year, number] = month.split('-').map(Number)
  const length = new Date(Date.UTC(year, number, 0)).getUTCDate()
  const last = end.slice(0, 7) === month ? Number(end.slice(8)) : length
  const spans: [number, number][] = []
  for (let day = 1; day <= last; day += 1) {
    if (day === 1 || new Date(Date.UTC(year, number - 1, day)).getUTCDay() === 1) spans.push([day, day])
    else spans[spans.length - 1][1] = day
  }
  return spans
}

export function summaryOf(teams: readonly ResultTeam[], month: string, today: string): Month {
  const inMonth = (test: MapResult) => testDay(test).startsWith(month)
  const tried = teams.map((team) => ({ team, all: counting(team) })).filter((one) => one.all.some(inMonth))
  const tests = tried.flatMap(({ team, all }) => all.filter(inMonth).map((result) => ({ team, result })))
  const best = tests.reduce<(typeof tests)[number] | null>((found, one) => (found === null || one.result.dps > found.result.dps ? one : found), null)
  const first = best === null ? null : (counting(best.team).find(inMonth) ?? null)

  let records = 0
  for (const { all } of tried) {
    let record: number | null = null
    for (const test of all) {
      if (record !== null && test.dps > record && inMonth(test)) records += 1
      record = record === null ? test.dps : Math.max(record, test.dps)
    }
  }

  const characters = new Map<number, Summed>()
  let biggest: Month['biggest'] = null
  let crits = 0
  let hits = 0
  let expected = 0
  for (const { team, result } of tests) {
    for (const one of result.characters) {
      const who = team.characters.find((character) => character.id === one.id)
      if (who !== undefined) {
        const summed = characters.get(one.id) ?? { ...who, damage: 0 }
        summed.damage += one.damage
        characters.set(one.id, summed)
      }
      if (biggest === null || one.biggest_hit > biggest.hit) biggest = { hit: one.biggest_hit, name: one.name }
      crits += one.crits
      hits += one.hits
      expected += (one.hits * Math.min(100, one.crit_rate)) / 100
    }
  }

  const elements = new Map<Element, number>()
  for (const one of characters.values()) elements.set(one.element, (elements.get(one.element) ?? 0) + one.damage)
  const total = [...elements.values()].reduce((sum, damage) => sum + damage, 0)

  const short = MONTHS[Number(month.slice(5)) - 1]
  // The map's day can be ahead of this PC's: a test of tomorrow is in a week too.
  const end = tests.map((one) => testDay(one.result)).reduce((late, day) => (day > late ? day : late), today)
  const weeks = weekSpans(month, end).map(([from, to]) => {
    const found = highest(tests.map((one) => one.result).filter((test) => {
      const day = Number(testDay(test).slice(8))
      return day >= from && day <= to
    }))
    return { label: from === to ? `${from} ${short}` : `${from} to ${to} ${short}`, dps: found?.dps ?? null }
  })
  const tested = weeks.filter((week): week is { label: string; dps: number } => week.dps !== null)
  // Said of weeks that follow one another: an empty one between them is no better than the one before.
  const from = weeks.findIndex((week) => week.dps !== null)
  const inARow = weeks.slice(from, from + tested.length).every((week) => week.dps !== null)
  const rising = tested.length > 1 && inARow && tested.every((week, index) => index === 0 || week.dps > tested[index - 1].dps)
  const top = tested.reduce<(typeof tested)[number] | null>((found, week) => (found === null || week.dps > found.dps ? week : found), null)

  const luck = hits === 0 ? null : { hits: (100 * crits) / hits, expected: (100 * expected) / hits }
  return {
    best,
    first: first === null ? null : { ...first, day: testDay(first) },
    count: tests.length,
    teamsTried: tried.length,
    records,
    biggest,
    weeks,
    weeksLine: rising ? 'Every week was better than the one before.' : top === null ? 'No test this month.' : `Your best week was ${top.label}.`,
    characters: [...characters.values()].sort((a, b) => b.damage - a.damage).slice(0, 8),
    elements: [...elements].sort((a, b) => b[1] - a[1]).map(([element, damage]) => ({ element, damage, share: (100 * damage) / total })),
    luck: luck === null ? null : {
      ...luck,
      words: luck.hits - luck.expected > 2 ? 'Luckier than your stats.' : luck.expected - luck.hits > 2 ? 'Less lucky than your stats.' : 'About what your stats say.',
    },
  }
}

/** A weapon under a face, by its name: a 5★ with its refinement from the second copy, any other always with it. */
export function weaponLine(weapon: ResultBuild['weapon']): string {
  return weapon.rarity < 5 || weapon.refinement > 1 ? `${weapon.name} R${weapon.refinement}` : weapon.name
}

export type Said = {
  title: string
  /** The number shown large, with the team's faces; null where there is only the sentence. */
  dps: number | null
  text: string
}

/**
 * The words for what became of a reading (contract R6, the mockup's). `from`: the key, pressed over the game, or a picture
 * added on the page, which is not told to press the key.
 */
export function said(message: MapResultMessage, from: 'key' | 'picture' = 'key'): Said {
  const { outcome, dps, by, best, at, place, players } = message
  // The server's answer to what went up (contract Q4), where it came in time.
  const now = place && players ? ` Now #${num(place)} of ${num(players)} among everyone with this team.` : ''
  switch (outcome) {
    case 'record':
      return { title: 'New record with this team', dps, text: `${by === null ? 'Your first result with this team.' : `+${num(by)} on your best.`}${now}` }
    case 'kept':
      return {
        title: 'Result kept',
        dps,
        text: `${by === null || best === null ? 'Your record with this team stands.' : `${num(by)} under your record with this team, ${num(best)}.`}${now}`,
      }
    case 'not_ranked':
      return { title: 'Kept, not ranked', dps, text: 'The rankings take a whole test of your own, 60 s on one target.' }
    case 'known': {
      const read = at === null ? '' : `, read on ${dayMonth(isoDay(at))} at ${clockOf(at)}`
      return { title: 'You have this result already', dps: null, text: `${dps === null ? 'This result' : `${num(dps)} DPS`}${read}.` }
    }
    case 'no_report':
      return {
        title: from === 'key' ? 'No result on the screen' : 'No result in the picture',
        dps: null,
        text: from === 'key' ? 'Open Report in the map after a test, then press the key again.' : 'Take a screenshot with Report open in the map after a test.',
      }
    case 'unreadable':
      return {
        title: 'The result could not be read',
        dps: null,
        text: `Some numbers on the page were not clear. Nothing was kept. ${from === 'key' ? 'Press the key again when nothing covers the page.' : 'Try a screenshot where nothing covers the page.'}`,
      }
    case 'no_picture':
      return { title: 'The screen could not be read', dps: null, text: 'Windows gave no picture. A game in full screen can be the cause: borderless works.' }
  }
}

/** What a character of a result had, by the character's id (Who). */
export const builtIn = (result: MapResult) => (id: number) => result.characters.find((one) => one.id === id)?.build ?? null
