/*
 * What the rankings of Friends and Everyone say of the answers they are given (the plan of the Results page, part 2,
 * contract Q5): the player's place, the table's rows, the marks and where the dots stand. No React here.
 */

import { num } from '../../format.ts'
import type { RankRow, RankScope, RankTeamAnswer, ResultTeam } from '../../resultstypes.ts'

/** The filters a ranking is read under: the most extra copies (null: any), and only those whose stats match. */
export type Filters = { max: number | null; matched: boolean }

/** The words of the filter of extra copies after "with": nothing while any number counts. */
export const withExtra = (max: number | null) => (max === null ? '' : max === 0 ? ' with no extra copies' : ` with up to ${max} extra copies`)

/** What others see of a shared result, said beside each switch (contract Q5). */
export const SHARE_WORDS: Record<RankScope, string> = {
  friends: 'Friends see your results beside theirs.',
  everyone: 'All players see your name and tag, your team with its constellations and weapons, and your best result with it.',
}

export type Lead = {
  label: 'Your best' | 'The best'
  /** The result the hero shows: the player's own, else the first; null where there is none. */
  row: RankRow | null
  /** "#32 of 212", where the player has a place. */
  rank: string | null
  text: string
}

/** The words of both filters after what they narrow: nothing where there is none. */
function under({ max, matched }: Filters): string {
  const copies = withExtra(max)
  return matched ? `${copies}${copies === '' ? '' : ' and'} with matching stats` : copies
}

/** Why the player, who shares with everyone and has results with this team, has no place in Everyone (`missingCheck`). */
const MISSING = {
  none: 'Your best with this team has no check from the map, so it is not in this ranking.',
  late: 'The server takes a check within a day of the test. Yours with this team came later, so it is not in this ranking.',
}

/** `missing`: what keeps the player's own results with this team out of Everyone, or null. */
export function leadOf(answer: RankTeamAnswer, scope: RankScope, filters: Filters, missing: keyof typeof MISSING | null = null): Lead {
  const mine = answer.rows.find((one) => one.mine)
  const place = answer.my_place
  if (mine !== undefined && place !== null) {
    const above = answer.rows.find((one) => one.place === place - 1)
    const behind = place === 1 ? ', in front' : above === undefined ? '' : `, ${num(above.dps - mine.dps)} DPS behind #${num(above.place)}`
    const whose = scope === 'friends' ? ' among friends' : ' players'
    return { label: 'Your best', row: mine, rank: `#${num(place)} of ${num(answer.players)}`, text: `${whose}${under(filters)}${behind}` }
  }
  const results = answer.players === 1 ? '1 result' : `${num(answer.players)} results`
  const filtered = filters.max !== null || filters.matched
  const own =
    missing !== null && scope === 'everyone' && !filtered
      ? MISSING[missing]
      : 'You have none with this team here.'
  return { label: 'The best', row: answer.rows[0] ?? null, rank: null, text: `The best of ${results}${under(filters)}. ${own}` }
}

/** How many rows show before "Show all", besides the player's own with one on each side. */
const SHOWN = 6

/**
 * The table's rows, a null where places are left out between two of them: the first six and the player's own with one on
 * each side, or all the server sent. `more` is the button under the table, or null where there is nothing more to show.
 */
export function tableOf(rows: readonly RankRow[], players: number, full: boolean): { rows: (RankRow | null)[]; more: string | null } {
  const me = rows.findIndex((one) => one.mine)
  const short = rows.filter((_, index) => index < SHOWN || (me >= 0 && Math.abs(index - me) <= 1))
  const shown: (RankRow | null)[] = []
  let before: RankRow | null = null
  for (const row of full ? rows : short) {
    if (before !== null && row.place > before.place + 1) shown.push(null)
    shown.push(row)
    before = row
  }
  const all = players > rows.length ? 'Show the first 100' : `Show all ${num(rows.length)}`
  return { rows: shown, more: rows.length <= short.length ? null : full ? 'Show fewer' : all }
}

export type Mark = { text: string; ok: boolean; title: string }

/**
 * Why Everyone, which takes a result with a check alone, has none of what the player may show with a team: `none` has one, or
 * the server did not take those there are (`late`). null where one stands, or there is nothing to show.
 */
export function missingCheck(team: ResultTeam, unchecked: readonly string[]): 'none' | 'late' | null {
  const seen = team.tests.filter((test) => test.counts && !test.hidden)
  if (seen.length === 0 || seen.some((test) => test.check != null && !unchecked.includes(test.id))) return null
  return seen.some((test) => test.check != null) ? 'late' : 'none'
}

