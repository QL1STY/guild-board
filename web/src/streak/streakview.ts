import { duration } from '../format.ts'
import type { Streak, StreakDayState } from '../types.ts'

/*
 * The commission streak's words and rules for the window (the winter design, section 7), pure: the top bar's cell and
 * its panel, the profile card's foot and the Board's widget draw from these. `now` is always the core's time.
 */

const WEEKDAY_NAMES = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday']
const MONTH_NAMES = [
  'January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December',
]
/** The hour of the game's daily reset on the server's clock (gameday.py, RESET_HOUR). */
const RESET_HOUR = 4
const HOUR_MS = 3_600_000

/** "2026-12-16" as a date at noon UTC, so that no time zone moves it to another day. */
function dateOf(iso: string): Date {
  const [year, month, date] = iso.split('-').map(Number)
  return new Date(Date.UTC(year, month - 1, date, 12))
}

/** "2026-12-16" -> "Wednesday" */
export function dayWord(iso: string): string {
  return WEEKDAY_NAMES[dateOf(iso).getUTCDay()]
}

/** The word after a count of days: "day" for 1, else "days". */
export function dayNoun(n: number): string {
  return n === 1 ? 'day' : 'days'
}

/** 6 -> "6 days", 1 -> "1 day" */
export function countWords(n: number): string {
  return `${n} ${dayNoun(n)}`
}

/** "2027-01-01" -> "1 January" */
function dayMonthWords(iso: string): string {
  const date = dateOf(iso)
  return `${date.getUTCDate()} ${MONTH_NAMES[date.getUTCMonth()]}`
}

/** The minutes until today's game day ends. */
function minutesLeft(streak: Streak, now: Date): number {
  return Math.max(0, (Date.parse(streak.resets_at) - now.getTime()) / 60_000)
}

/** "15 h left", and in the last hour "40 min left". */
function leftWords(minutes: number): string {
  const hours = Math.floor(minutes / 60)
  return hours >= 1 ? `${hours} h left` : `${Math.max(1, Math.floor(minutes))} min left`
}

/** What is left of today's game day: "5 h left", "40 min left". */
export function timeLeft(streak: Streak, now: Date): string {
  return leftWords(minutesLeft(streak, now))
}

/**
 * The calendar month on the server's clock, which the month's restore follows: the server's offset is read from
 * `resets_at`, the reset at 04:00 on the server, so that the month turns at midnight there, before the game day does.
 */
function serverMonth(streak: Streak, now: Date): string {
  const reset = new Date(streak.resets_at)
  let offset = (((RESET_HOUR - reset.getUTCHours()) % 24) + 24) % 24
  if (offset > 12) offset -= 24
  return MONTH_NAMES[new Date(now.getTime() + offset * HOUR_MS).getUTCMonth()]
}

/** The streak where a place shows it: none without an answer, before any history is read, or with its switch off. */
export function shownStreak(streak: Streak | null | undefined, on: boolean | undefined): Streak | null {
  if (streak === null || streak === undefined || !streak.known || on !== true) return null
  return streak
}

/** The cell and the panel turn amber while today is still due or a restore is offered. */
export function isRisk(streak: Streak): boolean {
  return streak.today.state === 'due' || streak.offer !== null
}

/** The plate cell's second line: the missed day while a restore is offered, the time left while today is due, else the run. */
export function plateLine(streak: Streak, now: Date): string {
  if (streak.offer !== null) return `${dayWord(streak.offer.day)} missed · restore it`
  if (streak.today.state === 'due') return `commissions due · ${timeLeft(streak, now)}`
  return 'commissions in a row'
}

/** The profile card's line under the diamonds: the missed day (Restore goes beside it), the time left while due, or none. */
export function railLine(streak: Streak, now: Date): string | null {
  if (streak.offer !== null) return `${dayWord(streak.offer.day)} missed`
  if (streak.today.state === 'due') return `Due today · ${timeLeft(streak, now)}`
  return null
}

/** The restored day the Restore line names once this month's restore is used: the latest of the two weeks, or null. */
export function mendedDay(streak: Streak): string | null {
  if (streak.restores_left > 0 || streak.next_restore === null) return null
  return streak.weeks.flatMap((week) => week.days).filter((day) => day.state === 'restored').at(-1)?.day ?? null
}

