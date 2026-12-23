import { type CSSProperties, useEffect, useLayoutEffect, useRef, useState } from 'react'
import '../styles/tour.css'
import { type Live, useModel } from '../live.ts'
import { hashOf, type Page, pageOf } from '../route.ts'
import type { Pulls } from '../types.ts'
import { markTourSeen, tourSeen } from './seen.ts'
import { type TourStep, tourSteps } from './steps.ts'
import { endTour, startTour, useTouring } from './store.ts'
import { cardPlace, holeOf, type Rect, type Size, unionOf } from './tourview.ts'

/** A control that has not come after this long is not waited for: the card shows in the middle, and moves to it if it comes. */
const WAIT_MS = 700
/** A page still filling in moves its controls: this long after a step opens, one that left the window is brought back into it. */
const SETTLE_MS = 1600
/** The light and the card glide this long to the next step (--t-move, and the browser's own lateness). */
const GLIDE_MS = 340

const FOCUSABLE = 'a[href], button:not(:disabled), input:not(:disabled), select:not(:disabled), textarea:not(:disabled), [tabindex="0"]'
/** The parts of a control: one element can belong to several, as the Board does to Edit while it is arranged. */
const partsOf = (target: string) => [...document.querySelectorAll<HTMLElement>(`[data-tour~="${target}"]`)]
/** What the keyboard reaches in `part`, in its order: nothing that is hidden, inert or left to the arrow keys. */
const stopsIn = (part: HTMLElement) =>
  [...(part.matches(FOCUSABLE) ? [part] : []), ...part.querySelectorAll<HTMLElement>(FOCUSABLE)].filter((stop) => stop.tabIndex >= 0 && stop.offsetParent !== null && stop.closest('[inert]') === null)

type Spot = { rect: Rect | null; waited: boolean }

/** Brings a control into the window: a tall one from its head, any other to the middle. */
function bring(parts: readonly HTMLElement[]): void {
  const rect = unionOf(parts.map((part) => part.getBoundingClientRect()))
  if (rect === null) return
  if (rect.height > window.innerHeight * 0.7) window.scrollTo(0, Math.max(0, rect.top + window.scrollY - window.innerHeight * 0.2))
  else parts[0].scrollIntoView({ block: 'center' })
}

/** Where the step's control is, followed at every frame: the page may still fill in, scroll or change its size. */
function useSpot(step: TourStep): Spot {
  const { id, target } = step
  const [spot, setSpot] = useState<Spot & { id: string }>({ id: '', rect: null, waited: false })
  useLayoutEffect(() => {
    const began = performance.now()
    let frame = 0
    let brought = false
    let last = ''
    const look = () => {
      const parts = target === null ? [] : partsOf(target)
      let rect = unionOf(parts.map((part) => part.getBoundingClientRect()))
      if (rect !== null && rect.width === 0) rect = null
      const age = performance.now() - began
      if (rect !== null) {
        const gone = rect.top + Math.min(rect.height, 40) > window.innerHeight || rect.top + rect.height < 40
        const cut = rect.height < window.innerHeight * 0.7 && (rect.top < 8 || rect.top + rect.height > window.innerHeight - 8)
        if (!brought || ((gone || cut) && age < SETTLE_MS)) {
          brought = true
          bring(parts)
          rect = unionOf(parts.map((part) => part.getBoundingClientRect()))
        }
      }
      const waited = target === null || age > WAIT_MS
      const now = `${waited} ${rect === null ? '' : [rect.left, rect.top, rect.width, rect.height].map((one) => one.toFixed(1)).join(' ')}`
      if (now !== last) {
        last = now
        setSpot({ id, rect, waited })
      }
      frame = requestAnimationFrame(look)
    }
    look()
    return () => cancelAnimationFrame(frame)
  }, [id, target])
  return spot.id === id ? spot : { rect: null, waited: target === null }
}

/** The longest sentence of the ring that the card repeats: a longer one gives way to the few words beside it. */
const LONGEST_SAID = 220

/**
 * What the page says of the import from the moment the player presses what is lit, for as long as the step shows: the ring's whole
 * sentence, or the words beside it. A press the core refuses, or one that finds nothing new, is answered too.
 */
function useSaid(step: TourStep): string | null {
  const { id, statusOf, target } = step
  const [said, setSaid] = useState<{ id: string; text: string } | null>(null)
  useEffect(() => {
    if (statusOf === undefined) return
    let timer: ReturnType<typeof setInterval> | undefined
    const read = () => {
      const label = document.querySelector(`[data-testid="${statusOf}"]`)
      if (label === null) return
      const words = label.textContent?.trim() ?? ''
      const sentence = label.parentElement?.querySelector('[aria-label]')?.getAttribute('aria-label') ?? ''
      setSaid({ id, text: sentence !== '' && sentence.length <= LONGEST_SAID ? sentence : words })
    }
    const onClick = (event: MouseEvent) => {
      if (event.target instanceof Element && event.target.closest(`[data-tour~="${target}"]`) !== null) timer ??= setInterval(read, 200)
    }
    window.addEventListener('click', onClick, true)
    return () => {
      window.removeEventListener('click', onClick, true)
      clearInterval(timer)
    }
  }, [id, statusOf, target])
  return said !== null && said.id === id ? said.text : null
}

