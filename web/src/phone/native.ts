/**
 * The two things the phone's page asks of Android, through the plugins on the page: the back button, and the look of the phone's own
 * bars. In a browser there is no Capacitor, and neither does anything.
 */

type Plugins = {
  App?: {
    addListener: (event: 'backButton', heard: () => void) => Promise<{ remove: () => Promise<void> }>
    minimizeApp: () => Promise<void>
  }
  SystemBars?: { setStyle: (options: { style: 'DARK' | 'LIGHT' }) => Promise<void> }
  /** Guild Board's own, phone/android's GroundPlugin.kt. */
  Ground?: { wear: (colours: { top: string; bottom: string }) => Promise<void> }
}

const plugins = (): Plugins => (globalThis as { Capacitor?: { Plugins?: Plugins } }).Capacitor?.Plugins ?? {}

/** Calls `back` at each press of the phone's back button, and leaves the app where it had nothing to go back from. Returns the end. */
export function onBack(back: () => boolean): () => void {
  const app = plugins().App
  if (app === undefined) return () => {}
  const listening = app.addListener('backButton', () => {
    if (!back()) void app.minimizeApp()
  })
  return () => void listening.then((one) => one.remove())
}

/** The build may shorten "#112233" to "#123", which Android does not read. */
const six = (colour: string) => (colour.length === 4 ? colour.replace(/[0-9a-f]/gi, '$&$&') : colour)

/**
 * The letters in the phone's bars, and the colours behind them, as "#RRGGBB". Android's DARK is a dark page with light letters. The
 * colours show only where the WebView is older than 140 and the page ends at the bars; elsewhere the page lies under them.
 */
export function wearBars(dark: boolean, top: string, bottom: string): void {
  void plugins().SystemBars?.setStyle({ style: dark ? 'DARK' : 'LIGHT' }).catch(() => {})
  void plugins().Ground?.wear({ top: six(top), bottom: six(bottom) }).catch(() => {})
}
