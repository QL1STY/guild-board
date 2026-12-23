import { describe, expect, test } from 'vitest'
import type { BoardModel, CheckInModel, NextUpItem } from '../types.ts'
import {
  ageWords, checkinLine, commissionsTile, expeditionTile, headerDate, isOld, isOldReading, nextUpList, offlineLine, realmTile, resetRows,
  resinView, syncSheet, transformerTile, when,
} from './todayview.ts'

/** Tuesday 13 October 2026, 14:10, in the runner's own time, as the phone shows times. */
const NOW = new Date(2026, 9, 13, 14, 10)
const iso = (day: number, hour: number, minute = 0) => new Date(2026, 9, day, hour, minute).toISOString()

type Notes = NonNullable<BoardModel['notes']>
const notes = (over: Partial<Notes> = {}): Notes => ({
  read_at: iso(13, 10), read_today: true, read_this_week: true, resin: 100, resin_max: 200, resin_full_at: iso(14, 2, 24),
  expeditions: [{ icon: null, back_at: null }, { icon: null, back_at: iso(13, 12) }, { icon: null, back_at: iso(13, 15, 30) }],
  expeditions_max: 5, transformer: { ready_at: iso(16, 14) }, realm_currency: 1800, realm_currency_max: 2400,
  realm_currency_full_at: iso(13, 20), commissions_done: 4, commissions_max: 4, boss_discounts_left: 1, boss_discounts_max: 3, ...over,
})

const item = (over: Partial<NextUpItem>): NextUpItem => ({
  kind: 'timer', name: 'Teapot', at: iso(13, 9), ready: false, count: 1, mode: null, icon: null, started_at: null, ...over,
})

test('the header says the day in full', () => {
  expect(headerDate(NOW)).toBe('Tuesday 13 Oct')
})

test('a time today is the clock alone, another day has its weekday', () => {
  expect(when(iso(13, 17, 40), NOW)).toBe('17:40')
  expect(when(iso(14, 2, 24), NOW)).toBe('Wed 02:24')
})

describe('resin', () => {
  test('counts on from the full time, as the core counts it (8 minutes for 1)', () => {
    // 12 h 14 min to go is 734 minutes: ceil(734 / 8) = 92 short of 200.
    expect(resinView(notes(), NOW)).toEqual({ value: 108, max: 200, full: false, fullAt: iso(14, 2, 24) })
  })

  test('is full once its time has come', () => {
    expect(resinView(notes({ resin_full_at: iso(13, 14) }), NOW)).toMatchObject({ value: 200, full: true })
  })

  test('shows a count above the maximum, and never fewer than read', () => {
    expect(resinView(notes({ resin: 230, resin_full_at: null }), NOW)).toMatchObject({ value: 230, full: true })
    expect(resinView(notes({ resin: 110 }), NOW)).toMatchObject({ value: 110, full: false })
  })

  test('stays as read where no full time was', () => {
    expect(resinView(notes({ resin_full_at: null }), NOW)).toEqual({ value: 100, max: 200, full: false, fullAt: null })
  })
})

test('the expeditions tile: a ring each, how many are back, and the next one', () => {
  expect(expeditionTile(notes(), NOW)).toEqual({ slots: ['back', 'back', 'out', 'empty', 'empty'], title: '2 of 3 back', sub: 'Next at 15:30' })
  expect(expeditionTile(notes({ expeditions: [] }), NOW)).toEqual({ slots: ['empty', 'empty', 'empty', 'empty', 'empty'], title: 'None sent', sub: null })
  expect(expeditionTile(notes({ expeditions: null }), NOW)).toEqual({ slots: [], title: 'Not read', sub: 'Comes with the next sync' })
})

test("commissions read before the day's reset are not today's", () => {
  expect(commissionsTile(notes(), NOW)).toEqual({ title: '4 of 4', done: true, sub: null })
  expect(commissionsTile(notes({ commissions_done: 1 }), NOW)).toEqual({ title: '1 of 4', done: false, sub: 'Done today: 1' })
  expect(commissionsTile(notes({ read_today: false }), NOW)).toEqual({ title: 'Not read', done: false, sub: 'Not read since 04:00' })
})

test('realm currency shows the count read until it is full', () => {
  expect(realmTile(notes(), NOW)).toEqual({ title: '1,800', share: 0.75, sub: 'Full at 20:00' })
  expect(realmTile(notes({ realm_currency_full_at: iso(13, 14) }), NOW)).toEqual({ title: '2,400', share: 1, sub: 'Full' })
})

test('the transformer: waiting, ready and not obtained', () => {
  expect(transformerTile(notes(), NOW)).toEqual({ title: 'Fri 14:00', sub: 'Ready in 2 d 23 h', ready: false })
  expect(transformerTile(notes({ transformer: { ready_at: null } }), NOW)).toEqual({ title: 'Ready', sub: null, ready: true })
  expect(transformerTile(notes({ transformer: null }), NOW)).toEqual({ title: 'Not obtained', sub: null, ready: false })
})