/** A diamond's class: done filled, restored filled and ringed, today due dotted, not read yet dotted on the track, to come faded. */
export function pipClass(state: StreakDayState): 'on' | 'kept' | 'due' | 'wait' | 'later' | '' {
  switch (state) {
    case 'done':
      return 'on'
    case 'restored':
      return 'kept'
    case 'due':
      return 'due'
    case 'pending':
      return 'wait'
    case 'later':
      return 'later'
    default:
      return ''
  }
}

const PIP_TITLES: Record<StreakDayState, string> = {
  done: 'Done',
  restored: 'Missed, restored',
  due: 'Due today',
  pending: 'Not read yet',
  later: 'To come',
  missed: 'Missed',
  unknown: 'Not known',
}

/** A diamond's title. */
export function pipTitle(state: StreakDayState): string {
  return PIP_TITLES[state]
}

/** A row of diamonds for a screen reader: "Last week: 6 of 7 days done", counting the days so far, restored ones as done. */
export function weekLabel(name: string, days: readonly { state: StreakDayState }[]): string {
  const soFar = days.filter((day) => day.state !== 'later')
  const done = soFar.filter((day) => day.state === 'done' || day.state === 'restored').length
  return `${name}: ${done} of ${soFar.length} days done`
}

/** The seven days up to today, oldest first: the profile card's foot. */
export function lastSeven(streak: Streak): { day: string; state: StreakDayState }[] {
  return streak.weeks.flatMap((week) => week.days).filter((day) => day.state !== 'later').slice(-7)
}

/** This month's restore and the next: "1 restore left in December", "Next restore on 1 January". */
export function restoreLine(streak: Streak, now: Date): string {
  if (streak.restores_left > 0) return `1 restore left in ${serverMonth(streak, now)}`
  return streak.next_restore === null ? '' : `Next restore on ${dayMonthWords(streak.next_restore)}`
}

/** The same in the panel's Restores row: "1 left in December", "Next on 1 January". */
export function restoreRow(streak: Streak, now: Date): string {
  if (streak.restores_left > 0) return `1 left in ${serverMonth(streak, now)}`
  return streak.next_restore === null ? '' : `Next on ${dayMonthWords(streak.next_restore)}`
}

/**
 * Today's seal: "Done today" once today is done, from the notes or the log, whatever the notes last counted; while due,
 * a quiet "1 of 4 today", or "Due today" where the notes do not say.
 */
export function todaySeal(streak: Streak): { text: string; quiet: boolean } {
  const { state, done, of } = streak.today
  if (state === 'done') return { text: 'Done today', quiet: false }
  return { text: done !== null && of !== null ? `${done} of ${of} today` : 'Due today', quiet: true }
}

/** "resets in 5 h 12 min": the whole minutes left, so that it never says more than the hours `timeLeft` gives. */
export function resetsWords(streak: Streak, now: Date): string {
  return `resets in ${duration(Math.floor(minutesLeft(streak, now)))}`
}

/** The panel's Today row: "Done, 4 of 4" (or "Done"), or "1 of 4 · resets in 5 h 12 min" while due. */
export function todayRow(streak: Streak, now: Date): string {
  const { state, done, of } = streak.today
  const counted = done !== null && of !== null
  if (state === 'done') return counted && done >= of ? `Done, ${done} of ${of}` : 'Done'
  return `${counted ? `${done} of ${of}` : 'Due'} · ${resetsWords(streak, now)}`
}

/** The Board's widget: one row below 180 pixels tall, else the count, the seal, two weeks and the Restore line. */
export function widgetLayout(_width: number, height: number): 'row' | 'full' {
  return height < 180 ? 'row' : 'full'
}

/** The margin the plate's streak panel keeps inside the window. */
const WINDOW_MARGIN = 12

/**
 * Where the plate's streak panel goes, from its cell's left edge: centred under the cell where the window has room, kept
 * 12 pixels inside the window, and its caret over the cell's middle.
 */
export function anchorPanel(cell: { left: number; width: number }, width: number, windowWidth: number): { left: number; caret: number } {
  const middle = cell.width / 2
  const lowest = WINDOW_MARGIN - cell.left
  const highest = windowWidth - WINDOW_MARGIN - cell.left - width
  const left = Math.round(Math.max(lowest, Math.min(middle - width / 2, highest)))
  return { left, caret: Math.round(middle - left) }
}
