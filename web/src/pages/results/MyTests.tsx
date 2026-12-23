import { useRef, useState } from 'react'
import { dayMonth, num, plural } from '../../format.ts'
import type { MapResult, ResultTeam, Sharing } from '../../resultstypes.ts'
import type { Element } from '../../types.ts'
import { elementClass } from '../characters/elements.ts'
import { buildBefore, type Change, differenceOf, otherOf, type Stat, statsOf, testName, totalsOf } from './compareview.ts'
import { Face, Faces } from './Faces.tsx'
import { builtIn, history, type Point, testDay, weaponLine } from './resultsview.ts'
import { TestChart } from './TestChart.tsx'
import { Tests } from './Tests.tsx'
import { Who } from './Who.tsx'

const one = (value: number) => `${value.toFixed(1)}%`

/** The highest DPS of a team's tests that count, or null. */
const record = (team: ResultTeam) => history(team).find((point) => point.record)?.result.dps ?? null

/** What a number is above or below the same one of the other test. */
function Difference({ change }: { change: Change }) {
  return (
    <i className={`rs-by ${change.way}`} aria-label={change.way === 'same' ? 'the same' : undefined}>
      {change.text}
    </i>
  )
}

/**
 * The record and every test by day. The pointer on the chart puts the nearest test's day and number in the record's place, and a test
 * that was chosen stays there.
 */
function Record({
  team,
  points,
  test,
  other,
  chosen,
  onChoose,
}: {
  team: ResultTeam
  points: readonly Point[]
  test: MapResult
  other: MapResult | null
  /** Whether the player chose the test, which is the last one until then. */
  chosen: boolean
  onChoose: (test: string) => void
}) {
  const [held, setHeld] = useState<Point | null>(null)
  const top = points.find((each) => each.record)?.result
  const under = held !== null && points.some((each) => each.result.id === held.result.id) ? held.result : null
  const shown = under ?? (chosen ? test : null)
  const last = points[points.length - 1]
  const before = points[points.length - 2]
  const change = before === undefined ? null : last.result.dps - before.result.dps
  const number = shown ?? top
  return (
    <section className="gb-panel rs-card" data-testid="results-record">
      <div className="rs-head">
        <div>
          <span className="rs-lbl">{shown === null || shown === top ? `Record${shown === null ? '' : `, ${testName(shown)}`}` : testName(shown)}</span>
          <div className="rs-amt">
            {number === undefined ? 'None yet' : num(number.dps)}
            {number !== undefined && <small>DPS</small>}
          </div>
          <p>
            {last === undefined ? (
              'No test of this team counts yet: a whole test of your own, 60 s on one target.'
            ) : (
              <>
                Last test <b>{num(last.result.dps)}</b>
                {change !== null && (
                  <>
                    , <span className={change >= 0 ? 'up' : 'dn'}>{`${change >= 0 ? '+' : '−'}${num(Math.abs(change))}`}</span> on the one before
                  </>
                )}
              </>
            )}
          </p>
        </div>
        <Who team={team.characters} built={builtIn(test)} names={false} size="60px" className="small" />
      </div>
      {points.length > 0 && <TestChart points={points} chosen={test} other={other} onPoint={setHeld} onChoose={(point) => onChoose(point.result.id)} />}
    </section>
  )
}

