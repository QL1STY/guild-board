import '../styles/marks.css'
import '../styles/streak.css'
import type { Streak, StreakDayState } from '../types.ts'
import { Seal } from '../ui/marks.tsx'
import {
  dayNoun, dayWord, mendedDay, pipClass, pipTitle, resetsWords, restoreLine, timeLeft, todaySeal, weekLabel,
} from './streakview.ts'

/*
 * The commission streak's own marks (the winter design, 7.5): the commission's four-point star, the diamonds the
 * achievements count stages with, and the Done seal. The top bar's panel, the profile card's foot and the Board's widget
 * draw them; this file holds the parts they share and the widget's body.
 */

const INITIALS = ['M', 'T', 'W', 'T', 'F', 'S', 'S']

/** A row of diamonds, one a day, named for a screen reader by `label`; each has its state as its title. */
export function StreakDays({ days, label }: { days: readonly { day: string; state: StreakDayState }[]; label: string }) {
  return (
    <span className="pips sk-pips" role="img" aria-label={label}>
      {days.map((day) => {
        const kind = pipClass(day.state)
        return <i key={day.day} className={kind === '' ? undefined : kind} title={pipTitle(day.state)} />
      })}
    </span>
  )
}

/** Last week and this week, Monday to Sunday, each named, with the days' initials under them; `lastWeek` false leaves it out. */
export function StreakWeeks({ streak, lastWeek = true }: { streak: Streak; lastWeek?: boolean }) {
  const [last, current] = streak.weeks
  return (
    <div className="sk-weeks">
      {lastWeek && last !== undefined && (
        <>
          <span className="sk-week">Last week</span>
          <StreakDays days={last.days} label={weekLabel('Last week', last.days)} />
        </>
      )}
      {current !== undefined && (
        <>
          <span className="sk-week">This week</span>
          <StreakDays days={current.days} label={weekLabel('This week', current.days)} />
        </>
      )}
      <span className="sk-week" />
      <span className="sk-initials" aria-hidden="true">
        {INITIALS.map((initial, index) => (
          <i key={index}>{initial}</i>
        ))}
      </span>
    </div>
  )
}

/**
 * The streak as the Board's widget draws it, with no hold on the live status. `full`: the count large, today's seal (and
 * while due, when the day resets), last week and this week, and the Restore line while a restore is offered, or the day
 * mended and the next restore once this month's is used. `row`: the count and today's state in one line, with Restore
 * while one is offered, and this week's diamonds under them. `now` is the core's time; `onRestore` restores the day
 * offered. Without `onRestore` there is no Restore button, and the missed day's words stay: the overlay has no undo note,
 * and a restore pressed there could not be taken back.
 */
export function StreakBody({ streak, layout, now, onRestore }: { streak: Streak; layout: 'row' | 'full'; now: Date; onRestore?: () => void }) {
  const seal = todaySeal(streak)
  const due = streak.today.state === 'due'
  const missed = streak.offer === null ? null : dayWord(streak.offer.day)
  const mended = missed === null ? mendedDay(streak) : null
  const restore =
    onRestore === undefined ? null : (
      <button type="button" className="gb-btn" onClick={onRestore}>
        Restore
      </button>
    )
  return (
    <div className={`sk-body ${layout}${missed !== null || mended !== null ? ' has-restore' : ''}`} data-testid="streak-body">
      <div className="sk-top">
        <b className="fig">
          {streak.now}
          <small>{dayNoun(streak.now)} in a row</small>
        </b>
        {layout === 'full' ? (
          <span className="sk-state">
            <Seal quiet={seal.quiet}>{seal.text}</Seal>
            {due && <small>{resetsWords(streak, now)}</small>}
          </span>
        ) : missed !== null ? (
          <span className="sk-compact">
            <span className="sk-miss">
              <b>{missed}</b> missed
            </span>
            {restore}
          </span>
        ) : (
          <span className="sk-compact">
            <Seal quiet={seal.quiet}>{seal.text}</Seal>
            {due && <small>{timeLeft(streak, now)}</small>}
          </span>
        )}
      </div>
      <StreakWeeks streak={streak} lastWeek={layout === 'full'} />
      {layout === 'full' && (missed !== null || mended !== null) && (
        <div className="sk-restore">
          <span className="sk-restore-text">
            {missed !== null ? (
              <span>
                <b>{missed}</b> was missed
              </span>
            ) : (
              <span>
                <b>{dayWord(mended!)}</b> restored
              </span>
            )}
            <small>{restoreLine(streak, now)}</small>
          </span>
          {missed !== null && restore}
        </div>
      )}
    </div>
  )
}
