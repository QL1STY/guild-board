/**
 * Reading a result from the map's Report page when the player presses its key, or Read result on the open overlay (the design
 * of 2026-12-22). The key is held only
 * while the player has this turned on. One press: the overlay goes off the screen, one picture of its display is taken
 * (capture.ts), the overlay comes back, the picture is read (reader.ts) and the core is told what was on the page, never the
 * picture. Nothing else starts it: no timer, no event of the game's and no start of Guild Board's. Nothing of the picture or
 * of what it says goes to the log.
 */
import { takePicture, type Picture } from './capture.js'
import type { DisplayInfo } from './displays.js'
import type { Hotkey, HotkeyState } from './hotkey.js'
import type { Outcome } from './reading.js'

/**
 * Windows calls a key again and again while it is held down, first after a second at the most (the slowest repeat the player can
 * choose): a call that comes sooner than this after the last one is the same press.
 */
export const HELD_MS = 1100
/** A picture takes a fraction of a second: a Windows that has given none by now will not. */
export const PICTURE_MS = 3000

/** The settings read here: `Settings` of the channel has them. A core that does not know them leaves this off. */
export interface ResultSettings {
  results_enabled?: boolean
  results_hotkey?: string
}

export interface ResultDeps {
  hotkey: Pick<Hotkey, 'hold' | 'release' | 'state'>
  /** Takes the overlay off the screen; gives back what puts it there again (`Overlay.hideForPicture`). */
  hideOverlay(): Promise<() => void>
  /** The display the overlay covers, or undefined while there is none. */
  display(): DisplayInfo | undefined
  read(picture: Picture): Promise<Outcome>
  call(name: 'map_result', args: Outcome): Promise<unknown>
  /** A line for the log. */
  warn?(text: string): void
  /** Milliseconds of a clock that only goes on; `performance.now` unless a test says otherwise. */
  now?(): number
}

export class ResultKey {
  private settings: ResultSettings = {}
  private held: string | undefined // the settings' text of the key asked for
  private busy = false
  private called = -Infinity // when Windows last called the key
  private refused: string | null = null

  constructor(private readonly deps: ResultDeps) {}

  get state(): HotkeyState {
    return this.deps.hotkey.state
  }

  /**
   * The settings, after every change. `between` runs once a key that is given up has been let go of and before a new one is
   * asked for: the overlay asks for its own there, so that the two can change places. True when the state changed.
   */
  apply(settings: ResultSettings, between?: () => void): boolean {
    const before = this.state
    this.settings = settings
    const on = settings.results_enabled === true
    if (!on || settings.results_hotkey !== this.held) this.deps.hotkey.release()
    this.held = on ? settings.results_hotkey : undefined
    between?.()
    // A key another program held is asked for again with any settings, as when the player saves it again.
    if (on && this.state !== 'held') this.hold(settings.results_hotkey ?? '')
    return this.state !== before
  }

  /** As Guild Board ends. */
  stop(): void {
    this.settings = {}
    this.held = undefined
    this.deps.hotkey.release()
  }

  private hold(text: string): void {
    const state = this.deps.hotkey.hold(text, () => this.keyed())
    if (state !== 'taken') this.refused = null
    else if (text !== this.refused) {
      this.refused = text
      this.deps.warn?.(`Windows refused the key that reads a result, ${text}; another program may hold it`)
    }
  }

  /** Windows called the key: a press, or the same press still held. */
  private keyed(): void {
    const now = this.deps.now?.() ?? performance.now()
    const held = now - this.called < HELD_MS
    this.called = now
    if (!held) void this.press()
  }

  /** The player pressed the key, or Read result on the overlay. */
  async press(): Promise<void> {
    if (this.busy || this.settings.results_enabled !== true) return
    this.busy = true
    try {
      // The picture has no name here: the reading takes it over, wipes it and ends with it (reader.ts).
      const outcome = await this.picture().then((picture) => (picture === null ? ({ problem: 'no_picture' } as const) : this.read(picture)))
      await this.deps.call('map_result', outcome)
    } catch {
      this.deps.warn?.('A result could not be handed to the core.')
    } finally {
      this.busy = false
    }
  }

  /** One picture of the overlay's display, with the overlay not in it, or null. */
  private async picture(): Promise<Picture | null> {
    let restore: (() => void) | undefined
    try {
      restore = await this.deps.hideOverlay()
      const display = this.deps.display()
      return display === undefined ? null : await inTime(takePicture(display))
    } catch {
      return null
    } finally {
      restore?.()
    }
  }

  private async read(picture: Picture): Promise<Outcome> {
    try {
      return await this.deps.read(picture)
    } catch {
      return { problem: 'unreadable' }
    }
  }
}

/** The picture, or null once Windows has taken too long: one that comes later is let go unread. */
function inTime(taking: Promise<Picture | null>): Promise<Picture | null> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => resolve(null), PICTURE_MS)
    taking.then(resolve, reject).finally(() => clearTimeout(timer))
  })
}
