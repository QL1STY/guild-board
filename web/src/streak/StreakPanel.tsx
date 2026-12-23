import { type CSSProperties, useEffect, useLayoutEffect, useState } from 'react'
import { Panel, PanelRows, usePanel } from '../frame/Panel.tsx'
import type { Live } from '../live.ts'
import type { Status } from '../types.ts'
import { Sign } from '../ui/Sign.tsx'
import { useRestore } from './restore.ts'
import { StreakWeeks } from './StreakBody.tsx'
import {
  anchorPanel, countWords, dayNoun, dayWord, isRisk, plateLine, restoreRow, shownStreak, todayRow,
} from './streakview.ts'

/** The panel's width when it cannot be measured yet: streak.css's. */
const PANEL_WIDTH = 320

type Place = { left: number; caret: number }

/**
 * The streak's cell of the plate (the winter design, 7.5), before the sync cell and drawn like Resin's and the
 * primogems': the commission's star, the run and one line, amber while today is due or a restore is offered. It shows
 * only while its switch "On the top bar" is on and the streak is known. It is a button that opens a panel in the
 * plate's style under it, centred on it and kept inside the window, with its caret over the cell's middle: the count,
 * the two weeks, today, the restores and, while one is offered, Restore. The panel hangs inside the cell (which is
 * positioned, and which the plate does not clip), right after its button, so that Tab goes from the button into it, as
 * Panel's contract has it. It has a scope of its own, apart from the sync cell's, and `onOpen` lets the plate shut its
 * sync panel as this one opens.
 */
export function StreakCell({ live, status, onOpen }: { live: Live; status: Status; onOpen(): void }) {
  const panel = usePanel()
  const restore = useRestore(live)
  const streak = shownStreak(status.streak, live.settings?.streak_on_plate)
  const open = panel.opener !== null
  const [place, setPlace] = useState<Place | null>(null)
  const { scope, close } = panel
  // The cell gone (its switch turned off, or the streak no longer known) takes its panel with it, for good.
  useEffect(() => {
    if (streak === null && open) close(false)
  }, [streak, open, close])
  // Measured before each paint while open: the cell's words, and so its width, change with the time. The place is from the
  // cell's left edge, as the panel hangs in the cell.
  useLayoutEffect(() => {
    if (!open || scope.current === null) return
    const cell = scope.current.getBoundingClientRect()
    const width = scope.current.querySelector<HTMLElement>(':scope > .gb-pop-streak')?.offsetWidth || PANEL_WIDTH
    const next = anchorPanel({ left: cell.left, width: cell.width }, width, document.documentElement.clientWidth)
    setPlace((last) => (last !== null && last.left === next.left && last.caret === next.caret ? last : next))
  })
  // A change of the window's width moves the cell: measure again then.
  const [, setResized] = useState(0)
  useEffect(() => {
    if (!open) return
    const resized = () => setResized((count) => count + 1)
    window.addEventListener('resize', resized)
    return () => window.removeEventListener('resize', resized)
  }, [open])
  if (streak === null) return null
  const now = live.now()
  const risk = isRisk(streak)
  const offer = streak.offer
  const style = place === null ? undefined : ({ left: `${place.left}px`, '--caret': `${place.caret}px` } as CSSProperties)
  return (
    <div ref={scope} className={risk ? 'gb-plate-cell gb-plate-streak gb-risk' : 'gb-plate-cell gb-plate-streak'} data-testid="streak-cell">
      <button
        type="button"
        className="gb-streak-btn"
        aria-haspopup="dialog"
        aria-expanded={open}
        title="Days in a row with the daily commissions done"
        onClick={(event) => {
          if (!open) onOpen()
          panel.toggle(event.currentTarget)
        }}
      >
        <Sign name="star" className="gb-plate-ico gb-streak-ico" />
        <span className="gb-two">
          <b>
            <span className="sr-only">Commission streak </span>
            {streak.now} <small>{dayNoun(streak.now)}</small>
          </b>
          <small>{plateLine(streak, now)}</small>
        </span>
      </button>
      {open && (
        <Panel
          label="Commission streak"
          testId="streak-panel"
          tour="plate"
          className={risk ? 'gb-pop-streak gb-risk' : 'gb-pop-streak'}
          opener={panel.opener}
          scope={scope}
          onClose={close}
          style={style}
        >
          <div className="gb-pop-head">
            <Sign name="star" className="sk-pop-sign" />
            <div>
              <h2>{countWords(streak.now)} in a row</h2>
              <small>Commission streak · longest {countWords(streak.longest)}</small>
            </div>
          </div>
          {offer !== null && (
            <p className="gb-pop-detail">
              {dayWord(offer.day)} was missed. Restore it to keep the streak going: one restore a month.
            </p>
          )}
          <StreakWeeks streak={streak} />
          <PanelRows rows={[['Today', todayRow(streak, now)], ['Restores', restoreRow(streak, now)]]} />
          {offer !== null && (
            <div className="gb-pop-acts">
              <button type="button" className="gb-btn" onClick={() => restore(offer.day)}>
                Restore streak
              </button>
            </div>
          )}
        </Panel>
      )}
    </div>
  )
}
