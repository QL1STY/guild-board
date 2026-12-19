import { useSyncExternalStore } from 'react'
import type { ThemeName } from '../theme.ts'
import { subscribeWinter, winterShown } from './sky.ts'

/**
 * Whether the winter decorations show, and on which theme: what SnowCap and WinterLights read from the store that the window's
 * sky layer keeps (sky.ts, setWinterShown). Where the page is drawn to text (the interface's tests), as before any layer,
 * nothing shows.
 */
export function useWinter(): { winter: boolean; theme: ThemeName } {
  return useSyncExternalStore(subscribeWinter, winterShown, winterShown)
}
