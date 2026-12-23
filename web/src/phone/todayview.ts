/*
 * The words of the phone's Today, apart from its drawing. Ready and order come from the core's answer (the frame the clock
 * is in); only running numbers and times left are worked out here, mostly by the PC's own view modules.
 */
import { ago, MONTHS, num, WEEKDAYS } from '../format.ts'
import { readyTime, timeLeft } from '../pages/timersview.ts'
import type { BoardModel, CheckInModel, EndgameResetsModel, NextUpItem, NextUpModel } from '../types.ts'
import { rowValue } from '../widgets/endgameview.ts'
import { nextUpMeta, nextUpProgress, keptItems, NEXT_UP_DEFAULTS, type NextUpSettings } from '../widgets/nextupview.ts'
import { clockText, dailyNotesView, expeditionSlots, nearTime, nextBack } from '../widgets/widgetview.ts'

const LONG_DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday']

export type Notes = NonNullable<BoardModel['notes']>

const RESIN_MS = 8 * 60_000

/** "Tuesday 13 Oct" */
export function headerDate(now: Date): string {
  return `${LONG_DAYS[now.getDay()]} ${now.getDate()} ${MONTHS[now.getMonth()]}`
}

const sameDay = (a: Date, b: Date) => a.toDateString() === b.toDateString()

/** "17:40" today, else with the weekday (and the date from a week on, as the PC's timers say it). */
export function when(at: string, now: Date): string {
  const then = new Date(at)
  return sameDay(then, now) ? clockText(then, false) : readyTime(at, now)
}

export type Resin = { value: number; max: number; full: boolean; fullAt: string | null }

/** Resin as it is now, counted as the core counts it (core.resin_now): full at the full time, 1 for every 8 minutes before. */
export function resinView(notes: Notes, now: Date): Resin {
  const { resin: read, resin_max: max, resin_full_at: fullAt } = notes
  const left = fullAt === null ? null : Date.parse(fullAt) - now.getTime()
  if (read >= max || (left !== null && left <= 0)) return { value: Math.max(read, max), max, full: true, fullAt }
  if (left === null) return { value: read, max, full: false, fullAt: null }
  return { value: Math.max(read, max - Math.ceil(left / RESIN_MS)), max, full: false, fullAt }
}

export type ExpeditionTile = { slots: ('back' | 'out' | 'empty')[]; title: string; sub: string | null }

export function expeditionTile(notes: Notes, now: Date): ExpeditionTile {
  if (notes.expeditions === null) return { slots: [], title: 'Not read', sub: 'Comes with the next sync' }
  const slots = expeditionSlots(notes, now).map((slot) => ('empty' in slot ? 'empty' : slot.back ? 'back' : 'out'))
  const sent = slots.filter((slot) => slot !== 'empty').length
  const back = slots.filter((slot) => slot === 'back').length
  const next = nextBack(notes, now)
  return {
    slots,
    title: sent === 0 ? 'None sent' : `${back} of ${sent} back`,
    sub: next === null ? null : `Next at ${next}`,
  }
}

export type CommissionsTile = { title: string; done: boolean; sub: string | null }

export function commissionsTile(notes: Notes, now: Date): CommissionsTile {
  const { commissions } = dailyNotesView(notes, now)
  if (!commissions.known) return { title: 'Not read', done: false, sub: 'Not read since 04:00' }
  const done = commissions.of > 0 && commissions.done >= commissions.of
  return { title: `${commissions.done} of ${commissions.of}`, done, sub: done ? null : `Done today: ${commissions.done}` }
}

export function realmTile(notes: Notes, now: Date): { title: string; share: number; sub: string | null } {
  const { realm } = dailyNotesView(notes, now)
  const share = realm.max > 0 ? Math.min(1, realm.now / realm.max) : 0
  const fullAt = notes.realm_currency_full_at
  const sub = realm.isFull ? 'Full' : fullAt === null ? null : `Full at ${nearTime(fullAt, now)}`
  return { title: num(realm.now), share, sub }
}

export function transformerTile(notes: Notes, now: Date): { title: string; sub: string | null; ready: boolean } {
  const { transformer } = dailyNotesView(notes, now)
  if (transformer.state === 'none') return { title: 'Not obtained', sub: null, ready: false }
  if (transformer.state === 'ready') return { title: 'Ready', sub: null, ready: true }
  return { title: transformer.at, sub: `Ready ${transformer.left}`, ready: false }
}

const NEXT_UP: NextUpSettings = { ...NEXT_UP_DEFAULTS, resets: false, banners: false, endgame: false, events: false }

