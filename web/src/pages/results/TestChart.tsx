import { type PointerEvent, useState } from 'react'
import { dayMonth } from '../../format.ts'
import type { MapResult } from '../../resultstypes.ts'
import { useBox } from '../../ui/useBox.ts'
import { nearest } from './compareview.ts'
import { type Point, testDay } from './resultsview.ts'

const HEIGHT = 250
const DAY_MS = 86_400_000

/** Where each test stands across the chart: by its day, the tests of one day spread over that day. */
function places(points: readonly Point[]): number[] {
  const days = points.map((point) => Date.parse(testDay(point.result)) / DAY_MS)
  return days.map((day, index) => {
    const same = days.filter((other) => other === day).length
    const before = days.slice(0, index).filter((other) => other === day).length
    return day - days[0] + before / same
  })
}

/**
 * Every test of a team that counts, by day, as a line with a mark for the record and the change that came with a test.
 * Wherever the pointer is on the chart, the nearest test is marked with a line and a dot, as the Ledger marks a day, and
 * said (`onPoint`), for the number above the chart; a press chooses it. The chosen test has a ring, and the one it is
 * compared with a dashed one. The marks are keyed by their place, so another team moves them and makes none again.
 */
export function TestChart({
  points,
  chosen,
  other,
  onPoint,
  onChoose,
}: {
  points: readonly Point[]
  chosen: MapResult
  other: MapResult | null
  onPoint: (point: Point | null) => void
  onChoose: (point: Point) => void
}) {
  const [at, setAt] = useState<number | null>(null)
  const { ref, width } = useBox<HTMLDivElement>()
  const across = places(points)
  const span = across[across.length - 1]
  const values = points.map((point) => point.result.dps)
  const low = Math.min(...values) * 0.965
  const high = Math.max(...values) * 1.03
  const x = (index: number) => (span > 0 ? 10 + ((width - 30) * across[index]) / span : width / 2)
  const y = (value: number) => HEIGHT - 40 - ((HEIGHT - 64) * (value - low)) / (high - low)
  const xy = points.map((point, index) => [x(index), y(point.result.dps)] as const)
  const line = xy
    .map(([a, b], index) => {
      if (index === 0) return `M${a} ${b}`
      const [c, d] = xy[index - 1]
      const bend = (a - c) * 0.42
      return `C${c + bend} ${d} ${a - bend} ${b} ${a} ${b}`
    })
    .join('')
  // A day is written under its first test, at most six of them and the last.
  const days = points.map((_, index) => index).filter((index) => index === 0 || testDay(points[index].result) !== testDay(points[index - 1].result))
  const every = Math.ceil(days.length / 6)
  const shown = days.filter((_, place) => (place % every === 0 && days.length - 1 - place >= every / 2) || place === days.length - 1)
  const under = (event: PointerEvent<SVGSVGElement>) => nearest(xy.map(([a]) => a), event.clientX - event.currentTarget.getBoundingClientRect().left)
  const over = (event: PointerEvent<SVGSVGElement>) => {
    const index = under(event)
    setAt(index)
    onPoint(points[index])
  }
  const held = at === null ? undefined : xy[at]
  const ringed = (test: MapResult | null) => xy[points.findIndex((point) => point.result.id === test?.id)]
  const rings = [{ at: ringed(other), className: 'rs-ring other' }, { at: ringed(chosen), className: 'rs-ring' }]
  return (
    <div ref={ref} className="rs-chart">
      {width > 0 && (
        <svg
          role="img"
          aria-label="Every test of this team by day"
          width={width}
          height={HEIGHT}
          onPointerMove={over}
          onPointerLeave={() => {
            setAt(null)
            onPoint(null)
          }}
          onClick={() => at !== null && points[at] !== undefined && onChoose(points[at])}
        >
          <rect width={width} height={HEIGHT} fill="transparent" />
          <defs>
            <linearGradient id="rs-fill" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0" className="rs-stop-top" />
              <stop offset="1" className="rs-stop-foot" />
            </linearGradient>
          </defs>
          <path className="rs-area" d={`${line}L${xy[xy.length - 1][0]} ${HEIGHT - 30}L${xy[0][0]} ${HEIGHT - 30}Z`} fill="url(#rs-fill)" />
          <path className="rs-line" d={line} />
          <line className="rs-xline" x1={held?.[0] ?? 0} x2={held?.[0] ?? 0} y1="8" y2={HEIGHT - 30} style={{ opacity: held === undefined ? 0 : 0.25 }} />
          {points.map((point, index) => (
            <g key={index}>
              <circle data-testid="results-point" className={point.record ? 'rs-dot record' : 'rs-dot'} cx={xy[index][0]} cy={xy[index][1]} r={point.record ? 6 : 4.5} />
              {point.note !== null && (
                <text x={xy[index][0] < 130 ? xy[index][0] : xy[index][0] - 4} y={xy[index][1] - 14} textAnchor={xy[index][0] < 130 ? 'start' : 'end'}>
                  {point.note}
                </text>
              )}
            </g>
          ))}
          {rings.map((ring, place) => (
            <circle key={place} className={ring.className} cx={ring.at?.[0] ?? 0} cy={ring.at?.[1] ?? 0} r="11" style={{ opacity: ring.at === undefined ? 0 : 1 }} />
          ))}
          <circle className="rs-held" cx={held?.[0] ?? 0} cy={held?.[1] ?? 0} r="7" style={{ opacity: held === undefined ? 0 : 1 }} />
          {shown.map((index, place) => (
            <text key={place} x={xy[index][0]} y={HEIGHT - 6} textAnchor={place === 0 ? 'start' : place === shown.length - 1 ? 'end' : 'middle'}>
              {dayMonth(testDay(points[index].result))}
            </text>
          ))}
        </svg>
      )}
    </div>
  )
}
