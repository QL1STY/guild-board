import { afterEach, describe, expect, it, vi } from 'vitest'

import { memoryKeep, nativeKeep, readPairing, writePairing } from './keep.ts'

const key = Uint8Array.from({ length: 32 }, (_, i) => i)
const token = Uint8Array.from({ length: 32 }, (_, i) => 255 - i)

afterEach(() => vi.unstubAllGlobals())

describe('what the phone keeps', () => {
  it('writes the key and the token as hex, and reads them back', async () => {
    const keep = memoryKeep()
    expect(await readPairing(keep)).toBeNull()
    await writePairing(keep, { key, token })
    const { value } = await keep.get()
    expect(JSON.parse(value!)).toEqual({ key: expect.stringMatching(/^000102.{58}$/), token: expect.stringMatching(/^fffefd.{58}$/) })
    expect(await readPairing(keep)).toEqual({ key, token })
    await keep.clear()
    expect(await readPairing(keep)).toBeNull()
  })

  it('reads a value that is not a pairing as none', async () => {
    for (const value of ['', 'x', 'null', '{}', '{"key":"00","token":"11"}']) {
      const keep = memoryKeep()
      await keep.set({ value })
      expect(await readPairing(keep)).toBeNull()
    }
  })

  it("is the app's own plugin where there is one, and memory in a browser", async () => {
    const plugin = memoryKeep()
    vi.stubGlobal('Capacitor', { Plugins: { Keep: plugin } })
    expect(nativeKeep()).toBe(plugin)
    vi.stubGlobal('Capacitor', undefined)
    const browser = nativeKeep()
    await browser.set({ value: 'x' })
    expect(await browser.get()).toEqual({ value: 'x' })
  })
})
