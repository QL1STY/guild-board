import { memo, useState, type KeyboardEvent, type SyntheticEvent } from 'react'
import { num } from '../../format.ts'
import { nextIndex } from '../../ui/roving.ts'
import { useBox } from '../../ui/useBox.ts'
import { type Dot, dotWords, swarm, tone } from './rankview.ts'

const HEIGHT = 190

/** The dots themselves, drawn again only when they change: the pointer over one does not draw a thousand again. */
const Marks = memo(function Marks({ dots, radius, active }: { dots: readonly Dot[]; radius: number; active: number }) {
  return dots.map((dot, index) => (
    <circle
      key={index}
      className={`rs-t${tone(dot.extra)}`}
      cx={dot.cx}
      cy={dot.cy}
      r={radius}
      role="img"
      aria-label={dotWords(dot.place, dot.dps, dot.extra)}
      data-place={dot.place}
      tabIndex={dot.place === active ? 0 : -1}
    />
  ))
})

const KEY = [
  [0, 'no extra copies'],
  [2, '1 to 3'],
  [6, '4 to 8'],
  [12, '9 and more'],
] as const

/**
 * Every player's best with the team, a dot each, across by DPS and coloured by extra copies, the player's own marked. One
 * tab stop; the arrow keys, Home and End walk the dots from the lowest to the highest, and each says what it is, to the
 * pointer and to the keyboard alike.
 */
export function Swarm({ dots, mine }: { dots: readonly [number, number][]; mine: { place: number; dps: number } | null }) {
  const { ref, width } = useBox<HTMLDivElement>()
  const [held, setHeld] = useState<number | null>(null)
  const [focus, setFocus] = useState<number | null>(null)
  const drawn = width > 0 ? swarm(dots, width, HEIGHT, mine) : null
  // All of them by their place, the player's own among them.
  const all = drawn === null ? [] : [...drawn.dots, ...(drawn.mine === null ? [] : [{ ...drawn.mine, extra: mine === null ? 0 : (dots[mine.place - 1]?.[1] ?? 0) }])]
  const places = all.map((dot) => dot.place).sort((a, b) => b - a)
  const active = focus !== null && places.includes(focus) ? focus : (mine?.place ?? places[places.length - 1] ?? 0)
  const said = all.find((dot) => dot.place === held)
  const placeOf = (event: SyntheticEvent) => {
    const place = (event.target as SVGElement).dataset.place
    return place === undefined ? null : Number(place)
  }
  const walk = (event: KeyboardEvent<SVGSVGElement>) => {
    if (event.key === 'Escape') return setHeld(null)
    const at = places.indexOf(placeOf(event) ?? active)
    const next = nextIndex(event.key, at, places.length)
    if (next === null) return
    event.preventDefault()
    event.currentTarget.querySelector<SVGElement>(`[data-place="${places[next]}"]`)?.focus()
  }
  return (
    <>
      <div ref={ref} className="rs-swarm">
        {drawn !== null && (
          <svg
            role="group"
            aria-label="Every player’s best with this team, by DPS"
            width={width}
            height={HEIGHT}
            onPointerOver={(event) => setHeld(placeOf(event))}
            onPointerLeave={() => setHeld(null)}
            onFocus={(event) => {
              setHeld(placeOf(event))
              setFocus(placeOf(event))
            }}
            onBlur={() => setHeld(null)}
            onKeyDown={walk}
          >
            <line className="rs-axis" x1="0" x2={width} y1={HEIGHT - 26} y2={HEIGHT - 26} />
            {drawn.ticks.map((tick, index) => (
              <text key={index} x={tick.x} y={HEIGHT - 6} textAnchor="middle">
                {tick.label}
              </text>
            ))}
            <Marks dots={drawn.dots} radius={drawn.radius} active={active} />
            {drawn.mine !== null && (
              <g>
                <line className="rs-mine-line" x1={drawn.mine.cx} x2={drawn.mine.cx} y1={24} y2={drawn.mine.cy - 8} />
                <circle
                  className="rs-mine"
                  cx={drawn.mine.cx}
                  cy={drawn.mine.cy}
                  r={Math.max(5, drawn.radius * 1.45)}
                  role="img"
                  aria-label={`You, ${dotWords(drawn.mine.place, drawn.mine.dps, dots[drawn.mine.place - 1]?.[1] ?? 0)}`}
                  data-place={drawn.mine.place}
                  tabIndex={drawn.mine.place === active ? 0 : -1}
                />
                <text className="rs-you" x={drawn.mine.cx} y="16" textAnchor={drawn.mine.cx > width - 90 ? 'end' : drawn.mine.cx < 90 ? 'start' : 'middle'}>
                  You, #{num(drawn.mine.place)}
                </text>
              </g>
            )}
          </svg>
        )}
        {said !== undefined && (
          <div className="rs-tip" role="tooltip" style={{ left: Math.max(70, Math.min(width - 70, said.cx)), top: said.cy }}>
            <b>{num(said.dps)} DPS</b>
            <small>
              #{num(said.place)}, {said.extra} extra {said.extra === 1 ? 'copy' : 'copies'}
            </small>
          </div>
        )}
      </div>
      <div className="rs-key">
        <span>Each dot is a player.</span>
        {KEY.map(([extra, words]) => (
          <span key={words}>
            <i className={`rs-t${tone(extra)}`} />
            {words}
          </span>
        ))}
      </div>
    </>
  )
}
