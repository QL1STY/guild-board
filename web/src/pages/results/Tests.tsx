import { useState } from 'react'
import { api, messageOf } from '../../api.ts'
import { dayMonth, num } from '../../format.ts'
import type { MapResult, ResultTeam, Sharing } from '../../resultstypes.ts'
import { Sign } from '../../ui/Sign.tsx'
import { clockOf, history, isoDay, testDay } from './resultsview.ts'

/** How many tests show before "Show all". */
const SHOWN = 6

/** An eye, struck through while the result is kept to oneself. */
function Eye({ off }: { off: boolean }) {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <path d="M2 12s3.5-6 10-6 10 6 10 6-3.5 6-10 6S2 12 2 12z" />
      <circle cx="12" cy="12" r="2.6" />
      {off && <path d="M4 4l16 16" />}
    </svg>
  )
}

/** What the test was, in a few words: its window and targets, and what keeps it out of the rankings. */
function kind(test: MapResult): string {
  const window = test.window === 0 ? 'Rotation' : `${test.window} s`
  const words = [window, test.targets === 1 ? '1 target' : `${test.targets} targets`]
  if (!test.whole) words.push('stopped early')
  if (!test.own) words.push('test of another player')
  return words.join(', ')
}

/** A team's tests, the newest first, each with its eye and Remove. */
export function Tests({
  team,
  today,
  refused = [],
  shown: open,
  onShow,
  onChanged,
}: {
  team: ResultTeam
  today: string
  /** The results the server would not take, each with why (contract Q4). */
  refused?: Sharing['refused']
  /** The test the cards above show, and the press that shows another. */
  shown: string
  onShow: (test: string) => void
  onChanged: () => void
}) {
  const [all, setAll] = useState(false)
  const [asked, setAsked] = useState<string | null>(null) // the test whose Remove was pressed
  const [error, setError] = useState<string | null>(null)
  const points = history(team)
  const shown = all ? team.tests : team.tests.slice(0, SHOWN)
  const send = async (path: string, body: unknown) => {
    setError(null)
    try {
      await api.post(path, body)
    } catch (failure) {
      setError(messageOf(failure))
    }
    onChanged()
  }
  return (
    <section className="gb-panel rs-card" data-testid="results-tests">
      <h2 className="gb-section-h">Tests</h2>
      <p className="rs-sub">Press a test to see it above. The eye keeps a result to yourself.</p>
      {error !== null && (
        <p className="rs-error" role="alert">
          {error}
        </p>
      )}
      <div className="rs-log">
        {shown.map((test, index) => {
          const day = testDay(test)
          const place = points.findIndex((point) => point.result.id === test.id)
          const change = place > 0 ? test.dps - points[place - 1].result.dps : null
          const why = refused.find((one) => one.id === test.id)?.why
          const time = isoDay(test.read_at) === day ? `${clockOf(test.read_at)} · ` : ''
          return (
            <div key={index} className="rs-entry">
              {(index === 0 || testDay(shown[index - 1]) !== day) && <div className="rs-day">{day === today ? 'Today' : dayMonth(day)}</div>}
              <div className={`rs-tx${asked === test.id ? ' asked' : ''}${open === test.id ? ' on' : ''}`}>
                <span className="rs-mark">
                  <Sign name="target" />
                </span>
                <div>
                  <button type="button" className="rs-show" aria-pressed={open === test.id} onClick={() => onShow(test.id)}>
                    {num(test.dps)} DPS
                  </button>
                  {points[place]?.record && <span className="rs-tag">Record</span>}
                  {!test.counts && <span className="rs-tag plain">Not ranked</span>}
                  {points[place]?.note && <span className="rs-tag plain">{points[place].note}</span>}
                  <small>
                    {time}
                    {num(test.crits)} of {num(test.hits)} crits · {kind(test)}
                    {test.hidden ? ' · only you see this' : ''}
                  </small>
                  {why !== undefined && <small className="rs-refused">Not shared: {why}</small>}
                </div>
                <div className={change === null ? 'rs-diff' : change >= 0 ? 'rs-diff up' : 'rs-diff dn'}>
                  {change !== null ? `${change >= 0 ? '+' : '−'}${num(Math.abs(change))}` : place === 0 ? 'First test' : ''}
                </div>
                <button
                  type="button"
                  className="rs-eye"
                  aria-label={test.hidden ? 'Share this result' : 'Keep this result to yourself'}
                  title={test.hidden ? 'Share this result' : 'Keep this result to yourself'}
                  onClick={() => void send('/api/results/hide', { id: test.id, hidden: !test.hidden })}
                >
                  <Eye off={test.hidden} />
                </button>
                <button type="button" className="rs-remove" aria-label="Remove this result" title="Remove this result" onClick={() => setAsked(test.id)}>
                  <Sign name="cross" />
                </button>
                {asked === test.id && (
                  <span className="rs-ask" role="group" aria-label="Remove this result?">
                    <button
                      type="button"
                      className="gb-btn"
                      onClick={() => {
                        setAsked(null)
                        void send('/api/results/remove', { id: test.id })
                      }}
                    >
                      Remove
                    </button>
                    <button type="button" className="gb-btn quiet" onClick={() => setAsked(null)}>
                      Keep
                    </button>
                  </span>
                )}
              </div>
            </div>
          )
        })}
      </div>
      {team.tests.length > SHOWN && (
        <button type="button" className="gb-btn quiet rs-more" onClick={() => setAll(!all)}>
          {all ? 'Show fewer' : `Show all ${team.tests.length}`}
        </button>
      )}
    </section>
  )
}
