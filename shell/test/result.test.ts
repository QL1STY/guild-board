import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import type { Picture } from '../src/capture.js'
import type { DisplayInfo } from '../src/displays.js'
import { Hotkey } from '../src/hotkey.js'
import type { Outcome } from '../src/reading.js'
import { HELD_MS, PICTURE_MS, ResultKey, type ResultDeps, type ResultSettings } from '../src/result.js'

const takePicture = vi.hoisted(() => vi.fn())
vi.mock('../src/capture.js', () => ({ takePicture }))

const DISPLAY: DisplayInfo = { id: 11, bounds: { x: 0, y: 0, width: 3440, height: 1440 }, scaleFactor: 1, primary: true }
const picture = (): Picture => ({ width: 2, height: 1, bgra: new Uint8Array(8) })
const ON: ResultSettings = { results_enabled: true, results_hotkey: 'Ctrl+Alt+R' }
const OFF: ResultSettings = { results_enabled: false, results_hotkey: 'Ctrl+Alt+R' }

function rig(options: { taken?: boolean; outcome?: Outcome; display?: DisplayInfo | undefined } = {}) {
  const steps: string[] = []
  const calls: [string, unknown][] = []
  const warnings: string[] = []
  const shortcuts = new Map<string, () => void>()
  const taken = { value: options.taken === true }
  const clock = { now: 0 }
  const register = vi.fn((accelerator: string, cb: () => void) => {
    if (taken.value) return false
    shortcuts.set(accelerator, cb)
    return true
  })
  const deps: ResultDeps = {
    hotkey: new Hotkey(register, (accelerator) => shortcuts.delete(accelerator)),
    hideOverlay: async () => {
      steps.push('hide')
      return () => steps.push('restore')
    },
    display: () => ('display' in options ? options.display : DISPLAY),
    read: async () => {
      steps.push('read')
      return options.outcome ?? { problem: 'no_report' }
    },
    call: async (name, args) => {
      steps.push('call')
      calls.push([name, args])
      return {}
    },
    warn: (text) => warnings.push(text),
    now: () => clock.now,
  }
  takePicture.mockImplementation(async (display: DisplayInfo) => {
    steps.push(`take ${display.id}`)
    return picture()
  })
  const key = new ResultKey(deps)
  /** The key as Windows calls it, `after` milliseconds from the last call, and what it set going let to finish. */
  const press = async (accelerator = 'Control+Alt+R', after = 2 * HELD_MS): Promise<void> => {
    clock.now += after
    shortcuts.get(accelerator)?.()
    await new Promise((resolve) => setTimeout(resolve, 0))
  }
  return { key, deps, steps, calls, warnings, shortcuts, register, taken, press }
}

beforeEach(() => {
  takePicture.mockReset()
})
afterEach(() => {
  vi.useRealTimers()
})

test('the key is held only while reading results is on, and a change takes effect at once', () => {
  const r = rig()
  expect(r.key.state).toBe('none')
  expect(r.key.apply(OFF)).toBe(false)
  expect(r.key.apply({})).toBe(false) // a core that does not know the setting
  expect(r.register).not.toHaveBeenCalled()
  expect(r.key.apply(ON)).toBe(true)
  expect(r.key.state).toBe('held')
  expect([...r.shortcuts.keys()]).toEqual(['Control+Alt+R'])
  expect(r.key.apply(ON)).toBe(false)
  expect(r.register).toHaveBeenCalledTimes(1)
  expect(r.key.apply({ ...ON, results_hotkey: 'Ctrl+Alt+P' })).toBe(false) // held before and after
  expect([...r.shortcuts.keys()]).toEqual(['Control+Alt+P'])
  expect(r.key.apply(OFF)).toBe(true)
  expect(r.key.state).toBe('none')
  expect(r.shortcuts.size).toBe(0)
})

test('a key another program holds is taken, told of once, and asked for again with the next settings', () => {
  const r = rig({ taken: true })
  expect(r.key.apply(ON)).toBe(true)
  expect(r.key.state).toBe('taken')
  expect(r.key.apply(ON)).toBe(false)
  expect(r.warnings).toHaveLength(1)
  r.taken.value = false
  expect(r.key.apply(ON)).toBe(true)
  expect(r.key.state).toBe('held')
})

test('the overlay asks for its own key while this one has let go of a key it is giving up', () => {
  const r = rig()
  r.key.apply(ON)
  const seen: string[][] = []
  r.key.apply({ ...ON, results_hotkey: 'Ctrl+Alt+P' }, () => seen.push([...r.shortcuts.keys()]))
  r.key.apply({ ...ON, results_hotkey: 'Ctrl+Alt+P' }, () => seen.push([...r.shortcuts.keys()]))
  expect(seen).toEqual([[], ['Control+Alt+P']])
})

test('one press: the overlay goes, one picture of its display, the overlay comes back, the page is read, the core is told', async () => {
  const r = rig({ outcome: { problem: 'no_report' } })
  r.key.apply(ON)
  await r.press()
  expect(r.steps).toEqual(['hide', 'take 11', 'restore', 'read', 'call'])
  expect(r.calls).toEqual([['map_result', { problem: 'no_report' }]])
  expect(takePicture).toHaveBeenCalledTimes(1)
})

