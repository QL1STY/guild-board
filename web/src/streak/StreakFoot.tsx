import type { Live } from '../live.ts'
import type { Status } from '../types.ts'
import { Sign } from '../ui/Sign.tsx'
import { useRestore } from './restore.ts'
import { StreakDays } from './StreakBody.tsx'
import { dayNoun, lastSeven, railLine, shownStreak, weekLabel } from './streakview.ts'

/**
 * The streak at the foot of the rail's profile card (the winter design, 7.5): inside the card's border and on its tint,
 * under a hairline, joined to the card. The star, the run, the last seven days as diamonds; while today is due, the time
 * left, and while a restore is offered, the missed day and a small Restore. It shows only while its switch "In the profile
 * card" is on and the streak is known.
 */
export function StreakFoot({ live, status }: { live: Live; status: Status }) {
  const restore = useRestore(live)
  const streak = shownStreak(status.streak, live.settings?.streak_in_profile)
  if (streak === null) return null
  const days = lastSeven(streak)
  const line = railLine(streak, live.now())
  const offer = streak.offer
  return (
    <div className="gb-who-foot" data-testid="streak-foot">
      <div className="gb-who-foot-top">
        <Sign name="star" />
        <span className="sr-only">Commission streak: </span>
        <b>{streak.now}</b> {dayNoun(streak.now)} in a row
      </div>
      <StreakDays days={days} label={weekLabel('The last seven days', days)} />
      {line !== null && <small className="gb-who-foot-line">{line}</small>}
      {offer !== null && (
        <button type="button" className="gb-who-restore" onClick={() => restore(offer.day)}>
          Restore
        </button>
      )}
    </div>
  )
}
