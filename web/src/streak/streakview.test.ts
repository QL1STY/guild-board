import { describe, expect, it } from 'vitest'
import type { Streak, StreakDayState } from '../types.ts'
import {
  anchorPanel, countWords, dayNoun, dayWord, isRisk, lastSeven, mendedDay, pipClass, pipTitle, plateLine, railLine,
  restoreLine, restoreRow, shownStreak, timeLeft, todayRow, todaySeal, weekLabel, widgetLayout,
} from './streakview.ts'

/*
 * The streak's words (the winter design, section 7): the plate's line, the restores, the diamonds' classes and the panel's
 * rows, on os_euro (its 04:00 reset is 03:00 UTC), on Thursday 17 December 2026.
 */

const NOW = new Date('2026-12-17T12:00:00Z') // 13:00 on the server: 15 h left of Thursday's game day
const week = (start: string, states: StreakDayState[]) => ({
  start,
  days: states.map((state, index) => ({ day: `2026-12-${String(Number(start.slice(8)) + index).padStart(2, '0')}`, state })),
})

function streak(changes: Partial<Streak> = {}): Streak {
  return {
    known: true,
    now: 6,
    longest: 15,
    today: { state: 'done', done: 4, of: 4 },
    resets_at: '2026-12-18T03:00:00+00:00',
    weeks: [
      week('2026-12-07', ['done', 'done', 'done', 'done', 'missed', 'done', 'done']),
      week('2026-12-14', ['done', 'done', 'done', 'done', 'later', 'later', 'later']),
    ],
    offer: null,
    restores_left: 1,
    next_restore: null,
    ...changes,
  }
}

const DUE = streak({ now: 5, today: { state: 'due', done: 1, of: 4 } })
const BROKEN = streak({ now: 1, offer: { day: '2026-12-16' } })

describe('the words of a day and a count', () => {
  it('names a game day by its weekday', () => {
    expect(dayWord('2026-12-16')).toBe('Wednesday')
    expect(dayWord('2026-12-20')).toBe('Sunday')
    expect(dayWord('2027-01-04')).toBe('Monday')
  })

  it('counts days, one day alone', () => {
    expect(countWords(6)).toBe('6 days')
    expect(countWords(1)).toBe('1 day')
    expect(countWords(0)).toBe('0 days')
    expect([dayNoun(1), dayNoun(13)]).toEqual(['day', 'days'])
  })

  it("says what is left of today's game day", () => {
    expect(timeLeft(DUE, new Date('2026-12-17T21:48:00Z'))).toBe('5 h left')
    expect(timeLeft(DUE, new Date('2026-12-18T02:59:40Z'))).toBe('1 min left')
  })
})

describe("the plate's line", () => {
  it('says the run while today is done or nothing is at risk', () => {
    expect(plateLine(streak(), NOW)).toBe('commissions in a row')
  })

  it("says the hours left while today's commissions are due, and the minutes in the last hour", () => {
    expect(plateLine(DUE, NOW)).toBe('commissions due · 15 h left')
    expect(plateLine(DUE, new Date('2026-12-17T21:48:00Z'))).toBe('commissions due · 5 h left') // 5 h 12 min
    expect(plateLine(DUE, new Date('2026-12-18T02:20:00Z'))).toBe('commissions due · 40 min left')
  })

  it('names the missed day while a restore is offered, before anything else', () => {
    expect(plateLine(BROKEN, NOW)).toBe('Wednesday missed · restore it')
    expect(plateLine({ ...BROKEN, today: DUE.today }, NOW)).toBe('Wednesday missed · restore it')
  })

  it('is amber while today is due or a restore is offered', () => {
    expect(isRisk(streak())).toBe(false)
    expect(isRisk(DUE)).toBe(true)
    expect(isRisk(BROKEN)).toBe(true)
  })
})

describe('the diamonds', () => {
  it('give each of the seven states its class', () => {
    const states: StreakDayState[] = ['done', 'restored', 'due', 'pending', 'later', 'missed', 'unknown']
    expect(states.map(pipClass)).toEqual(['on', 'kept', 'due', 'wait', 'later', '', ''])
  })

  it('name each state', () => {
    expect(pipTitle('pending')).toBe('Not read yet')
    expect(pipTitle('restored')).toBe('Missed, restored')
    expect(pipTitle('missed')).toBe('Missed')
    expect(pipTitle('later')).toBe('To come')
  })

  it("are the last seven days up to today in the profile card's foot", () => {
    expect(lastSeven(streak()).map((day) => day.day)).toEqual([
      '2026-12-11', '2026-12-12', '2026-12-13', '2026-12-14', '2026-12-15', '2026-12-16', '2026-12-17',
    ])
    expect(lastSeven(streak({ weeks: [] }))).toEqual([])
  })

  it("name a week by the days done of the days so far, a restored day among them", () => {
    expect(weekLabel('Last week', streak().weeks[0].days)).toBe('Last week: 6 of 7 days done')
    const restored = week('2026-12-14', ['done', 'restored', 'due', 'later', 'later', 'later', 'later'])
    expect(weekLabel('This week', restored.days)).toBe('This week: 2 of 3 days done')
  })
})