test('nothing is taken without a press', async () => {
  vi.useFakeTimers()
  const r = rig()
  r.key.apply(ON)
  await vi.advanceTimersByTimeAsync(24 * 3600 * 1000)
  expect(takePicture).not.toHaveBeenCalled()
  expect(r.steps).toEqual([])
})

test('a press that has been let go of, or whose setting is off, does nothing', async () => {
  const r = rig()
  r.key.apply(ON)
  const stale = r.shortcuts.get('Control+Alt+R')!
  r.key.apply(OFF)
  stale()
  r.key.apply(ON)
  const late = r.shortcuts.get('Control+Alt+R')!
  r.key.stop()
  expect(r.shortcuts.size).toBe(0)
  late()
  await new Promise((resolve) => setTimeout(resolve, 0))
  expect(r.steps).toEqual([])
})

test('Read result on the overlay does what the key does, and nothing while the setting is off', async () => {
  const r = rig({ taken: true }) // another program holds the key: the button is the way that is left
  await r.key.press()
  expect(r.steps).toEqual([])
  r.key.apply(ON)
  await r.key.press()
  expect(r.steps).toEqual(['hide', `take ${DISPLAY.id}`, 'restore', 'read', 'call'])
  r.key.apply(OFF)
  await r.key.press()
  expect(takePicture).toHaveBeenCalledTimes(1)
})

test('one press at a time', async () => {
  const r = rig()
  r.key.apply(ON)
  let answer = (_: Outcome) => {}
  r.deps.read = () => new Promise((resolve) => (answer = resolve))
  await r.press()
  await r.press()
  expect(takePicture).toHaveBeenCalledTimes(1)
  answer({ problem: 'no_report' })
  await new Promise((resolve) => setTimeout(resolve, 0))
  await r.press()
  expect(takePicture).toHaveBeenCalledTimes(2)
})

test('a key held down is one press, however long it is held, and the next press is another', async () => {
  const r = rig()
  r.key.apply(ON)
  await r.press()
  await r.press('Control+Alt+R', 1000) // Windows' slowest first repeat
  for (let i = 0; i < 100; i += 1) await r.press('Control+Alt+R', 33)
  expect(takePicture).toHaveBeenCalledTimes(1)
  await r.press('Control+Alt+R', HELD_MS)
  expect(takePicture).toHaveBeenCalledTimes(2)
})

test('a Windows that never gives the picture leaves the overlay back, the key alive, and a late picture unread', async () => {
  vi.useFakeTimers()
  const r = rig()
  r.key.apply(ON)
  let late = (_: Picture) => {}
  takePicture.mockImplementation(() => new Promise((resolve) => (late = resolve)))
  r.shortcuts.get('Control+Alt+R')!()
  await vi.advanceTimersByTimeAsync(PICTURE_MS - 1)
  expect(r.steps).toEqual(['hide'])
  await vi.advanceTimersByTimeAsync(1)
  expect(r.steps).toEqual(['hide', 'restore', 'call'])
  expect(r.calls).toEqual([['map_result', { problem: 'no_picture' }]])
  late(picture())
  await vi.advanceTimersByTimeAsync(1)
  expect(r.steps).toEqual(['hide', 'restore', 'call'])
  takePicture.mockResolvedValue(picture())
  await r.key.press()
  expect(r.steps.slice(3)).toEqual(['hide', 'restore', 'read', 'call'])
})

test('no picture and no display are no_picture, and nothing is read', async () => {
  const gone = rig({ display: undefined })
  gone.key.apply(ON)
  await gone.press()
  expect(takePicture).not.toHaveBeenCalled()
  expect(gone.calls).toEqual([['map_result', { problem: 'no_picture' }]])

  const refused = rig()
  refused.key.apply(ON)
  takePicture.mockResolvedValue(null)
  await refused.press()
  expect(refused.steps).toEqual(['hide', 'restore', 'call'])
  expect(refused.calls).toEqual([['map_result', { problem: 'no_picture' }]])
})

test('whatever throws, the overlay comes back, the next press works, and the log has no more than a fixed line', async () => {
  const secret = 'Danica 396649'
  const fail = (): never => {
    throw new Error(secret)
  }
  const cases: [string, (r: ReturnType<typeof rig>) => void, Outcome | null][] = [
    ['the overlay', (r) => (r.deps.hideOverlay = async () => fail()), { problem: 'no_picture' }],
    ['the picture', () => takePicture.mockImplementation(fail), { problem: 'no_picture' }],
    ['the reading', (r) => (r.deps.read = async () => fail()), { problem: 'unreadable' }],
    ['the core', (r) => (r.deps.call = async () => fail()), null],
  ]
  for (const [what, breaks, told] of cases) {
    const r = rig()
    r.key.apply(ON)
    breaks(r)
    await r.press()
    if (told !== null) expect(r.calls, what).toEqual([['map_result', told]])
    expect(r.steps.filter((s) => s === 'hide').length, what).toBe(r.steps.filter((s) => s === 'restore').length)
    expect(r.warnings.join(' '), what).not.toContain(secret)
    takePicture.mockResolvedValue(null)
    r.deps.hideOverlay = async () => () => undefined
    r.deps.call = async (name, args) => r.calls.push([name, args])
    await r.press()
    expect(r.calls.at(-1), what).toEqual(['map_result', { problem: 'no_picture' }])
  }
})