/** Who did the damage in a test, each with what their share is above or below the other test's, and by which elements. */
function Damage({ team, test, other }: { team: ResultTeam; test: MapResult; other: MapResult | null }) {
  const rows = test.characters
    .map((numbers) => ({ numbers, who: team.characters.find((each) => each.id === numbers.id) }))
    .flatMap(({ numbers, who }) => (who === undefined ? [] : [{ numbers, who }]))
    .sort((a, b) => b.numbers.damage - a.numbers.damage)
  const shareIn = (of: MapResult, damage: number) => (100 * damage) / Math.max(1, of.damage)
  const share = (damage: number) => shareIn(test, damage)
  const elements = new Map<Element, number>()
  for (const { numbers, who } of rows) elements.set(who.element, (elements.get(who.element) ?? 0) + numbers.damage)
  const sorted = [...elements].sort((a, b) => b[1] - a[1])
  const hit = rows.reduce<(typeof rows)[number] | null>((found, row) => (found === null || row.numbers.biggest_hit > found.numbers.biggest_hit ? row : found), null)
  return (
    <section className="gb-panel rs-card" data-testid="results-damage">
      <h2 className="gb-section-h">Who did the damage</h2>
      <p className="rs-sub">Test of {testName(test)}</p>
      <div className="rs-sh">
        {rows.map(({ numbers, who }, index) => {
          const then = other?.characters.find((each) => each.id === who.id)
          return (
            <div key={index} className={elementClass(who.element)}>
              <Face who={who} size="34px" />
              <b>{who.name}</b>
              <span>
                {other !== null && then !== undefined && <Difference change={differenceOf(share(numbers.damage), shareIn(other, then.damage), true)} />}
                {one(share(numbers.damage))}
              </span>
              <div className="rs-bar">
                <i style={{ width: `${share(numbers.damage)}%` }} />
              </div>
            </div>
          )
        })}
      </div>
      <p className="rs-note">
        {num(test.damage)} damage in {test.seconds.toFixed(1)} s.{hit !== null && ` Biggest hit ${num(hit.numbers.biggest_hit)}, by ${hit.who.name}.`}
      </p>
      <div className="rs-split" aria-hidden="true">
        {sorted.map(([element, damage], index) => (
          <i key={index} className={elementClass(element)} style={{ flex: damage }} />
        ))}
      </div>
      <div className="rs-key">
        {sorted.map(([element, damage], index) => (
          <span key={index} className={elementClass(element)}>
            <i />
            {element} {one(share(damage))}
          </span>
        ))}
      </div>
      <p className="rs-note">By each character's element.</p>
    </section>
  )
}

/** The rows of a test's numbers, each with what it is above or below the other test's. */
function Numbers({ stats }: { stats: readonly Stat[] }) {
  return (
    <dl>
      {stats.map((stat) => (
        <div key={stat.label}>
          <dt>{stat.label}</dt>
          <dd>{stat.value}</dd>
          {stat.change !== null && (
            <dd>
              <Difference change={stat.change} />
            </dd>
          )}
        </div>
      ))}
    </dl>
  )
}

/** A test of the team, chosen from a list of them all, with the ring it has on the chart. */
function Choice({
  label,
  ring,
  value,
  tests,
  without,
  record,
  onChange,
}: {
  label: string
  ring: string
  value: MapResult | null
  tests: readonly MapResult[]
  /** The test that cannot be chosen, being the other of the two; undefined where none need be chosen either. */
  without?: MapResult
  record: string | null
  onChange: (test: string | null) => void
}) {
  return (
    <label className="rs-choice">
      <svg viewBox="0 0 24 24" aria-hidden="true">
        <circle className={ring} cx="12" cy="12" r="9" />
      </svg>
      <select aria-label={label} value={value?.id ?? ''} onChange={(event) => onChange(event.target.value === '' ? null : event.target.value)}>
        {without !== undefined && <option value="">Nothing</option>}
        {tests
          .filter((test) => test !== without)
          .map((test) => (
            <option key={test.id} value={test.id}>
              {`${testName(test)}: ${num(test.dps)} DPS${test.id === record ? ', record' : test.counts ? '' : ', not ranked'}`}
            </option>
          ))}
      </select>
    </label>
  )
}

/**
 * One test beside another: which two, the team's numbers and each character's, as the map read them, with what each is above or below
 * the other test's, beside what HoYoLAB had.
 */
