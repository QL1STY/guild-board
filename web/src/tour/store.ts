/* Whether the tour is on: one for the window, so that Settings can start what App shows. */
import { useSyncExternalStore } from 'react'

let on = false
const listeners = new Set<() => void>()

function set(value: boolean): void {
  if (on === value) return
  on = value
  for (const listener of listeners) listener()
}

export const startTour = (): void => set(true)
export const endTour = (): void => set(false)

const subscribe = (listener: () => void) => {
  listeners.add(listener)
  return () => void listeners.delete(listener)
}

export const useTouring = (): boolean => useSyncExternalStore(subscribe, () => on, () => false)