describe('the restores', () => {
  it("say this month's restore by the server's month, and the next one when it is used", () => {
    expect(restoreLine(streak(), NOW)).toBe('1 restore left in December')
    expect(restoreLine(streak({ restores_left: 0, next_restore: '2027-01-01' }), NOW)).toBe('Next restore on 1 January')
    expect(restoreRow(streak(), NOW)).toBe('1 left in December')
    expect(restoreRow(streak({ restores_left: 0, next_restore: '2027-01-01' }), NOW)).toBe('Next on 1 January')
  })

  it("turn to the new month at midnight on the server, before the game day's reset", () => {
    // 23:30 UTC on 31 December is 00:30 on 1 January on os_euro, still the 31st's game day.
    const lastDay = streak({ resets_at: '2027-01-01T03:00:00+00:00' })
    expect(restoreLine(lastDay, new Date('2026-12-31T22:59:00Z'))).toBe('1 restore left in December')
    expect(restoreLine(lastDay, new Date('2026-12-31T23:30:00Z'))).toBe('1 restore left in January')
    // On os_usa (UTC-5, its reset 09:00 UTC) 02:00 UTC on 1 January is still 31 December.
    const usa = streak({ resets_at: '2027-01-01T09:00:00+00:00' })
    expect(restoreLine(usa, new Date('2027-01-01T02:00:00Z'))).toBe('1 restore left in December')
    expect(restoreLine(usa, new Date('2027-01-01T05:00:00Z'))).toBe('1 restore left in January')
    // On os_asia (UTC+8, its reset 20:00 UTC the day before) 17:00 UTC on 31 December is already 1 January.
    const asia = streak({ resets_at: '2026-12-31T20:00:00+00:00' })
    expect(restoreLine(asia, new Date('2026-12-31T15:59:00Z'))).toBe('1 restore left in December')
    expect(restoreLine(asia, new Date('2026-12-31T17:00:00Z'))).toBe('1 restore left in January')
    expect(restoreLine(streak({ restores_left: 0, next_restore: '2027-02-01' }), NOW)).toBe('Next restore on 1 February')
  })

  it('name the day mended once the month\'s restore is used, and none while it is left', () => {
    const mended = streak({
      now: 13,
      restores_left: 0,
      next_restore: '2027-01-01',
      weeks: [streak().weeks[0], week('2026-12-14', ['done', 'done', 'restored', 'done', 'later', 'later', 'later'])],
    })
    expect(mendedDay(mended)).toBe('2026-12-16')
    expect(mendedDay(streak())).toBeNull()
    expect(mendedDay({ ...mended, weeks: [] })).toBeNull() // used on a day that has left the two weeks
  })
})

describe("today's seal and the panel's rows", () => {
  it('says Done today when today is done, whatever the notes counted', () => {
    expect(todaySeal(streak())).toEqual({ text: 'Done today', quiet: false })
    // Done from the log while the notes, read earlier, say 1 of 4: never "1 of 4".
    expect(todaySeal(streak({ today: { state: 'done', done: 1, of: 4 } }))).toEqual({ text: 'Done today', quiet: false })
    expect(todayRow(streak({ today: { state: 'done', done: 1, of: 4 } }), NOW)).toBe('Done')
    expect(todayRow(streak(), NOW)).toBe('Done, 4 of 4')
  })

  it("says how many are done while today is due, and when the day resets", () => {
    expect(todaySeal(DUE)).toEqual({ text: '1 of 4 today', quiet: true })
    expect(todaySeal(streak({ today: { state: 'due', done: null, of: null } }))).toEqual({ text: 'Due today', quiet: true })
    expect(todayRow(DUE, new Date('2026-12-17T21:48:00Z'))).toBe('1 of 4 · resets in 5 h 12 min')
    expect(todayRow(streak({ today: { state: 'due', done: null, of: null } }), NOW)).toBe('Due · resets in 15 h 00 min')
  })

  it('counts the time left down as the plate does: never more than the hours it says are left', () => {
    const later = new Date('2026-12-17T12:00:30Z')
    expect(timeLeft(DUE, later)).toBe('14 h left')
    expect(todayRow(DUE, later)).toBe('1 of 4 · resets in 14 h 59 min')
  })

  it("gives the profile card's foot a line while due or broken, and none otherwise", () => {
    expect(railLine(streak(), NOW)).toBeNull()
    expect(railLine(DUE, new Date('2026-12-17T21:48:00Z'))).toBe('Due today · 5 h left')
    expect(railLine(BROKEN, NOW)).toBe('Wednesday missed')
  })
})

describe('where the streak shows', () => {
  it('shows nothing without an answer, before any history, or with its switch off', () => {
    expect(shownStreak(streak(), true)).toEqual(streak())
    expect(shownStreak(streak(), false)).toBeNull()
    expect(shownStreak(streak(), undefined)).toBeNull()
    expect(shownStreak(null, true)).toBeNull()
    expect(shownStreak(undefined, true)).toBeNull()
    expect(shownStreak(streak({ known: false }), true)).toBeNull()
  })

  it('lays the widget out in a row below 180 pixels tall', () => {
    expect(widgetLayout(300, 179)).toBe('row')
    expect(widgetLayout(300, 180)).toBe('full')
    expect(widgetLayout(450, 320)).toBe('full')
  })
})

describe("the panel's place under its cell", () => {
  it('is centred on the cell where the window has room, the caret on the middle', () => {
    expect(anchorPanel({ left: 900, width: 220 }, 320, 1640)).toEqual({ left: -50, caret: 160 })
  })

  it('keeps 12 pixels inside the window at either side', () => {
    // The cell near the right edge: the panel moves left, and the caret stays over the cell's middle.
    expect(anchorPanel({ left: 1400, width: 220 }, 320, 1640)).toEqual({ left: -92, caret: 202 })
    // Near the left edge: it moves right.
    expect(anchorPanel({ left: 20, width: 100 }, 320, 1040)).toEqual({ left: -8, caret: 58 })
  })
})
