import { type CSSProperties, type ReactNode, useId, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { type Bulb, CABLE_TOP, LIGHT_RHYTHMS, lightsLayout, winterPalette } from './sky.ts'
import { useWinter } from './useWinter.ts'
import '../styles/sky.css'

/** A colour made lighter (k > 0, towards white) or darker (k < 0), as the mockup shades the glass. */
function shade(hex: string, k: number): string {
  const n = Number.parseInt(hex.slice(1), 16)
  const parts = [n >> 16, (n >> 8) & 255, n & 255].map((v) => Math.round(k > 0 ? v + (255 - v) * k : v * (1 + k)))
  return `rgb(${parts.join(',')})`
}

/**
 * The lights across the top of the page (the winter design, section 9): a cable draped from hook to hook, a glass bulb in a
 * socket hanging under it every few centimetres, each with its highlight and its own glow, breathing slowly and never off.
 * The colours follow the theme (sky.ts, winterPalette). The plate and the Edit button hang in front of the cable. Shown only
 * while the decorations are.
 *
 * The breathing is opacity alone, never a filter: the glows of the bulbs of one rhythm (sky.ts, LIGHT_RHYTHMS) are one layer
 * under the glass, and their gleams one layer over it, and each layer's opacity breathes (sky.css), so that the compositor
 * fades them and nothing is painted again while they breathe.
 */
export function WinterLights() {
  const { winter, theme } = useWinter()
  if (!winter) return null
  return <Lights colours={winterPalette(theme)} />
}

/** The lights in `colours`, whatever the store says: what WinterLights draws, and what the design system's bundle draws. */
export function Lights({ colours }: { colours: string[] }) {
  const box = useRef<HTMLDivElement>(null)
  const [width, setWidth] = useState(0)
  // The ids of the gradients, unique in the page.
  const id = `gbl${useId().replace(/[^\w-]/g, '')}`
  useLayoutEffect(() => {
    const element = box.current
    if (element === null) return undefined
    const measure = () => setWidth(element.offsetWidth)
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(element)
    return () => observer.disconnect()
  }, [])
  const layout = useMemo(() => (width > 0 ? lightsLayout(width, colours.length) : null), [width, colours.length])
  // One picture of the page's width and the lights' height; the layers lie one over another.
  const picture = (className: string, children: ReactNode, style?: CSSProperties, key?: string) => (
    <svg key={key} className={className} viewBox={`0 0 ${width} 48`} width={width} height={48} style={style}>
      {children}
    </svg>
  )
  const hung = (bulb: Bulb, index: number, children: ReactNode) => (
    <g key={index} transform={`translate(${bulb.x} ${bulb.y}) rotate(${bulb.tilt})`}>
      {children}
    </g>
  )
  const rhythms = LIGHT_RHYTHMS.map((rhythm, index) => ({
    index,
    style: { '--ld': `${rhythm.duration}s`, '--lo': `${rhythm.delay}s` } as CSSProperties,
    bulbs: layout?.bulbs.flatMap((bulb, at) => (bulb.rhythm === index ? [{ bulb, at }] : [])) ?? [],
  }))
  return (
    <div ref={box} className="gb-lights" aria-hidden="true" data-testid="lights">
      {layout !== null && (
        <>
          {picture(
            'lights-cable',
            <>
              <defs>
                {colours.map((colour, index) => (
                  <radialGradient key={`g${index}`} id={`${id}-g${index}`} cx=".38" cy=".3" r=".85">
                    <stop offset="0" stopColor={shade(colour, 0.75)} />
                    <stop offset=".5" stopColor={colour} />
                    <stop offset="1" stopColor={shade(colour, -0.35)} />
                  </radialGradient>
                ))}
                {colours.map((colour, index) => (
                  <radialGradient key={`h${index}`} id={`${id}-h${index}`}>
                    <stop offset="0" stopColor={colour} stopOpacity=".85" />
                    <stop offset="1" stopColor={colour} stopOpacity="0" />
                  </radialGradient>
                ))}
              </defs>
              <path className="cable" d={layout.cable} />
              <path className="cable-hi" d={layout.cable} />
              {layout.hooks.map((x) => (
                <circle key={x} className="hook" cx={x} cy={CABLE_TOP} r={2.4} />
              ))}
            </>,
          )}
          {rhythms.map(({ index, style, bulbs }) =>
            picture(
              'lights-glow',
              bulbs.map(({ bulb, at }) =>
                hung(bulb, at, <circle className="halo" cx="0" cy="13" r="13" fill={`url(#${id}-h${bulb.colour})`} />),
              ),
              style,
              `glow${index}`,
            ),
          )}
          {picture(
            'lights-bulbs',
            layout.bulbs.map((bulb, at) =>
              hung(
                bulb,
                at,
                <>
                  <rect className="socket" x="-2.7" y="-.5" width="5.4" height="5.6" rx="1.2" />
                  <rect className="socket-hi" x="-2.7" y="-.5" width="5.4" height="1.1" rx=".5" />
                  <path className="glass" d={GLASS} fill={`url(#${id}-g${bulb.colour})`} />
                  <ellipse className="shine" cx="-1.6" cy="9" rx=".9" ry="2.6" transform="rotate(12 -1.6 9)" />
                </>,
              ),
            ),
          )}
          {rhythms.map(({ index, style, bulbs }) =>
            picture('lights-gleam', bulbs.map(({ bulb, at }) => hung(bulb, at, <path className="gleam" d={GLASS} />)), style, `gleam${index}`),
          )}
        </>
      )}
    </div>
  )
}

/** A bulb's glass, hanging from its socket. */
const GLASS = 'M-3.3 4.6C-5.7 7.6-5.2 13.6 0 18.4 5.2 13.6 5.7 7.6 3.3 4.6Z'
