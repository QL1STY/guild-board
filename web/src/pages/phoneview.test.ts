import { describe, expect, it } from 'vitest'

import type { PhoneView } from '../types.ts'
import { codeLine, lastCopyLine, newPhone, phoneLine, phoneSeen, squaresPath } from './phoneview.ts'

const phone = { id: 'a', name: 'Pixel 8', since: '2026-12-22T10:00:00+00:00', last_seen: '2026-12-22T12:00:00+00:00' }
const view = (over: Partial<PhoneView> = {}): PhoneView => ({
  shown: true, state: 'on', phones: [], sent_at: null, bytes: 0, waiting: false, message: null, elsewhere: false, ...over,
})
const at = (iso: string) => iso.slice(11, 16)

describe('the Phone group', () => {
  it('says what each state means', () => {
    expect(phoneLine(view({ state: 'off' }))).toBeNull()
    expect(phoneLine(view({ state: 'off', elsewhere: true }))).toBe('Phone runs on your other PC.')
    expect(phoneLine(view())).toBe('Nothing is sent until a phone is connected.')
    expect(phoneLine(view({ phones: [phone] }))).toBeNull()
    expect(phoneLine(view({ state: 'paused' }))).toBe('Sending is paused until you sign in again.')
    expect(phoneLine(view({ state: 'signed_out' }))).toBe('Phone needs your online account. Sign in above first.')
  })

  it('says when the last copy went and how large it is', () => {
    expect(lastCopyLine(view(), at)).toBe('No copy has been sent yet.')
    expect(lastCopyLine(view({ sent_at: '2026-12-22T14:10:00+00:00', bytes: 1_048_576 }), at)).toBe('Last copy: 14:10, 1 MB')
  })

  it('says since when a phone is connected and when it was last seen', () => {
    expect(phoneSeen(phone, at)).toBe('Connected since 10:00, last seen 12:00')
  })

  it('counts down the minutes a code is good for', () => {
    const until = '2026-12-22T10:10:00+00:00'
    expect(codeLine(until, new Date('2026-12-22T10:00:00Z'))).toBe('It works once, for 10 more minutes.')
    expect(codeLine(until, new Date('2026-12-22T10:09:30Z'))).toBe('It works once, for 1 more minute.')
  })

  it('knows a phone that was not there when the code was made', () => {
    expect(newPhone(['a'], view({ phones: [phone] }))).toBeUndefined()
    expect(newPhone(['b'], view({ phones: [phone] }))).toBe(phone)
  })

  it('draws the dark squares of a code', () => {
    expect(squaresPath([[true, false], [false, true]])).toBe('M0 0h1v1h-1zM1 1h1v1h-1z')
  })
})