test("Next up keeps the core's order and its ready flags, without resets, banners, endgame and events", () => {
  const model = {
    ready: 4,
    items: [
      item({ kind: 'expedition', name: '3 expeditions are back', at: null, ready: true, count: 3 }),
      item({ name: 'Fishing spot', at: iso(12, 14), ready: true }),
      // Its time has passed and the core did not say it is ready: the phone does not decide that.
      item({ name: 'Late', at: iso(13, 14) }),
      item({ kind: 'resin', name: 'Resin full', at: iso(14, 2, 10), started_at: iso(13, 2, 10) }),
      item({ kind: 'daily', name: 'Daily reset', at: iso(14, 4) }),
      item({ kind: 'event', name: 'An event', at: iso(20, 4) }),
    ],
  }
  const list = nextUpList(model, NOW)
  expect(list.meta).toBe('4 ready')
  expect(list.rows.map((row) => [row.name, row.ready, row.sub, row.right])).toEqual([
    ['3 expeditions are back', true, 'Expedition', 'Ready'],
    ['Fishing spot', true, 'Ready since Mon 14:00', 'Ready'],
    ['Late', false, '14:00', 'now'],
    ['Resin full', false, 'Wed 02:10', 'in 12 h 0 min'],
  ])
  expect(list.rows[3].progress).toBe(0.5)
})

test("resets and banners are the core's rows, with the endgame's own result under its name", () => {
  const model = {
    ready: 0,
    items: [
      item({ kind: 'daily', name: 'Daily reset', at: iso(14, 4) }),
      item({ kind: 'banner', name: 'Skirk · Escoffier', at: iso(24, 8) }),
      item({ kind: 'endgame', name: 'Spiral Abyss', mode: 'abyss', at: iso(16, 4) }),
    ],
  }
  const endgame = { read_at: iso(13, 10), not_played: 0, modes: [{ mode: 'abyss' as const, played: true, stale: false, stars: 33, acts: null, acts_of: null, difficulty: null }] }
  expect(resetRows(model, endgame as never, NOW)).toEqual([
    { key: 'daily-0', name: 'Daily reset', sub: 'Wed 04:00', right: 'in 13 h 50 min' },
    { key: 'banner-1', name: 'Skirk · Escoffier', sub: 'Sat 24 Oct, 08:00', right: 'in 10 d 17 h' },
    { key: 'endgame-2', name: 'Spiral Abyss', sub: '33 of 36 stars', right: 'in 2 d 13 h' },
  ])
})

test('the check-in is named only when the PC has read today that it is not claimed', () => {
  const model = { read: true, read_failed: false, claimed_today: false } as CheckInModel
  expect(checkinLine(model)).toBe('Check-in not claimed yet')
  expect(checkinLine({ ...model, claimed_today: true })).toBeNull()
  expect(checkinLine({ ...model, read: false })).toBeNull()
  expect(checkinLine(null)).toBeNull()
})

test('a copy is old from 24 hours', () => {
  expect(isOld(24 * 3600e3 - 1)).toBe(false)
  expect(isOld(24 * 3600e3)).toBe(true)
  expect(isOld(null)).toBe(false)
  expect(ageWords(26 * 3600e3)).toBe('26 hours')
  expect(ageWords(50 * 3600e3)).toBe('2 days')
})

test('what the PC read long ago is old, however new the copy is', () => {
  expect(isOldReading(iso(10, 14), 60_000, NOW)).toBe(true)
  expect(isOldReading(iso(13, 9), 60_000, NOW)).toBe(false)
  expect(isOldReading(null, 60_000, NOW)).toBe(false)
  expect(isOldReading(null, 30 * 3600_000, NOW)).toBe(true)
  expect(syncSheet(iso(10, 14), 60_000, NOW).text).toBe(
    'Your PC sends its copy, and has not read your account for 3 days. Open Guild Board on your PC: it says why.')
})

test('offline, the line says when the shown copy was sent', () => {
  expect(offlineLine(new Date(2026, 9, 13, 14, 10), NOW)).toBe('Showing what your PC sent on Tue at 14:10')
  expect(offlineLine(new Date(2026, 9, 6, 14, 10), NOW)).toBe('Showing what your PC sent on Tue 6 Oct at 14:10')
})

test('the sync sheet says when the PC read, or that the copy is old', () => {
  expect(syncSheet(iso(13, 10), 3600e3, NOW)).toEqual({
    title: 'Read by your PC at 10:00',
    text: 'Guild Board on your PC read your account then, 4 h ago. Resin, expeditions and timers count on from that reading. Everything else stays as it was until your PC syncs again.',
  })
  expect(syncSheet(iso(11, 10), 50 * 3600e3, NOW)).toEqual({
    title: 'Read by your PC on Sun at 10:00',
    text: 'This copy is 2 days old. Your PC has not sent a newer one. Turn on your PC and leave Guild Board running.',
  })
  expect(syncSheet(iso(3, 10), 60_000, NOW).title).toBe('Read by your PC on Sat 3 Oct at 10:00')
  expect(syncSheet(null, null, NOW).title).toBe('Your PC has not read your account yet')
})