const KIND_WORDS: Record<NextUpItem['kind'], string> = {
  timer: 'Timer', resin: 'Resin', expedition: 'Expedition', realm: 'Realm currency', transformer: 'Transformer', daily: 'Reset',
  weekly: 'Reset', banner: 'Banner', endgame: 'Endgame', event: 'Event',
}

export type NextRow = { key: string; name: string; ready: boolean; sub: string; right: string; progress: number | null }

const secondsTo = (at: string, now: Date) => (Date.parse(at) - now.getTime()) / 1000

/** Next up, in the core's order: what counts down to a thing you do. Resets and banners have their own part below. */
export function nextUpList(model: NextUpModel, now: Date): { rows: NextRow[]; meta: string | null } {
  const rows = keptItems(model, NEXT_UP).map((item, index): NextRow => ({
    key: `${item.kind}-${index}`,
    name: item.name,
    ready: item.ready,
    sub: item.at === null ? KIND_WORDS[item.kind] : item.ready ? `Ready since ${when(item.at, now)}` : when(item.at, now),
    right: item.ready ? 'Ready' : item.at === null ? '' : timeLeft(secondsTo(item.at, now)),
    progress: nextUpProgress(item, now),
  }))
  return { rows, meta: nextUpMeta(model, NEXT_UP) }
}

export type ResetRow = { key: string; name: string; sub: string; right: string }

export function resetRows(model: NextUpModel, endgame: EndgameResetsModel | null, now: Date): ResetRow[] {
  const kept = keptItems(model, {
    ...NEXT_UP_DEFAULTS, timers: false, resin: false, expeditions: false, realm: false, transformer: false, events: false,
  })
  return kept.flatMap((item, index) => {
    if (item.at === null) return []
    const mode = item.mode === null ? undefined : endgame?.modes.find((one) => one.mode === item.mode)
    const result = mode === undefined ? null : rowValue(mode)
    const sub = result !== null ? (result.note ?? `${result.main}${result.unit}`) : when(item.at, now)
    return [{ key: `${item.kind}-${index}`, name: item.name, sub, right: timeLeft(secondsTo(item.at, now)) }]
  })
}

export function checkinLine(model: CheckInModel | null): string | null {
  return model !== null && model.read && !model.read_failed && !model.claimed_today ? 'Check-in not claimed yet' : null
}

const HOUR_MS = 3600_000

export function isOld(ageMs: number | null): boolean {
  return ageMs !== null && ageMs >= 24 * HOUR_MS
}

export function ageWords(ageMs: number): string {
  const hours = Math.floor(ageMs / HOUR_MS)
  return hours < 48 ? `${hours} hours` : `${Math.floor(hours / 24)} days`
}

/** Whether what is shown was read a day ago or more. A PC whose login has ended goes on sending copies of an old reading. */
export function isOldReading(readAt: string | null, ageMs: number | null, now: Date): boolean {
  return isOld(ageMs) || (readAt !== null && isOld(now.getTime() - Date.parse(readAt)))
}

/** "Tue", and "Tue 6 Oct" from six days on, when the weekday alone may be this week's. */
function dayWords(day: Date, now: Date): string {
  const name = WEEKDAYS[day.getDay()]
  return now.getTime() - day.getTime() < 6 * 24 * HOUR_MS ? name : `${name} ${day.getDate()} ${MONTHS[day.getMonth()]}`
}

export function offlineLine(sent: Date, now: Date): string {
  return `Showing what your PC sent on ${dayWords(sent, now)} at ${clockText(sent, false)}`
}

/** The sheet behind the sync button. `readAt` is the PC's last good sync, `ageMs` how long ago the copy was made. */
export function syncSheet(readAt: string | null, ageMs: number | null, now: Date): { title: string; text: string } {
  if (readAt === null) {
    return { title: 'Your PC has not read your account yet', text: 'Leave Guild Board running on your PC. It sends what it reads.' }
  }
  const then = new Date(readAt)
  const title = sameDay(then, now)
    ? `Read by your PC at ${clockText(then, false)}`
    : `Read by your PC on ${dayWords(then, now)} at ${clockText(then, false)}`
  if (ageMs !== null && isOld(ageMs)) {
    return { title, text: `This copy is ${ageWords(ageMs)} old. Your PC has not sent a newer one. Turn on your PC and leave Guild Board running.` }
  }
  if (isOldReading(readAt, ageMs, now)) {
    const days = ageWords(now.getTime() - then.getTime())
    return { title, text: `Your PC sends its copy, and has not read your account for ${days}. Open Guild Board on your PC: it says why.` }
  }
  return {
    title,
    text: `Guild Board on your PC read your account then, ${ago(readAt, now)}. Resin, expeditions and timers count on from that reading. Everything else stays as it was until your PC syncs again.`,
  }
}