function useView(): Size {
  const [view, setView] = useState<Size>(() => ({ width: window.innerWidth, height: window.innerHeight }))
  useEffect(() => {
    const onSize = () => setView({ width: window.innerWidth, height: window.innerHeight })
    window.addEventListener('resize', onSize)
    return () => window.removeEventListener('resize', onSize)
  }, [])
  return view
}

const px = ({ left, top, width, height }: Rect): CSSProperties => ({ left, top, width, height })

/**
 * The tour (option A of its design): the window dims, the step's control shows through a hole with a gold edge, and a card beside it says
 * what it is for. The control works: a press on it does what it always does. Everything else rests until the tour ends.
 */
export function Tour({ live, onEnd }: { live: Live; onEnd: () => void }) {
  const { data: pulls } = useModel<Pulls>('/api/pulls', live.version)
  const login = pulls?.import.login
  const steps = tourSteps({
    login: login === 'on' || login === 'minting',
    loginNeeded: live.status?.sync.state === 'login_needed',
    online: live.status?.online.state ?? 'signed_out',
    overlayKey: live.settings?.overlay_hotkey ?? '',
    resultKey: live.settings?.results_hotkey ?? '',
  })
  const [at, setAt] = useState(0)
  const step = steps[at]
  const last = at === steps.length - 1
  const view = useView()
  const spot = useSpot(step)
  const said = useSaid(step)
  const card = useRef<HTMLElement>(null)
  const [size, setSize] = useState<Size>({ width: 380, height: 190 })
  const [gliding, setGliding] = useState(true)
  const hole = spot.rect === null ? null : holeOf(spot.rect, view)
  // While the pointer is down on the card it stays: a press that closes something lit would move its button away from under it.
  const [held, setHeld] = useState<ReturnType<typeof cardPlace> | null>(null)
  const free = cardPlace(hole, size, view)
  const place = held ?? free
  const shown = spot.rect !== null || spot.waited

  useLayoutEffect(() => {
    const box = card.current
    if (box !== null && (box.offsetWidth !== size.width || box.offsetHeight !== size.height)) setSize({ width: box.offsetWidth, height: box.offsetHeight })
  })

  // The step's page. A link that is lit is followed, and the tour goes on from where it led. Who leaves in another way is brought back
  // once; who leaves again wants out.
  const leaves = useRef(0)
  const followed = useRef(false)
  useEffect(() => {
    leaves.current = 0
    followed.current = false
    const { page } = step
    if (page === null) return
    if (pageOf(window.location.hash) !== page) window.location.hash = hashOf(page)
    const onClick = (event: MouseEvent) => {
      if (event.target instanceof Element && step.target !== null && event.target.closest(`[data-tour~="${step.target}"]`) !== null) followed.current = true
    }
    const onHash = () => {
      if (followed.current || pageOf(window.location.hash) === page) return
      leaves.current += 1
      if (leaves.current > 1) onEnd()
      else window.location.hash = hashOf(page)
    }
    window.addEventListener('click', onClick, true)
    window.addEventListener('hashchange', onHash)
    return () => {
      window.removeEventListener('click', onClick, true)
      window.removeEventListener('hashchange', onHash)
    }
  }, [step.id]) // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    setGliding(true)
    const timer = setTimeout(() => setGliding(false), GLIDE_MS + (spot.rect === null ? WAIT_MS : 0))
    return () => clearTimeout(timer)
  }, [step.id, spot.rect === null]) // eslint-disable-line react-hooks/exhaustive-deps

  // The focus goes to the card at each step, where Enter goes on, and stays in it and in the control it shows.
  useEffect(() => {
    if (shown) card.current?.focus({ preventScroll: true })
  }, [step.id, shown])
  const go = (by: 1 | -1) => {
    // An arrangement of the Board begun at its step is kept: its Done is pressed.
    if (step.target !== null) document.querySelector<HTMLElement>(`[data-tour-done="${step.target}"]`)?.click()
    setAt((was) => Math.max(0, Math.min(steps.length - 1, was + by)))
  }
  const forward = () => (last ? onEnd() : go(1))
  const keys = useRef<(event: KeyboardEvent) => void>(() => undefined)
  keys.current = (event) => {
    // In what is lit, the keys are the page's own: the arrows move a widget or a choice, and Esc closes a panel that is open there.
    const parts = step.target === null ? [] : partsOf(step.target)
    const onPage = event.target instanceof Element && parts.some((part) => part.contains(event.target as Element))
    if (event.key === 'Escape' && parts.some((part) => part.matches('[role="dialog"]'))) return
    if (event.key === 'Escape') onEnd()
    else if (event.key === 'Enter' && document.activeElement === card.current) forward()
    else if (event.key === 'ArrowRight' && !onPage) {
      if (!last) go(1)
    } else if (event.key === 'ArrowLeft' && !onPage) go(-1)
    else if (event.key === 'Tab') {
      const own = card.current === null ? [] : stopsIn(card.current)
      const stops = [...new Set([...parts.flatMap(stopsIn), ...own])]
      const now = stops.indexOf(document.activeElement as HTMLElement)
      const to = now < 0 ? (event.shiftKey ? stops.length - 1 : 0) : (now + (event.shiftKey ? -1 : 1) + stops.length) % stops.length
      stops[to]?.focus({ preventScroll: own.includes(stops[to]) })
    } else return
    event.preventDefault()
    event.stopPropagation()
  }
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => keys.current(event)
    window.addEventListener('keydown', onKey, true)
    return () => window.removeEventListener('keydown', onKey, true)
  }, [])

  // Without a hole the light has closed on the middle of the window, so that it opens from there at the next one.
  const lit = hole ?? { left: view.width / 2, top: view.height / 2, width: 0, height: 0 }
  const right = lit.left + lit.width
  const bottom = lit.top + lit.height
  return (
    <div className={gliding ? 'tour gliding' : 'tour'} data-testid="tour" data-step={step.id}>
      {/* What takes the clicks beside the hole: four places around it, so that the hole itself lets them through. */}
      <i style={px({ left: 0, top: 0, width: view.width, height: lit.top })} />
      <i style={px({ left: 0, top: bottom, width: view.width, height: view.height - bottom })} />
      <i style={px({ left: 0, top: lit.top, width: lit.left, height: lit.height })} />
      <i style={px({ left: right, top: lit.top, width: view.width - right, height: lit.height })} />
      <div className={hole === null ? 'tour-hole none' : lit.height < 64 && lit.width < 400 ? 'tour-hole pill' : 'tour-hole'} style={px(lit)} aria-hidden="true" />
      <section
        ref={card}
        className={shown ? 'tour-card' : 'tour-card waiting'}
        role="dialog"
        aria-modal="true"
        tabIndex={-1}
        aria-labelledby="tour-title"
        aria-describedby="tour-body"
        style={{ left: place.left, top: place.top }}
        onPointerDown={() => {
          setHeld(free)
          window.addEventListener('pointerup', () => setTimeout(() => setHeld(null)), { once: true })
        }}
      >
        {/* Said when the step changes: the focus stays on the card, so nothing else tells of it. */}
        <div aria-live="polite">
          <h2 id="tour-title">{step.title}</h2>
          <p id="tour-body">{step.body}</p>
        </div>
        {step.keys !== undefined && step.keys.length > 0 && (
          <p className="tour-keys">
            {step.keys.map((key, index) => (
              <kbd key={index}>{key}</kbd>
            ))}
          </p>
        )}
        <p className="tour-said" role="status">
          {said}
        </p>
        <div className="tour-foot">
          <span className="tour-dots" role="img" aria-label={`Step ${at + 1} of ${steps.length}`}>
            {steps.map((one, index) => (
              <i key={one.id} className={index === at ? 'on' : undefined} />
            ))}
          </span>
          <span className="gb-grow" />
          {!last && (
            <button type="button" className="tour-plain" onClick={onEnd}>
              Skip
            </button>
          )}
          {at > 0 && (
            <button type="button" className="tour-plain" onClick={() => go(-1)}>
              Back
            </button>
          )}
          <button type="button" className="gb-btn" onClick={forward}>
            {last ? 'Done' : 'Next'}
          </button>
        </div>
      </section>
    </div>
  )
}

/**
 * The tour's place in the window: it starts by itself once, on a new player's first Board, and again from Settings, Help. What is new
 * after an update is read first.
 */
export function TourHost({ live, page }: { live: Live; page: Page }) {
  const touring = useTouring()
  const started = useRef(false)
  const due = page === 'board' && live.settings !== null && live.status !== null && live.status.whats_new === null && !tourSeen(live.settings)
  useEffect(() => {
    if (!due || started.current) return
    started.current = true
    startTour()
  }, [due])
  if (!touring) return null
  const end = () => {
    started.current = true
    endTour()
    void markTourSeen(live.saveSettings)
    document.querySelector<HTMLElement>('.gb-title')?.focus({ preventScroll: true })
  }
  return <Tour live={live} onEnd={end} />
}
