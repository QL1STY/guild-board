/**
 * The one place that takes a picture of the screen (CLAUDE.md's rules, the player's choice of 2026-12-22): one picture of one
 * display, when the player presses the key or the button that reads a map's result, and never by itself. It asks for screens
 * and never for a window, so that the game's is not looked for, and touches no process. The picture is given back in memory;
 * whoever reads it lets it go, and nothing here writes, logs or sends it. tests/test_handsoff.py pins all of this.
 */
import { desktopCapturer } from 'electron'
import type { DisplayInfo } from './displays.js'

/** A display's picture: four bytes a pixel, blue, green, red and one unused. */
export interface Picture {
  width: number
  height: number
  bgra: Uint8Array
}

let taking = false

/** The picture of `display`, or null: refused, empty, a display that is gone, or another picture still being taken. */
export async function takePicture(display: DisplayInfo): Promise<Picture | null> {
  if (taking) return null
  taking = true
  try {
    const thumbnailSize = {
      width: Math.round(display.bounds.width * display.scaleFactor),
      height: Math.round(display.bounds.height * display.scaleFactor),
    }
    // Electron hands over every display at once: those that were not asked for are dropped here, unread.
    const screens = await desktopCapturer.getSources({ types: ['screen'], thumbnailSize })
    const asked = screens.find((screen) => screen.display_id === String(display.id))
      ?? (screens.length === 1 && screens[0].display_id === '' ? screens[0] : undefined)
    if (asked === undefined || asked.thumbnail.isEmpty()) return null
    return { ...asked.thumbnail.getSize(), bgra: asked.thumbnail.toBitmap() }
  } catch {
    return null
  } finally {
    taking = false
  }
}
