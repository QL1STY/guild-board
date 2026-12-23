/*
 * One test of a team beside another: which two, and the numbers of the first with what each is above or below the second.
 * No React here.
 */

import { dayMonth, num } from '../../format.ts'
import type { MapResult, ReportNumbers, ResultBuild, ResultTeam } from '../../resultstypes.ts'
import { clockOf, isoDay, testDay, weaponLine } from './resultsview.ts'

/** The place in `across` nearest to `x`, or -1 where there is none. */
export function nearest(across: readonly number[], x: number): number {
  return across.reduce((best, at, index) => (best < 0 || Math.abs(at - x) < Math.abs(across[best] - x) ? index : best), -1)
}

/**
 * The test that `test` is compared with: the one `picked`, else the one of its kind before it (as long, on as many targets, as whole).
 * Null where none is wanted (`picked` null), and for the first of its kind.
 */
export function otherOf(team: ResultTeam, test: MapResult, picked: string | null | undefined): MapResult | null {
  if (picked === null) return null
  const found = team.tests.find((one) => one.id === picked && one.id !== test.id)
  const earlier = team.tests.slice(team.tests.findIndex((one) => one.id === test.id) + 1)
  return found ?? earlier.find((one) => one.window === test.window && one.targets === test.targets && one.whole === test.whole) ?? null
}

/** "22 Dec, 13:05": the test's day, with the time it was read where that was the same day. */
export function testName(test: MapResult): string {
  const day = testDay(test)
  return isoDay(test.read_at) === day ? `${dayMonth(day)}, ${clockOf(test.read_at)}` : dayMonth(day)
}

export type Change = { text: string; way: 'up' | 'dn' | 'same' }

const percentOf = (value: number) => `${value.toFixed(1)}%`

/** What `now` is above or below `before`, as it is written beside `now`. */
export function differenceOf(now: number, before: number, percent = false): Change {
  const by = now - before
  const text = percent ? percentOf(Math.abs(by)) : num(Math.abs(Math.round(by)))
  if (text === (percent ? '0.0%' : '0')) return { text: '=', way: 'same' }
  return by > 0 ? { text: `+${text}`, way: 'up' } : { text: `−${text}`, way: 'dn' }
}

export type Stat = { label: string; value: string; change: Change | null }

const stat = (label: string, now: number, before: number | undefined, percent = false): Stat => ({
  label,
  value: percent ? percentOf(now) : num(now),
  change: before === undefined ? null : differenceOf(now, before, percent),
})

const critShare = (one: { crits: number; hits: number }) => (one.hits === 0 ? 0 : (100 * one.crits) / one.hits)
const biggest = (test: MapResult) => Math.max(0, ...test.characters.map((one) => one.biggest_hit))

/** The numbers of the whole team in a test. */
export const totalsOf = (test: MapResult, other: MapResult | null): Stat[] => [
  stat('DPS', test.dps, other?.dps),
  stat('Damage', test.damage, other?.damage),
  stat('Hits that crit', critShare(test), other === null ? undefined : critShare(other), true),
  stat('Biggest hit', biggest(test), other === null ? undefined : biggest(other)),
]

/** The numbers of one character in a test, as the Report page has them. */
export const statsOf = (one: ReportNumbers, other: ReportNumbers | undefined): Stat[] => [
  stat('Damage', one.damage, other?.damage),
  stat('Biggest hit', one.biggest_hit, other?.biggest_hit),
  stat('Hits that crit', critShare(one), other === undefined ? undefined : critShare(other), true),
  stat('CRIT Rate', one.crit_rate, other?.crit_rate, true),
  stat('CRIT DMG', one.crit_dmg, other?.crit_dmg, true),
  stat('ATK', one.atk, other?.atk),
  stat('Max HP', one.max_hp, other?.max_hp),
  stat('Recharge', one.energy_recharge, other?.energy_recharge, true),
]

const setsLine = (sets: ResultBuild['sets']) => sets.map((set) => `${set.pieces} ${set.name}`).join(' and ')

/** What of a build was another in the other test: "C1, Favonius Sword R5"; null where nothing was, or where one of the two is unknown. */
export function buildBefore(now: ResultBuild | null, then: ResultBuild | null | undefined): string | null {
  if (now === null || !then) return null
  const words = []
  if (then.constellation !== now.constellation) words.push(`C${then.constellation}`)
  if (weaponLine(then.weapon) !== weaponLine(now.weapon)) words.push(weaponLine(then.weapon))
  if (setsLine(then.sets) !== setsLine(now.sets)) words.push(setsLine(then.sets) || 'no artifact set')
  return words.length === 0 ? null : words.join(', ')
}
