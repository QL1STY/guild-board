import { afterEach, expect, test, vi } from 'vitest'
import { wearBars } from './native.ts'

afterEach(() => vi.unstubAllGlobals())

test('Android gets each colour with six digits, as it reads them', () => {
  const wear = vi.fn(async () => {})
  vi.stubGlobal('Capacitor', { Plugins: { Ground: { wear } } })
  wearBars(false, '#fed', '#e6ddca')
  expect(wear).toHaveBeenCalledWith({ top: '#ffeedd', bottom: '#e6ddca' })
})

test('a browser has no Android to ask', () => {
  expect(() => wearBars(true, '#000000', '#000000')).not.toThrow()
})
