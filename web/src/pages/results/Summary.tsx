import { dayMonth, num } from '../../format.ts'
import type { ResultTeam } from '../../resultstypes.ts'
import { Segmented } from '../../ui/Segmented.tsx'
import { elementClass } from '../characters/elements.ts'
import { Face } from './Faces.tsx'
import { builtIn, clockOf, isoDay, monthLabel, monthsOf, summaryOf, testDay } from './resultsview.ts'
import { Who } from './Who.tsx'

/** A month of one's own tests. Another month changes the numbers in the same four cards. */
export function Summary({
  teams,
  month,
  today,
  onMonth,
}: {
  teams: readonly ResultTeam[]
  month: string | null
  today: string
  onMonth: (month: string) => void
}) {
  const months = monthsOf(teams)
  const shown = month !== null && months.includes(month) ? month : months[months.length - 1]
  if (shown === undefined) {
    return (
      <section className="gb-panel rs-card">
        <p className="rs-sub">No test counts yet: a whole test of your own, 60 s on one target.</p>
      </section>
    )
  }
  const sum = summaryOf(teams, shown, today)
  const { best, first, luck } = sum
  const top = Math.max(...sum.weeks.map((week) => week.dps ?? 0))
  const most = sum.characters[0]?.damage ?? 0
  const millions = (damage: number) => `${(damage / 1e6).toFixed(1)} M`
  const day = best === null ? '' : testDay(best.result)
  const gain = best === null || first === null ? 0 : Math.round((100 * (best.result.dps - first.dps)) / first.dps)
  return (
    <>
      <div className="rs-top">
        <Segmented label="Month" options={months.map((value) => ({ value, label: monthLabel(value, months) }))} value={shown} onChange={onMonth} />
        <span className="rs-sub">Your own tests. Nobody else sees this page.</span>
      </div>
      <div className="rs-sum">
        <section className="gb-panel rs-card" data-testid="results-month">
          {best !== null && first !== null && (
            <>
              <div className="rs-hero">
                <div>
                  <span className="rs-lbl">Your best test of {monthLabel(shown)}</span>
                  <div className="rs-big">
                    {num(best.result.dps)}
                    <small>DPS</small>
                  </div>
                  <p>
                    {day === today ? 'Today' : dayMonth(day)}
                    {isoDay(best.result.read_at) === day ? ` at ${clockOf(best.result.read_at)}` : ''}
                    {first.id === best.result.id ? (
                      ', the first test of this team this month.'
                    ) : (
                      <>
                        , <span className={gain >= 0 ? 'up' : 'dn'}>{`${gain >= 0 ? '+' : '−'}${Math.abs(gain)}%`}</span> on the first test of this team on{' '}
                        {dayMonth(first.day)}.
                      </>
                    )}
                  </p>
                </div>
                <Who team={best.team.characters} built={builtIn(best.result)} />
              </div>
              <div className="rs-tiles">
                <div>
                  <b>{num(sum.count)}</b>
                  <span>{sum.count === 1 ? 'test that counts' : 'tests that count'}</span>
                </div>
                <div>
                  <b>{num(sum.teamsTried)}</b>
                  <span>{sum.teamsTried === 1 ? 'team tried' : 'teams tried'}</span>
                </div>
                <div>
                  <b>{num(sum.records)}</b>
                  <span>{sum.records === 1 ? 'record broken' : 'records broken'}</span>
                </div>
                <div>
                  <b>{num(sum.biggest?.hit ?? 0)}</b>
                  <span>biggest hit, by {sum.biggest?.name}</span>
                </div>
              </div>
            </>
          )}
        </section>
        <section className="gb-panel rs-card" data-testid="results-weeks">
          <h2 className="gb-section-h">Best of each week</h2>
          <div className="rs-wk">
            {sum.weeks.map((week, index) => (
              <div key={index}>
                <span>{week.label}</span>
                <div className="rs-bar">
                  <i className={week.dps === top ? 'top' : 'rest'} style={{ width: `${(100 * (week.dps ?? 0)) / Math.max(1, top)}%` }} />
                </div>
                <b>{week.dps === null ? '–' : num(week.dps)}</b>
              </div>
            ))}
          </div>
          <p className="rs-note">{sum.weeksLine}</p>
        </section>
        <section className="gb-panel rs-card" data-testid="results-characters">
          <h2 className="gb-section-h">Your characters</h2>
          <p className="rs-sub">All the damage of the month's tests, in millions</p>
          <div className="rs-sh">
            {sum.characters.map((who, index) => (
              <div key={index} className={elementClass(who.element)}>
                <Face who={who} size="34px" />
                <b>{who.name}</b>
                <span>{millions(who.damage)}</span>
                <div className="rs-bar">
                  <i style={{ width: `${(100 * who.damage) / Math.max(1, most)}%` }} />
                </div>
              </div>
            ))}
          </div>
        </section>
        <div className="rs-stack">
          <section className="gb-panel rs-card" data-testid="results-elements">
            <h2 className="gb-section-h">Elements</h2>
            <p className="rs-sub">By each character's element</p>
            <div className="rs-split" aria-hidden="true">
              {sum.elements.map((each, index) => (
                <i key={index} className={elementClass(each.element)} style={{ flex: each.damage }} />
              ))}
            </div>
            <div className="rs-ls">
              {sum.elements.map((each, index) => (
                <div key={index} className={elementClass(each.element)}>
                  <i />
                  <span>{each.element}</span>
                  <b>{millions(each.damage)}</b>
                  <span>{Math.round(each.share)}%</span>
                </div>
              ))}
            </div>
          </section>
          <section className="gb-panel rs-card" data-testid="results-luck">
            <h2 className="gb-section-h">Crit luck</h2>
            {luck === null ? (
              <p className="rs-note">No hit to count yet.</p>
            ) : (
              <>
                <p className="rs-verdict">{luck.words}</p>
                <div className="rs-wk">
                  <div>
                    <span>Your hits</span>
                    <div className="rs-bar">
                      <i className="top" style={{ width: `${luck.hits}%` }} />
                    </div>
                    <b>{luck.hits.toFixed(1)}%</b>
                  </div>
                  <div>
                    <span>CRIT Rate says</span>
                    <div className="rs-bar">
                      <i className="rest" style={{ width: `${luck.expected}%` }} />
                    </div>
                    <b>{luck.expected.toFixed(1)}%</b>
                  </div>
                </div>
                <p className="rs-note">Buffs in the fight raise CRIT Rate too, so a few points more are not all luck.</p>
              </>
            )}
          </section>
        </div>
      </div>
    </>
  )
}
