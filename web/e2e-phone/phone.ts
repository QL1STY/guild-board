/* What the browser tests and the pictures share: the camera that shows a code, and the steps to a paired phone. */
import { expect, type Page } from '@playwright/test'
import qrcode from 'qrcode-generator'
import { PAIR_CODE, standIn, T0, type Stand } from './server.ts'

/** The phone's camera is a canvas that shows this code; null refuses the camera. */
export async function camera(page: Page, text: string | null): Promise<void> {
  let cells: boolean[][] | null = null
  if (text !== null) {
    const qr = qrcode(0, 'M')
    qr.addData(text)
    qr.make()
    const n = qr.getModuleCount()
    cells = Array.from({ length: n }, (_, y) => Array.from({ length: n }, (_, x) => qr.isDark(y, x)))
  }
  await page.addInitScript((modules: boolean[][] | null) => {
    navigator.mediaDevices.getUserMedia = async () => {
      if (modules === null) throw new DOMException('refused', 'NotAllowedError')
      const canvas = document.createElement('canvas')
      canvas.width = canvas.height = 480
      const pen = canvas.getContext('2d')!
      const size = Math.floor(400 / modules.length)
      const draw = () => {
        pen.fillStyle = 'white'
        pen.fillRect(0, 0, 480, 480)
        pen.fillStyle = 'black'
        modules.forEach((row, y) => row.forEach((dark, x) => dark && pen.fillRect(40 + x * size, 40 + y * size, size, size)))
      }
      draw()
      setInterval(draw, 100)
      return canvas.captureStream(10)
    }
  }, cells)
}

/**
 * The app's plugins, as a browser can stand in for them. Keep: The build's own stand-in holds the value in memory, so that a
 * reload would lose it; this one lasts a reload, as the Keystore does.
 */
async function keep(page: Page): Promise<void> {
  await page.addInitScript(() => {
    const asked = { left: 0, bars: '', ground: '' }
    Object.assign(window, { asked })
    ;(window as Window & { Capacitor?: unknown }).Capacitor = {
      Plugins: {
        Keep: {
          get: async () => ({ value: sessionStorage.getItem('keep') }),
          set: async ({ value }: { value: string }) => sessionStorage.setItem('keep', value),
          clear: async () => sessionStorage.removeItem('keep'),
        },
        // Android's back button is `window.back()`, and what the page asked of Android is in `window.asked`.
        App: {
          addListener: async (_: string, heard: () => void) => {
            Object.assign(window, { back: heard })
            return { remove: async () => {} }
          },
          minimizeApp: async () => void (asked.left += 1),
        },
        SystemBars: { setStyle: async ({ style }: { style: string }) => void (asked.bars = style) },
        Ground: { wear: async ({ top, bottom }: { top: string; bottom: string }) => void (asked.ground = `${top} ${bottom}`) },
      },
    }
  })
}

/** Opens the app at the demo's time, with the stand-in server and a camera that sees the pairing code. */
export async function open(page: Page, over: Partial<Stand> = {}, code: string | null = PAIR_CODE): Promise<Stand> {
  await page.clock.setFixedTime(over.now ?? T0)
  const stand = await standIn(page, over)
  await camera(page, code)
  await keep(page)
  await page.goto('/')
  return stand
}

/** Presses the phone's back button. */
export const back = (page: Page): Promise<void> => page.evaluate(() => (window as unknown as { back: () => void }).back())
type Asked = { left: number; bars: string; ground: string }
export const asked = (page: Page): Promise<Asked> => page.evaluate(() => (window as unknown as { asked: Asked }).asked)

export async function pair(page: Page, over: Partial<Stand> = {}): Promise<Stand> {
  const stand = await open(page, over)
  await page.getByRole('button', { name: 'Scan the code' }).click()
  await expect(page.getByRole('heading', { name: 'Today' })).toBeVisible()
  return stand
}
