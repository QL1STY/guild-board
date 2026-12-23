/** The words of Settings' Phone group and the drawing of its QR code (the phone app's design, section 6). */

import { plural } from '../format.ts'
import type { PhoneView } from '../types.ts'
import { spaceText } from './settingsview.ts'

export const PHONE_SENDS =
  'Sends an encrypted copy of what your pages show to your account, so that your phone can show it. Only your PC and your phones can read it.'
export const PHONE_CONNECTED = 'Connected'
export const CODE_TOO_OLD = 'This code is too old to scan. Make a new one.'
export const TAKE_QUESTION = 'Phone runs on your other PC. Phones connected to your other PC will be disconnected.'
export const DISCONNECT_NOTE = 'It keeps the last copy it has until it is online again.'

/** The line under the switch, for the states that need one. */
export function phoneLine(view: PhoneView): string | null {
  switch (view.state) {
    case 'off':
      return view.elsewhere ? 'Phone runs on your other PC.' : null
    case 'on':
      return view.phones.length === 0 ? 'Nothing is sent until a phone is connected.' : null
    case 'paused':
      return 'Sending is paused until you sign in again.'
    case 'signed_out':
      return 'Phone needs your online account. Sign in above first.'
  }
}

export function lastCopyLine(view: PhoneView, timeOf: (iso: string) => string): string {
  return view.sent_at === null ? 'No copy has been sent yet.' : `Last copy: ${timeOf(view.sent_at)}, ${spaceText(view.bytes ?? 0)}`
}

export function phoneSeen(phone: PhoneView['phones'][number], timeOf: (iso: string) => string): string {
  const since = `Connected since ${timeOf(phone.since)}`
  return phone.last_seen === null ? since : `${since}, last seen ${timeOf(phone.last_seen)}`
}

export function codeLine(until: string, now: Date): string {
  const minutes = Math.max(1, Math.ceil((Date.parse(until) - now.getTime()) / 60_000))
  return `It works once, for ${plural(minutes, 'more minute')}.`
}

/** The phone that has connected since a code was made: one whose id was not among those there then. */
export function newPhone(before: string[], view: PhoneView): PhoneView['phones'][number] | undefined {
  return view.phones.find((phone) => !before.includes(phone.id))
}

/** The dark squares of a code as one SVG path, a square a unit. */
export function squaresPath(squares: boolean[][]): string {
  return squares.map((line, row) => line.map((dark, column) => (dark ? `M${column} ${row}h1v1h-1z` : '')).join('')).join('')
}
