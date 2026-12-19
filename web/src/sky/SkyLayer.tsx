import { useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from 'react'
import type { Live } from '../live.ts'
import type { ThemeName } from '../theme.ts'
import { reducedMotion } from '../ui/motion.tsx'
import {
  type Crystal, darkTheme, drawCrystals, drawFlakes, drawVeil, type Flake, inSeason, makeCrystals, makeFlakes, makeSheet, seeded,
  setWinterShown, skyClasses, skyPlan, type SnowPlace, stepCrystals, stepFlakes, veilColours, winterShown,
} from './sky.ts'
import '../styles/sky.css'
import '../styles/anastasya.css'

/** At most 40 frames a second (the winter design, section 10). */
const FRAME_MS = 1000 / 40
/** The veil fades in over 1.2 seconds when her theme is chosen, as the mockup's did. */
const VEIL_IN_MS = 1200

declare global {
  interface Window {
    /**
     * Set by the pictures' browser tests (web/screens) before the page loads, never by Guild Board: the sky is drawn once from
     * a fixed seed and nothing moves, so that a picture can be taken of a window whose motion has settled.
     */
    gbStill?: boolean
  }
}

function stillPictures(): boolean {
  return typeof window !== 'undefined' && window.gbStill === true
}

function subscribeVisibility(changed: () => void): () => void {
  document.addEventListener('visibilitychange', changed)
  return () => document.removeEventListener('visibilitychange', changed)
}

/** Whether the window is on screen: hidden or minimised, nothing moves. */
function useShown(): boolean {
  return useSyncExternalStore(subscribeVisibility, () => document.visibilityState !== 'hidden', () => true)
}

const REDUCE = '(prefers-reduced-motion: reduce)'

function subscribeReduced(changed: () => void): () => void {
  if (typeof matchMedia !== 'function') return () => undefined
  const query = matchMedia(REDUCE)
  query.addEventListener('change', changed)
  return () => query.removeEventListener('change', changed)
}

/** Whether Windows' "Animation effects" is off (prefers-reduced-motion), followed while the window is open. */
function useReducedMotion(): boolean {
  return useSyncExternalStore(subscribeReduced, reducedMotion, () => false)
}

/**
 * The sky of the window, made once and moved on from frame to frame: the flakes, the crystals, how far the veil has drifted
 * (seconds) and how far it has faded in (0 to 1).
 */
type Particles = { back: Flake[]; front: Flake[]; crystals: Crystal[]; rand: () => number; seconds: number; veilIn: number }

function makeParticles(still: boolean): Particles {
  // The pictures' still frame is the same every time; otherwise each window has its own sky.
  const rand = still ? seeded(20261218) : Math.random
  return { back: makeFlakes(130, false, rand), front: makeFlakes(60, true, rand), crystals: makeCrystals(28, rand), rand, seconds: 0, veilIn: 0 }
}

/**
 * The window's sky and its winter (the winter design, sections 8.1, 9 and 10), mounted once for the window, never on the
 * overlay's: the classes `<html>` wears (sky.ts, skyClasses), what SnowCap and WinterLights read, and the two canvases. One
 * lies behind the cards (Anastasya's veil and crystals, and the snow behind them) and one in front (the snow in front), at most
 * 40 frames a second, sized to the window at one pixel per CSS pixel: soft flakes read the same at a higher ratio, and on the
 * player's scaled screen the canvases cost a fraction (the controller's ruling for the sky). Everything is drawn from one small
 * sheet of pictures (sky.ts, makeSheet). Everything stops while the window is hidden, while the game runs and under reduced
 * motion: the canvases keep their last frame (one is drawn if none was) and the CSS animations are paused.
 */
export function SkyLayer({ live, theme }: { live: Live; theme: ThemeName }) {
  const settings = live.settings
  const status = live.status
  const decorations = settings?.winter_decorations ?? true
  const snow: SnowPlace = settings?.winter_snow ?? 'behind'
  // The core says whether its game day is in the season; a recording made before it did leaves it to the core's clock.
  const season = typeof status?.winter === 'boolean' ? status.winter : inSeason(live.now())
  const winter = decorations && season
  const shown = useShown()
  const reduced = useReducedMotion()
  const [pictures] = useState(stillPictures)
  const still = pictures || !shown || reduced || status?.game.running === true
  const plan = skyPlan({ theme, winter, snow })

  useLayoutEffect(() => {
    const root = document.documentElement
    for (const [name, on] of Object.entries(skyClasses({ theme, winter, snow, still }))) root.classList.toggle(name, on)
    setWinterShown({ winter, theme })
  }, [theme, winter, snow, still])
  // When the layer goes (the first run's page, or the core gone), so do its classes and the decorations.
  useLayoutEffect(
    () => () => {
      document.documentElement.classList.remove('winter', 'sky', 'sky-still')
      setWinterShown({ winter: false, theme: winterShown().theme })
    },
    [],
  )

  const back = useRef<HTMLCanvasElement>(null)
  const front = useRef<HTMLCanvasElement>(null)
  const particles = useRef<Particles | null>(null)
  const dark = darkTheme(theme)
  const night = theme === 'anastasya-night'
  const { backSnow, frontSnow, crystals, veil } = plan

  useEffect(() => {
    const canvases = [back.current, front.current].filter((one): one is HTMLCanvasElement => one !== null)
    if (canvases.length === 0) {
      // No canvas, no veil: when her theme is chosen again, its veil fades in again.
      if (particles.current !== null) particles.current.veilIn = 0
      return undefined
    }
    particles.current ??= makeParticles(pictures)
    const sky = particles.current
    if (!veil) sky.veilIn = 0
    if (pictures) sky.veilIn = 1
    const sheet = makeSheet(sky.crystals, {
      flake: dark ? 'rgb(255,255,255)' : 'rgb(150,170,205)',
      crystal: night ? 'rgb(205,228,250)' : 'rgb(74,98,184)',
      veil: veilColours(night),
    })
    let width = 0
    let height = 0
    const size = () => {
      width = window.innerWidth
      height = window.innerHeight
      for (const canvas of canvases) {
        canvas.width = width
        canvas.height = height
      }
    }
    // Draws the sky as it is, after moving it on by `k` frames of 25 ms (0: where it is).
    const draw = (k: number) => {
      if (k > 0) {
        stepFlakes(sky.back, height, k, sky.rand)
        if (frontSnow !== null) stepFlakes(sky.front, height, k, sky.rand)
        if (crystals) stepCrystals(sky.crystals, height, k, sky.rand)
        sky.seconds += (k * FRAME_MS) / 1000
        sky.veilIn = Math.min(1, sky.veilIn + (k * FRAME_MS) / VEIL_IN_MS)
      }
      const behind = back.current?.getContext('2d') ?? null
      if (behind !== null) {
        behind.clearRect(0, 0, width, height)
        if (veil) drawVeil(behind, sky.seconds, width, height, sheet, still ? 1 : sky.veilIn)
        if (backSnow !== null) drawFlakes(behind, sky.back, width, height, sheet, backSnow)
        if (crystals) drawCrystals(behind, sky.crystals, width, height, sheet, night)
      }
      const before = front.current?.getContext('2d') ?? null
      if (before !== null) {
        before.clearRect(0, 0, width, height)
        if (frontSnow !== null) drawFlakes(before, sky.front, width, height, sheet, frontSnow)
      }
    }
    size()
    // A canvas is drawn at once, so that a sky that may not move still shows: its last frame stays while it is still.
    draw(0)
    let frame = 0
    // The frames are kept on a grid of 25 ms, so that a 60 Hz screen draws two of every three, 40 a second, and a faster
    // one every sixth or so; the sky moves on by the time since the frame drawn last.
    let grid = -1
    let drawn = 0
    const tick = (time: number) => {
      frame = requestAnimationFrame(tick)
      if (grid < 0) {
        grid = drawn = time
        return
      }
      const passed = time - grid
      if (passed < FRAME_MS - 2) return
      grid = passed > 4 * FRAME_MS ? time : grid + FRAME_MS * Math.max(1, Math.round(passed / FRAME_MS))
      draw(Math.min(4, (time - drawn) / FRAME_MS))
      drawn = time
    }
    if (!still) frame = requestAnimationFrame(tick)
    const resized = () => {
      size()
      draw(0)
    }
    window.addEventListener('resize', resized)
    return () => {
      cancelAnimationFrame(frame)
      window.removeEventListener('resize', resized)
      sheet.close()
    }
  }, [backSnow, frontSnow, crystals, veil, dark, night, still, pictures])

  return (
    <>
      {plan.back && <canvas ref={back} className="sky-back" aria-hidden="true" data-testid="sky-back" />}
      {plan.front && <canvas ref={front} className="sky-front" aria-hidden="true" data-testid="sky-front" />}
    </>
  )
}
