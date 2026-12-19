import { useLayoutEffect, useMemo, useRef, useState } from 'react'
import { CAP_HEIGHT, capBox, capPath } from './sky.ts'
import { useWinter } from './useWinter.ts'
import '../styles/sky.css'

/**
 * A snow cap on the card it is drawn in (the winter design, section 9): soft lumps above its top edge, wrapping a little over
 * each corner, a few drips below, a shaded underside and a shadow, drawn at the card's own width and seeded so that no two
 * are alike; `icicles` icicles under it (the plate 4, the profile card 2). Put it last in a positioned card. Shown only while
 * the decorations are, and never on the overlay.
 */
export function SnowCap({ seed, icicles = 0 }: { seed: number; icicles?: number }) {
  const { winter } = useWinter()
  if (!winter) return null
  return <Cap seed={seed} icicles={icicles} />
}

function Cap({ seed, icicles }: { seed: number; icicles: number }) {
  const picture = useRef<SVGSVGElement>(null)
  const [width, setWidth] = useState(0)
  useLayoutEffect(() => {
    const card = picture.current?.parentElement
    if (card === null || card === undefined) return undefined
    // The card's own width, which a transform (a card that settles) does not change.
    const measure = () => setWidth(card.offsetWidth)
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(card, { box: 'border-box' })
    return () => observer.disconnect()
  }, [])
  const paths = useMemo(() => (width > 0 ? capPath(width, seed, icicles) : null), [width, seed, icicles])
  const box = capBox(width)
  return (
    <svg
      ref={picture}
      className="gb-cap"
      aria-hidden="true"
      data-testid="snow-cap"
      viewBox={`0 0 ${box} ${CAP_HEIGHT}`}
      width={box}
      height={CAP_HEIGHT}
    >
      {paths !== null && (
        <>
          <path className="under" d={paths.under} />
          {paths.ice.map((d) => (
            <path key={d} className="ice" d={d} />
          ))}
          <path className="snow" d={paths.snow} />
        </>
      )}
    </svg>
  )
}
