import { useCallback } from 'react'
import { api, ApiError, messageOf } from '../api.ts'
import type { Live } from '../live.ts'
import type { Streak } from '../types.ts'
import { showNote } from '../ui/note.tsx'
import { changedNote, nothingNote, refusedNote, undoneNote } from '../ui/noteview.ts'

/*
 * Restore, from the top bar's panel, the profile card and the Board's widget (the winter design, 7.3): the core checks the
 * day and keeps the restore in its synced setting; the note at the top says what changed, with Undo, as for a tick.
 */

type Restored = { streak: Streak; change: string }

/** Takes back a restore pressed today; the note says it was undone, or why not. */
async function undoRestore(live: Live, day: string, change: string): Promise<void> {
  try {
    await api.delete(`/api/streak/restore/${encodeURIComponent(day)}`)
    showNote((id) => undoneNote(id, change, false))
  } catch (error) {
    if (error instanceof ApiError && error.status === 409) showNote((id) => nothingNote(id, error.message))
    else showNote((id) => refusedNote(id, messageOf(error)))
  }
  await live.refresh()
}

/** Restores a missed day: the change in the note with Undo ("Restored Wednesday"), or the core's refusal in brown. */
async function restore(live: Live, day: string): Promise<void> {
  try {
    const { change } = await api.post<Restored>('/api/streak/restore', { day })
    showNote((id) => changedNote(id, change), () => void undoRestore(live, day, change))
  } catch (error) {
    showNote((id) => refusedNote(id, messageOf(error)))
  }
  await live.refresh()
}

/** What a Restore button calls with the day offered: it posts the restore, shows the note and reads the status again. */
export function useRestore(live: Live): (day: string) => void {
  return useCallback((day: string) => void restore(live, day), [live])
}
