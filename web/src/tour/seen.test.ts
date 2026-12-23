import { afterEach, describe, expect, test, vi } from 'vitest'
import type { Settings } from '../types.ts'
import { markTourSeen, tourSeen } from './seen.ts'

const settings = (tour_seen?: boolean) => ({ tour_seen }) as Settings
afterEach(() => vi.unstubAllGlobals())

describe('whether the tour was seen', () => {
  test("is the core's setting, and seen where a recording or an older core has none", () => {
    expect(tourSeen(settings(false), false)).toBe(false)
    expect(tourSeen(settings(true), false)).toBe(true)
    expect(tourSeen(settings(undefined), false)).toBe(true)
  })

  test("is kept in the visitor's browser on the site, where nothing can be saved to a core", async () => {
    const kept = new Map<string, string>()
    vi.stubGlobal('localStorage', { getItem: (key: string) => kept.get(key) ?? null, setItem: (key: string, value: string) => void kept.set(key, value) })
    const save = vi.fn()
    expect(tourSeen(settings(undefined), true)).toBe(false)
    await markTourSeen(save, true)
    expect(save).not.toHaveBeenCalled()
    expect(tourSeen(settings(undefined), true)).toBe(true)
  })

  test('counts as seen where the browser keeps nothing', async () => {
    const no = () => {
      throw new Error('denied')
    }
    vi.stubGlobal('localStorage', { getItem: no, setItem: no })
    expect(tourSeen(settings(undefined), true)).toBe(true)
    await expect(markTourSeen(vi.fn(), true)).resolves.toBeUndefined()
  })

  test('a save the core refuses is let go', async () => {
    const save = vi.fn().mockRejectedValue(new Error('gone'))
    await expect(markTourSeen(save, false)).resolves.toBeUndefined()
    expect(save).toHaveBeenCalledWith({ tour_seen: true })
  })
})