function Compare({
  team,
  test,
  other,
  onChoose,
  onCompare,
}: {
  team: ResultTeam
  test: MapResult
  other: MapResult | null
  onChoose: (test: string | null) => void
  onCompare: (test: string | null) => void
}) {
  return (
    <section className="gb-panel rs-card" data-testid="results-stats">
      <div className="rs-pair">
        <h2 className="gb-section-h">Test by test</h2>
        <Choice label="Test" ring="rs-ring" value={test} tests={team.tests} record={team.best} onChange={onChoose} />
        <span>compared with</span>
        <Choice label="Compared with" ring="rs-ring other" value={other} tests={team.tests} without={test} record={team.best} onChange={onCompare} />
      </div>
      <p className="rs-sub">Stats as the map read them at the start. Constellations, weapons and artifacts from HoYoLAB.</p>
      <div className="rs-total">
        <Numbers stats={totalsOf(test, other)} />
      </div>
      <div className="rs-stats">
        {team.characters.map((who, index) => {
          const numbers = test.characters.find((each) => each.id === who.id)
          if (numbers === undefined) return null
          const then = other?.characters.find((each) => each.id === who.id)
          const build = numbers.build
          const matched = build?.matched === true
          const was = buildBefore(build, then?.build)
          return (
            <div key={index} className={elementClass(who.element)}>
              <header>
                <Face who={who} size="46px" />
                <span>
                  <b>{build === null ? who.name : `${who.name} C${build.constellation}`}</b>
                  <small>{build === null ? 'Not on HoYoLAB' : weaponLine(build.weapon)}</small>
                </span>
              </header>
              <Numbers stats={statsOf(numbers, then)} />
              <p className={matched ? 'rs-ok' : 'rs-no'} title={matched ? 'CRIT Rate, CRIT DMG and Energy Recharge are those HoYoLAB has for this build' : 'The build was changed since, or could not be compared'}>
                {matched ? '✓ Stats match' : 'Not compared'}
              </p>
              {was !== null && <p className="rs-was">In the other test: {was}</p>}
            </div>
          )
        })}
      </div>
    </section>
  )
}

/** One's own teams: a team chosen on the strip, and everything its tests say. */
export function MyTests({
  teams,
  pick,
  today,
  refused,
  onPick,
  onChanged,
}: {
  teams: readonly ResultTeam[]
  pick: string | null
  today: string
  /** The results the server would not take, each with why. */
  refused?: Sharing['refused']
  onPick: (team: string) => void
  onChanged: () => void
}) {
  const team = teams.find((each) => each.team === pick) ?? teams[0]
  // The test that is shown, the last one until another is chosen, and the one it is compared with. Another team has neither of them.
  const [chosen, setChosen] = useState<string | null>(null)
  const [picked, setPicked] = useState<string | null | undefined>(undefined)
  const found = team.tests.find((each) => each.id === chosen)
  const test = found ?? team.tests[0]
  const other = otherOf(team, test, picked)
  const cards = useRef<HTMLDivElement>(null)
  return (
    <>
      <div className="rs-strip">
        {teams.map((each) => {
          const top = record(each)
          return (
            <button key={each.team} type="button" className={each === team ? 'on' : undefined} aria-pressed={each === team} onClick={() => onPick(each.team)}>
              <Faces team={each.characters} size="46px" />
              <span className="rs-d">
                {top === null ? 'Not ranked' : num(top)}
                <small>
                  {plural(each.tests.length, 'test')}, last {dayMonth(testDay(each.tests[0]))}
                </small>
              </span>
            </button>
          )
        })}
      </div>
      <div className="rs-two" ref={cards}>
        <Record team={team} points={history(team)} test={test} other={other} chosen={found !== undefined} onChoose={setChosen} />
        <Damage team={team} test={test} other={other} />
      </div>
      <Compare team={team} test={test} other={other} onChoose={setChosen} onCompare={setPicked} />
      <Tests
        team={team}
        today={today}
        refused={refused}
        shown={test.id}
        onShow={(id) => {
          setChosen(id)
          cards.current?.scrollIntoView({ block: 'start' })
        }}
        onChanged={onChanged}
      />
    </>
  )
}
