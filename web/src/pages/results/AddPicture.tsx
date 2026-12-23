import { useCallback, useEffect, useRef, useState } from 'react'
import { api, messageOf } from '../../api.ts'
import type { MapResultMessage, ResultTeam } from '../../resultstypes.ts'
import { facesOf, ResultToast } from './ResultToast.tsx'
import { readPicture } from './readPicture.ts'
import { type Said, said } from './resultsview.ts'

/** The first picture of what was pasted or dropped, or null. */
const pictureOf = (data: DataTransfer | null): File | null =>
  [...(data?.files ?? [])].find((file) => file.type.startsWith('image/')) ?? null

type Answer = { said: Said; characters: number[] }

/**
 * Add a screenshot: a picture picked, pasted anywhere on the page or dropped on it is read here, and only its numbers go
 * to the core. The answer shows in a card over the page, which moves nothing under it.
 */
export function usePictures(onAdded: () => void) {
  const input = useRef<HTMLInputElement>(null)
  const [reading, setReading] = useState(false)
  const [answer, setAnswer] = useState<Answer | null>(null)
  const busy = useRef(false)

  const add = useCallback(async (file: File) => {
    if (busy.current) return
    busy.current = true
    setReading(true)
    setAnswer(null)
    try {
      const found = await readPicture(file)
      if ('problem' in found) {
        setAnswer({ said: said({ outcome: found.problem, dps: null, characters: [], by: null, best: null, at: null }, 'picture'), characters: [] })
      } else {
        const message = await api.post<MapResultMessage>('/api/results', found.body)
        setAnswer({ said: said(message, 'picture'), characters: message.characters })
        onAdded()
      }
    } catch (error) {
      setAnswer({ said: { title: 'The result was not kept', dps: null, text: messageOf(error) }, characters: [] })
    } finally {
      busy.current = false
      setReading(false)
    }
  }, [onAdded])

  useEffect(() => {
    const onPaste = (event: ClipboardEvent) => {
      const file = pictureOf(event.clipboardData)
      if (file === null) return
      event.preventDefault()
      void add(file)
    }
    const carriesFiles = (event: DragEvent) => event.dataTransfer?.types.includes('Files') === true
    const onOver = (event: DragEvent) => {
      if (carriesFiles(event)) event.preventDefault() // else the drop opens the file in place of the page
    }
    const onDrop = (event: DragEvent) => {
      if (!carriesFiles(event)) return
      event.preventDefault()
      const file = pictureOf(event.dataTransfer)
      if (file !== null) void add(file)
    }
    window.addEventListener('paste', onPaste)
    window.addEventListener('dragover', onOver)
    window.addEventListener('drop', onDrop)
    return () => {
      window.removeEventListener('paste', onPaste)
      window.removeEventListener('dragover', onOver)
      window.removeEventListener('drop', onDrop)
    }
  }, [add])

  const button = (
    <button
      type="button"
      className="gb-btn"
      title="Paste, drop or pick a screenshot of the Report page"
      aria-disabled={reading}
      onClick={() => input.current?.click()}
    >
      {reading ? 'Reading…' : 'Add a screenshot'}
    </button>
  )

  const card = (teams: readonly ResultTeam[]) => (
    <>
      <input
        ref={input}
        type="file"
        accept="image/*"
        hidden
        data-testid="results-file"
        onChange={(event) => {
          const file = event.target.files?.[0]
          event.target.value = '' // the same file can be picked again
          if (file !== undefined) void add(file)
        }}
      />
      <div className="rs-answer" role="status">
        {answer !== null && <ResultToast said={answer.said} team={facesOf(answer.characters, teams)} onClose={() => setAnswer(null)} />}
      </div>
    </>
  )

  return { button, card }
}
