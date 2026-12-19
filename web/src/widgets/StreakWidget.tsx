import '../styles/widget-streak.css'
import { useTick } from '../live.ts'
import { useRestore } from '../streak/restore.ts'
import { StreakBody } from '../streak/StreakBody.tsx'
import { countWords, widgetLayout } from '../streak/streakview.ts'
import type { Widget } from '../types.ts'
import { useFrameSize, useHead, type WidgetContext, type WidgetType } from './widget.ts'

const MINUTE_MS = 60_000

/**
 * The Commission streak on the Board (the winter design, 7.5): days in a row with the daily commissions done, from the
 * status the core gives. From two cells tall the count large, today's seal (and while today is due, when it resets), last
 * week and this week, and the Restore line while a restore is offered or once this month's is used; one cell tall, the
 * count and today's state in one line, with Restore while one is offered, and this week under them. Everything in it is
 * sized in units of its body (widget-streak.css). Before any primogem history is read it says where the streak comes from,
 * with the way to the Ledger. Times are the core's, and the words that count down are read again every minute. On the
 * overlay it names the missed day but offers no Restore, which the overlay could not undo (it has no undo note), and no way
 * to the Ledger, which would take the overlay's window to that page (as Friends online has no links there).
 */
function StreakView({ ctx }: { widget: Widget; ctx: WidgetContext }) {
  useTick(MINUTE_MS)
  const { ref, width, height } = useFrameSize()
  const restore = useRestore(ctx.live)
  const status = ctx.live.status
  const streak = status === null ? null : (status.streak ?? null)
  useHead({ meta: streak !== null && streak.known ? `longest ${countWords(streak.longest)}` : null })

  if (status === null) {
    return (
      <p className="wid-line" data-centre ref={ref}>
        Reading the streak…
      </p>
    )
  }
  if (streak === null) {
    return (
      <p className="wid-line" data-centre ref={ref}>
        The streak could not be counted. Guild Board will try again.
      </p>
    )
  }
  const layout = widgetLayout(width, height)
  if (!streak.known) {
    return (
      <div className="sk-widget" data-centre ref={ref}>
        <div className={`sk-none ${layout}`}>
          <p>Your streak is counted from your primogem history, which Guild Board has not read yet.</p>
          {ctx.place === 'board' && (
            <a className="gb-btn" href="#/ledger">
              Open the Ledger
            </a>
          )}
        </div>
      </div>
    )
  }
  const offer = streak.offer
  // Spec 7.3 promises Undo for every restore, and only the Board's window has the undo note: the overlay offers none.
  const onRestore = ctx.place === 'board' && offer !== null ? () => restore(offer.day) : undefined
  return (
    <div className="sk-widget" data-centre ref={ref}>
      <StreakBody streak={streak} layout={layout} now={ctx.live.now()} onRestore={onRestore} />
    </div>
  )
}

export const STREAK: WidgetType = {
  id: 'streak',
  name: 'Commission streak',
  about: 'Days in a row with your daily commissions done.',
  sign: 'star',
  min: { w: 2, h: 1 },
  max: { w: 3, h: 2 },
  start: { w: 2, h: 2 },
  settings: {},
  View: StreakView,
}