/** What a row's Build cell says. In Friends a result without the map's check is said to be so. */
export function buildMark(row: RankRow, scope: RankScope): Mark[] {
  const marks: Mark[] = [
    row.matched === true
      ? { text: '✓ Stats match', ok: true, title: 'CRIT Rate, CRIT DMG and Energy Recharge on the Report page are those HoYoLAB has for this build.' }
      : {
          text: row.matched === false ? 'Stats differ' : 'Not compared',
          ok: false,
          title:
            row.matched === false
              ? 'The stats differ from what HoYoLAB had: the build may have been changed since.'
              : 'The stats could not be compared with what HoYoLAB had.',
        },
  ]
  if (scope === 'friends' && !row.checked) {
    marks.push({ text: 'Not checked', ok: false, title: 'No check from the map proves the numbers of this result.' })
  }
  return marks
}

/** The dot's colour, one of four, by the team's extra copies. */
export const tone = (extra: number): 1 | 2 | 3 | 4 => (extra === 0 ? 1 : extra <= 3 ? 2 : extra <= 8 ? 3 : 4)

export const dotWords = (place: number, dps: number, extra: number) =>
  `#${num(place)}: ${num(dps)} DPS, ${extra} extra ${extra === 1 ? 'copy' : 'copies'}`

export type Dot = { place: number; dps: number; extra: number; cx: number; cy: number }

export type Swarm = {
  dots: Dot[]
  radius: number
  mine: { place: number; dps: number; cx: number; cy: number } | null
  ticks: { x: number; label: string }[]
}

/** The room under the dots for the axis and its words, and over them for the player's name. */
const FOOT = 30
const HEAD = 32
const STEPS = [1_000, 2_000, 5_000, 10_000, 20_000, 25_000, 50_000, 100_000, 200_000, 500_000, 1_000_000, 5_000_000]

/**
 * Where each player's dot stands: across by DPS, in narrow columns stacked from the axis, the fewest extra copies lowest.
 * `dots` are the highest first, so a dot's place is its index and one. The player's own (`mine`) takes her place's dot,
 * or a room of its own where she is below those sent.
 */
export function swarm(dots: readonly [number, number][], width: number, height: number, mine: { place: number; dps: number } | null): Swarm {
  const own = mine === null ? -1 : mine.place <= dots.length ? mine.place - 1 : dots.length
  const all = dots.map(([dps, extra], index) => ({ place: index + 1, dps, extra }))
  if (mine !== null) all[own] = { place: mine.place, dps: mine.dps, extra: own < dots.length ? dots[own][1] : 0 }
  if (all.length === 0) return { dots: [], radius: 0, mine: null, ticks: [] }
  let low = all[0].dps
  let high = all[0].dps
  for (const one of all) {
    low = Math.min(low, one.dps)
    high = Math.max(high, one.dps)
  }
  low *= 0.97
  high = high * 1.02 || 1
  const x = (dps: number) => 8 + ((width - 16) * (dps - low)) / (high - low)
  const slot = all.length > 700 ? 5.4 : all.length > 400 ? 7 : 9.4
  const columns = Math.max(1, Math.floor((width - 16) / slot))
  const columnOf = (dps: number) => Math.max(0, Math.min(columns - 1, Math.floor((x(dps) - 8) / slot)))
  const counts = new Array<number>(columns).fill(0)
  for (const one of all) counts[columnOf(one.dps)] += 1
  const up = Math.min(slot, (height - FOOT - HEAD) / Math.max(...counts))
  const stacked = new Array<number>(columns).fill(0)
  const placed = new Array<Dot>(all.length)
  for (const index of all.map((_, i) => i).sort((a, b) => all[a].extra - all[b].extra)) {
    const column = columnOf(all[index].dps)
    placed[index] = { ...all[index], cx: 8 + (column + 0.5) * slot, cy: height - FOOT - up * (0.5 + stacked[column]) }
    stacked[column] += 1
  }
  const step = STEPS.find((one) => (high - low) / one < 9) ?? STEPS[STEPS.length - 1]
  const ticks: Swarm['ticks'] = []
  for (let value = Math.ceil(low / step) * step; value < high; value += step) ticks.push({ x: x(value), label: `${num(value / 1000)}K` })
  return {
    dots: placed.filter((_, index) => index !== own),
    radius: Math.max(1.6, Math.min(slot, up * 1.25) * 0.43),
    mine: own < 0 ? null : placed[own],
    ticks,
  }
}
