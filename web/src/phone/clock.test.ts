import { describe, expect, it } from 'vitest'

import { phoneClock } from './clock.ts'

const DEVICE = Date.parse('2026-12-22T10:00:00Z')

describe("the phone's clock", () => {
  it("is the device's until the server's differs by over 60 seconds", () => {
    const clock = phoneClock(() => DEVICE)
    expect(clock.now().getTime()).toBe(DEVICE)
    clock.set('2026-12-22T10:01:00Z')
    expect(clock.now().getTime()).toBe(DEVICE)
    clock.set('2026-12-22T10:01:01.123456+00:00')
    expect(clock.now().toISOString()).toBe('2026-12-22T10:01:01.123Z')
    clock.set('2026-12-22T08:00:00Z')
    expect(clock.now().toISOString()).toBe('2026-12-22T08:00:00.000Z')
    clock.set('2026-12-22T10:00:05Z')
    expect(clock.now().getTime()).toBe(DEVICE)
  })

  it('takes nothing from a time it cannot read', () => {
    const clock = phoneClock(() => DEVICE)
    clock.set('soon')
    expect(clock.now().getTime()).toBe(DEVICE)
  })
})
