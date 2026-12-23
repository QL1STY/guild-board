/* Anastasya's crystals behind the page, drawn by the PC's sky.ts: 30 frames a second at most, none while hidden or under reduced motion. */
import { useEffect, useRef } from 'react'
import { drawCrystals, makeCrystals, makeSheet, seeded, stepCrystals, veilColours } from '../sky/sky.ts'
import { reduced } from './motion.ts'

const COUNT = 11
/** The sky's own step is 25 ms; a frame is drawn every 34 ms at the soonest. */
const STEP_MS = 25
const FRAME_MS = 34

export default function Crystals({ theme }: { theme: 'anastasya' | 'anastasya-night' }) {
  const ref = useRef<HTMLCanvasElement>(null)
  useEffect(() => {
    const canvas = ref.current
    const ctx = canvas?.getContext('2d')
    if (!canvas || !ctx) return
    const rand = seeded(7)
    const list = makeCrystals(COUNT, rand)
    const colour = getComputedStyle(canvas).color
    const night = theme === 'anastasya-night'
    const sheet = makeSheet(list, { flake: colour, crystal: colour, veil: veilColours(night) })
    let frame = 0
    let drawn = 0
    const draw = () => {
      ctx.clearRect(0, 0, canvas.width, canvas.height)
      drawCrystals(ctx, list, canvas.width, canvas.height, sheet, night)
    }
    const size = () => {
      canvas.width = canvas.clientWidth
      canvas.height = canvas.clientHeight
      draw()
    }
    const tick = (time: number) => {
      frame = requestAnimationFrame(tick)
      if (time - drawn < FRAME_MS) return
      stepCrystals(list, canvas.height, Math.min(4, (time - drawn) / STEP_MS), rand)
      drawn = time
      draw()
    }
    const run = () => {
      cancelAnimationFrame(frame)
      if (!document.hidden && !reduced()) {
        drawn = performance.now()
        frame = requestAnimationFrame(tick)
      }
    }
    size()
    run()
    window.addEventListener('resize', size)
    document.addEventListener('visibilitychange', run)
    return () => {
      cancelAnimationFrame(frame)
      window.removeEventListener('resize', size)
      document.removeEventListener('visibilitychange', run)
      sheet.close()
    }
  }, [theme])
  return <canvas ref={ref} className="crystals" aria-hidden="true" />
}
