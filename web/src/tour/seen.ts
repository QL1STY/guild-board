/*
 * Whether the tour was seen on this PC: the core's setting `tour_seen`. The site's browser demo has no core to keep it, so the
 * visitor's browser does; one that keeps nothing counts as seen, or the tour would start at every visit.
 */
import type { Settings } from '../types.ts'

const KEPT = 'guildboard-tour-seen'
const ON_SITE = import.meta.env.VITE_SITE_DEMO === '1'

export function tourSeen(settings: Settings, onSite = ON_SITE): boolean {
  if (!onSite) return settings.tour_seen !== false // a recording or a core from before the tour has none
  try {
    return localStorage.getItem(KEPT) === '1'
  } catch {
    return true
  }
}

/** Remembers it. What cannot be saved is let go: the tour does not come back while the window is open. */
export async function markTourSeen(save: (changes: Partial<Settings>) => Promise<void>, onSite = ON_SITE): Promise<void> {
  try {
    if (onSite) localStorage.setItem(KEPT, '1')
    else await save({ tour_seen: true })
  } catch {
    // Nothing to tell the player: they have seen it.
  }
}
