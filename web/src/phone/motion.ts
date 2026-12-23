/*
 * The phone's motion, as the accepted mockup has it: springs sampled into linear() easings, one entrance the first time a
 * page is seen, and a short vibration. Under reduced motion nothing here moves.
 */
export type Spring = { easing: string; duration: number }

export function spring(k: number, c: number): Spring {
  const dt = 1 / 120
  const points: number[] = []
  let x = 0
  let v = 0
  let t = 0
  while (t < 2.5) {
    v += (-k * (x - 1) - c * v) * dt
    x += v * dt
    t += dt
    points.push(x)
    if (t > 0.15 && Math.abs(x - 1) < 0.001 && Math.abs(v) < 0.01) break
  }
  const n = 40
  const out: string[] = []
  for (let i = 0; i <= n; i++) {
    out.push(i === 0 ? '0' : i === n ? '1' : points[Math.round((i / n) * (points.length - 1))].toFixed(3))
  }
  return { easing: `linear(${out.join(', ')})`, duration: Math.round(t * 1000) }
}

/** Overshoots a little, for things that move; slower, for a figure that pops in; never overshoots, for progress. */
export const SP = spring(240, 20)
export const SP2 = spring(150, 17)
export const SOFT = spring(170, 26)

/** Hands the springs to the stylesheet. */
export function wearSprings(root: HTMLElement): void {
  for (const [name, one] of [['sp', SP], ['sp2', SP2], ['soft', SOFT]] as const) {
    root.style.setProperty(`--${name}`, one.easing)
    root.style.setProperty(`--${name}-ms`, `${one.duration}ms`)
  }
}

export function reduced(): boolean {
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches
}

export function anim(el: Element | null | undefined, frames: Keyframe[], options: KeyframeAnimationOptions): Animation | null {
  if (!el || reduced()) return null
  return el.animate(frames, options)
}

export function buzz(ms: number): void {
  navigator.vibrate?.(ms)
}

const risen: Keyframe[] = [{ opacity: 0, transform: 'translateY(18px)' }, { opacity: 1, transform: 'none' }]

/** A page's parts rise in turn, rings sweep to their value, figures roll in and bars grow. */
export function enter(page: HTMLElement, delay = 0): void {
  const each = (selector: string, run: (el: HTMLElement, index: number) => void) =>
    page.querySelectorAll<HTMLElement>(selector).forEach(run)
  each('[data-in]', (el, i) => anim(el, risen, { duration: 520, delay: delay + i * 55, easing: SOFT.easing, fill: 'backwards' }))
  each('.rg-v', (el, i) =>
    anim(el, [{ strokeDashoffset: el.getAttribute('stroke-dasharray') }, { strokeDashoffset: el.getAttribute('stroke-dashoffset') }],
      { duration: 1250, delay: delay + 160 + i * 45, easing: SOFT.easing, fill: 'backwards' }))
  each('[data-pop]', (el) => anim(el, [{ transform: 'scale(.86)' }, { transform: 'none' }], { duration: SP2.duration, delay: delay + 80, easing: SP2.easing, fill: 'backwards' }))
  each('[data-gem]', (el) => anim(el, [{ transform: 'scale(0) rotate(-140deg)' }, { transform: 'none' }], { duration: SP2.duration, delay: delay + 240, easing: SP2.easing, fill: 'backwards' }))
  each('.od-c', (el, i) => anim(el, [{ transform: 'translateY(0)' }, { transform: `translateY(${-10 * Number(el.style.getPropertyValue('--d'))}%)` }],
    { duration: 950 + i * 140, easing: SOFT.easing, fill: 'backwards' }))
  each('[data-bar]', (el, i) => anim(el, [{ transform: 'scaleX(0)' }, { transform: el.style.transform }], { duration: 900, delay: delay + 240 + i * 60, easing: SOFT.easing, fill: 'backwards' }))
}
