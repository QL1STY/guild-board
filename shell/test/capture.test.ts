import { beforeEach, expect, test, vi } from 'vitest'
import type { DisplayInfo } from '../src/displays.js'

const getSources = vi.hoisted(() => vi.fn())
vi.mock('electron', () => ({ desktopCapturer: { getSources } }))
const { takePicture } = await import('../src/capture.js')

const ULTRAWIDE: DisplayInfo = { id: 11, bounds: { x: 0, y: 0, width: 3440, height: 1440 }, scaleFactor: 1, primary: true }
const SCALED: DisplayInfo = { id: 22, bounds: { x: 3440, y: 0, width: 1707, height: 960 }, scaleFactor: 1.5, primary: false }

/** A display's picture as Electron hands it over. */
const source = (display_id: string, width = 4, height = 2) => ({
  display_id,
  thumbnail: { isEmpty: () => width === 0, getSize: () => ({ width, height }), toBitmap: () => Buffer.alloc(width * height * 4, Number(display_id) || 0) },
})

beforeEach(() => {
  getSources.mockReset() // in braces: a function given back here would be run as the test's clean-up
})

test('one picture of the display asked for, in its own pixels, and the others are dropped', async () => {
  getSources.mockResolvedValue([source('11'), source('22')])
  const picture = await takePicture(SCALED)
  expect(getSources).toHaveBeenCalledTimes(1)
  expect(getSources).toHaveBeenCalledWith({ types: ['screen'], thumbnailSize: { width: 2561, height: 1440 } })
  expect(picture).toEqual({ width: 4, height: 2, bgra: Buffer.alloc(32, 22) })
})

test('no picture of another display is ever given in its place', async () => {
  getSources.mockResolvedValue([source('11')])
  expect(await takePicture(SCALED)).toBeNull()
})

test('Windows that names no display is believed only where there is one', async () => {
  getSources.mockResolvedValue([source('')])
  expect(await takePicture(ULTRAWIDE)).toEqual({ width: 4, height: 2, bgra: Buffer.alloc(32) })
  getSources.mockResolvedValue([source(''), source('')])
  expect(await takePicture(ULTRAWIDE)).toBeNull()
})

test('an empty picture and a refusal are no picture', async () => {
  getSources.mockResolvedValue([source('11', 0, 0)])
  expect(await takePicture(ULTRAWIDE)).toBeNull()
  getSources.mockRejectedValue(new Error('refused'))
  expect(await takePicture(ULTRAWIDE)).toBeNull()
})

test('a second press while the first is read takes no second picture', async () => {
  let answer = (_: unknown[]) => {}
  getSources.mockReturnValue(new Promise((resolve) => (answer = resolve)))
  const first = takePicture(ULTRAWIDE)
  expect(await takePicture(ULTRAWIDE)).toBeNull()
  answer([source('11')])
  expect(await first).not.toBeNull()
  expect(getSources).toHaveBeenCalledTimes(1)
  getSources.mockResolvedValue([source('11')])
  expect(await takePicture(ULTRAWIDE)).not.toBeNull()
})
