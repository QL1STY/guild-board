/**
 * The Design System's component bundle (vite.config.ts builds it into `components/bundle.js` and `components/bundle.css`).
 *
 * The app's own components, imported as they are: the signs, the marks, the commission streak's body (StreakBody), the
 * snow cap (SnowCap) and the winter lights (the app's Lights, in the palette sky.ts gives a theme). The frame's pieces
 * (WidgetCard, Plate and PlateCell, ProfileCard) and ThemeSwatch are presentational copies of the app's markup, with the
 * app's own class names and so its own stylesheets: the real ones read the core (the live status, panels). Each copy says
 * which file it follows. Everything here runs on React 18.
 */
import type { CSSProperties, ReactNode } from 'react'
import '../../web/src/styles/base.css'
import '../../web/src/styles/signs.css'
import '../../web/src/styles/frame.css'
import '../../web/src/styles/marks.css'
import '../../web/src/styles/widgets.css'
import '../../web/src/styles/streak.css'
import '../../web/src/styles/widget-streak.css'
import '../../web/src/styles/themepicker.css'
import '../../web/src/styles/sky.css'
import '../../web/src/styles/anastasya.css'
import '../../web/src/styles/motion.css'
import { THEME_OPTIONS } from '../../web/src/pages/themepickerview.ts'
import { setWinterShown, winterPalette } from '../../web/src/sky/sky.ts'
import { SnowCap } from '../../web/src/sky/SnowCap.tsx'
import { Lights } from '../../web/src/sky/WinterLights.tsx'
import { StreakBody, StreakDays } from '../../web/src/streak/StreakBody.tsx'
import { dayNoun, isRisk, lastSeven, plateLine, railLine, weekLabel } from '../../web/src/streak/streakview.ts'
import { DARK_THEME_NAMES, THEME_NAMES, type ThemeName } from '../../web/src/theme.ts'
import type { Streak, StreakDayState } from '../../web/src/types.ts'
import { Bar, Dial, Pips, Seal, SegmentRing } from '../../web/src/ui/marks.tsx'
import { Sign, SIGN_NAMES, type SignName } from '../../web/src/ui/Sign.tsx'

/** A cell of the Board in the usual window (1,640 × 1,100): eight columns share 1,450 pixels (boardview.ts, columnWidth). */
const CELL_WIDTH = 171
/** A cell's height, and the gap between cells (board.css, .board-grid). */
const CELL_HEIGHT = 96
const GAP = 12

// ---------------------------------------------------------------------------------------------------------------------
// Demo values: the design system's own day and streak answers, made up, as the core gives them (streak.py, build_streak).

/**
 * The demo's day: Sunday 20 December 2026, 10:00 UTC, in the winter season (18 December to 7 January), on the Europe server
 * (its game day ends at 03:00 UTC). The footage (npm run promo) is filmed on the same day.
 */
export const demoNow = '2026-12-20T10:00:00Z'

const LAST_WEEK = ['2026-12-07', '2026-12-08', '2026-12-09', '2026-12-10', '2026-12-11', '2026-12-12', '2026-12-13']
const THIS_WEEK = ['2026-12-14', '2026-12-15', '2026-12-16', '2026-12-17', '2026-12-18', '2026-12-19', '2026-12-20']

/**
 * A streak answer whose last week is all done and whose this week is `days`, Monday to Sunday (today). The run began on
 * Saturday 5 December, two days before the weeks shown; the longest run, 20 days, was earlier.
 */
function demoStreak(days: StreakDayState[], rest: Partial<Streak>): Streak {
  return {
    known: true,
    now: 16,
    longest: 20,
    today: { state: 'done', done: 4, of: 4 },
    resets_at: '2026-12-21T03:00:00+00:00',
    weeks: [
      { start: LAST_WEEK[0], days: LAST_WEEK.map((day) => ({ day, state: 'done' as const })) },
      { start: THIS_WEEK[0], days: THIS_WEEK.map((day, index) => ({ day, state: days[index] })) },
    ],
    offer: null,
    restores_left: 1,
    next_restore: null,
    ...rest,
  }
}

/**
 * Four streak answers on the demo's day: 16 days in a row with today done; 15 with today due (1 of 4); Saturday missed
 * and a restore offered (1 day in a row); Saturday restored, this month's restore used (16 days in a row). The producer
 * holds each to the core's rules on that day (tokens.mjs, streakProblems).
 */
export const demoStreaks: Record<'done' | 'due' | 'broken' | 'restored', Streak> = {
  done: demoStreak(['done', 'done', 'done', 'done', 'done', 'done', 'done'], {}),
  due: demoStreak(['done', 'done', 'done', 'done', 'done', 'done', 'due'], { now: 15, today: { state: 'due', done: 1, of: 4 } }),
  broken: demoStreak(['done', 'done', 'done', 'done', 'done', 'missed', 'done'], { now: 1, offer: { day: '2026-12-19' } }),
  restored: demoStreak(['done', 'done', 'done', 'done', 'done', 'restored', 'done'], { restores_left: 0, next_restore: '2027-01-01' }),
}

const dateOf = (when: string | Date | undefined): Date => new Date(when ?? demoNow)

// ---------------------------------------------------------------------------------------------------------------------
// The widget frame

/**
 * A widget's frame on the Board (web/src/pages/Arrangement.tsx, WidgetFrame): the card with its inner hairline, the heading
 * plate with the type's sign, its name and a short meta, and the body. `w` by `h` cells give its size, as on the Board; the
 * body is a size container, so what is inside chooses its layout by the widget's size, as the app's widgets do. `snow`, a
 * seed, puts the winter's snow cap on it, as the Board does in the season.
 */
export function WidgetCard({
  sign,
  title,
  meta,
  w = 2,
  h = 2,
  cellWidth = CELL_WIDTH,
  snow,
  children,
}: {
  sign: SignName
  title: string
  meta?: string
  w?: number
  h?: number
  cellWidth?: number
  snow?: number
  children?: ReactNode
}) {
  const style: CSSProperties = { width: w * cellWidth + (w - 1) * GAP, height: h * CELL_HEIGHT + (h - 1) * GAP }
  return (
    <section className="gb-panel w" style={style} aria-label={title}>
      <header className="w-head">
        <Sign name={sign} />
        <h3 className="w-name">{title}</h3>
        {meta !== undefined && <span className="w-meta">{meta}</span>}
      </header>
      <div className="w-body w-scroll">{children}</div>
      {snow !== undefined && <SnowCap seed={snow} />}
    </section>
  )
}

// ---------------------------------------------------------------------------------------------------------------------
// The plate

/**
 * The plate in the top right (web/src/frame/Plate.tsx): parchment, its cells divided by thin rules, the glint that crosses it
 * on Anastasya's themes and, with `snow`, its snow cap with four icicles. Holds PlateCells.
 */
export function Plate({ snow = false, children }: { snow?: boolean; children?: ReactNode }) {
  return (
    <div className="gb-plate-wrap">
      <div className="gb-plate">
        {children}
        <span className="sky-glint" aria-hidden="true" />
        {snow && <SnowCap seed={8} icicles={4} />}
      </div>
    </div>
  )
}

/** The cells of the plate, each as Plate.tsx (and the streak's, StreakPanel.tsx) draws it. */
type PlateCellProps =
  | { kind: 'resin'; value: string; max: string; sub?: string }
  | { kind: 'primogems'; value: string; sub?: string }
  | { kind: 'streak'; streak: Streak; now?: string | Date }
  | { kind: 'sync'; state: string; sub?: string; dot?: 'green' | 'busy' | 'grey' | null; ring?: number; action?: string }

/** The length of the ring round the Sync button: a circle of radius 22 (Plate.tsx). */
const RING_LENGTH = 2 * Math.PI * 22

/**
 * One cell of the plate, as the app draws it: Resin (its figure of the maximum and when it is full), the primogems (a link to
 * Pulls), the commission streak (amber while today is due or a restore is offered) and, at the plate's right end, the sync
 * part with the round Sync button and its ring, or in the amber look the action that the state asks for.
 */
export function PlateCell(props: PlateCellProps) {
  if (props.kind === 'resin') {
    return (
      <div className="gb-plate-cell gb-plate-resin">
        <span className="pic gb-plate-ico gb-resin-ico">
          <Sign name="moon" />
        </span>
        <span className="gb-two">
          <b>
            <span className="sr-only">Resin </span>
            {props.value} <small>/ {props.max}</small>
          </b>
          {props.sub !== undefined && <small>{props.sub}</small>}
        </span>
      </div>
    )
  }
  if (props.kind === 'primogems') {
    return (
      <a className="gb-plate-cell" href="#/pulls" aria-label={`${props.value} primogems`}>
        <span className="pic gb-plate-ico gb-primo-ico">
          <Sign name="gem" />
        </span>
        <span className="gb-two">
          <b>{props.value}</b>
          {props.sub !== undefined && <small>{props.sub}</small>}
        </span>
      </a>
    )
  }
  if (props.kind === 'streak') {
    const { streak } = props
    return (
      <div className={isRisk(streak) ? 'gb-plate-cell gb-plate-streak gb-risk' : 'gb-plate-cell gb-plate-streak'}>
        <button type="button" className="gb-streak-btn" title="Days in a row with the daily commissions done">
          <Sign name="star" className="gb-plate-ico gb-streak-ico" />
          <span className="gb-two">
            <b>
              <span className="sr-only">Commission streak </span>
              {streak.now} <small>{dayNoun(streak.now)}</small>
            </b>
            <small>{plateLine(streak, dateOf(props.now))}</small>
          </span>
        </button>
      </div>
    )
  }
  const amber = props.action !== undefined
  // While it syncs the Sync button spins with its ring empty, as syncview.ts's plateButton gives it (busy, ring 0).
  const busy = props.dot === 'busy'
  const ring = busy ? 0 : Math.min(1, Math.max(0, props.ring ?? 0))
  return (
    <div className={amber ? 'gb-plate-cell gb-plate-sync gb-need' : 'gb-plate-cell gb-plate-sync'}>
      {amber && <Sign name="warn" className="gb-warn-ico" />}
      <button type="button" className="gb-two gb-sync-text">
        <span className="gb-state">
          {props.dot !== undefined && props.dot !== null && <span className={`gb-dot ${props.dot}`} aria-hidden="true" />}
          {props.state}
        </span>
        {props.sub !== undefined && <small>{props.sub}</small>}
      </button>
      {amber ? (
        <button type="button" className="gb-btn gb-act">
          {props.action}
        </button>
      ) : (
        <button type="button" className={busy ? 'gb-sbtn spin' : 'gb-sbtn'} aria-label="Sync now">
          <svg className="gb-sbtn-ring" viewBox="0 0 48 48" aria-hidden="true">
            <circle className="gb-sbtn-track" cx="24" cy="24" r="22" />
            <circle className="gb-sbtn-arc" cx="24" cy="24" r="22" strokeDasharray={RING_LENGTH} strokeDashoffset={RING_LENGTH * (1 - ring)} />
          </svg>
          <Sign name="sync" />
        </button>
      )}
    </div>
  )
}

// ---------------------------------------------------------------------------------------------------------------------
// The profile card

/** The streak at the foot of the profile card (web/src/streak/StreakFoot.tsx): the run, the last seven days, the missed day. */
function StreakFoot({ streak, now }: { streak: Streak; now: Date }) {
  const days = lastSeven(streak)
  const line = railLine(streak, now)
  return (
    <div className="gb-who-foot">
      <div className="gb-who-foot-top">
        <Sign name="star" />
        <span className="sr-only">Commission streak: </span>
        <b>{streak.now}</b> {dayNoun(streak.now)} in a row
      </div>
      <StreakDays days={days} label={weekLabel('The last seven days', days)} />
      {line !== null && <small className="gb-who-foot-line">{line}</small>}
      {streak.offer !== null && (
        <button type="button" className="gb-who-restore">
          Restore
        </button>
      )}
    </div>
  )
}

/**
 * The card at the top of the rail (web/src/frame/ProfileCard.tsx): the picture in a gold ring with the Adventure Rank on a
 * tab at its foot, the name, and the UID with the server; with `streak`, the commission streak at its foot; with `snow`, its
 * snow cap with two icicles. Demo values only: no picture is drawn, so the person's sign shows, as in the app when HoYoLAB
 * gives none. With `rail` (the default) it stands on a piece of the rail, as in the window.
 */
export function ProfileCard({
  name = 'Traveler',
  line = 'UID 700000001 · Europe',
  ar = 'AR 60',
  rail = true,
  streak,
  now,
  snow = false,
}: {
  name?: string
  line?: string
  ar?: string | null
  rail?: boolean
  streak?: Streak
  now?: string | Date
  snow?: boolean
}) {
  const card = (
    <div className="gb-who-card">
      <button type="button" className="gb-who">
        <span className="gb-ava">
          <span className="pic gb-ava-pic">
            <Sign name="person" />
          </span>
          {ar !== null && <span className="gb-ar">{ar}</span>}
        </span>
        <span className="gb-who-name">{name}</span>
        {line !== '' && <small className="gb-who-line">{line}</small>}
      </button>
      {streak !== undefined && streak.known && <StreakFoot streak={streak} now={dateOf(now)} />}
      {snow && <SnowCap seed={7} icicles={2} />}
    </div>
  )
  return rail ? <div className="gbds-rail">{card}</div> : card
}

// ---------------------------------------------------------------------------------------------------------------------
// Themes and the winter

/** A theme of the window: its id (the `data-theme` value), its name and two words, as the picker shows them, and its kind. */
export type Theme = { id: string; name: string; words: string; dark: boolean }

/** Every theme, in the picker's order (web/src/pages/themepickerview.ts), Match Windows left out. */
export const themes: Theme[] = THEME_OPTIONS.filter((option) => (THEME_NAMES as readonly string[]).includes(option.value)).map(
  (option) => ({
    id: option.value,
    name: option.name,
    words: option.words,
    dark: (DARK_THEME_NAMES as readonly string[]).includes(option.value),
  }),
)

/**
 * A theme's tile from the theme picker (web/src/pages/ThemePicker.tsx): a tiny Board drawn with that theme's own tokens (the
 * rail, a heading bar, two cards with a progress bar, a wide card), its name and its two words. `chosen` rings it in the
 * progress gold with a tick. The tiny Board carries `data-theme`, so it shows the theme whatever the page around it wears.
 */
export function ThemeSwatch({ theme, chosen = false }: { theme: string; chosen?: boolean }) {
  const known = themes.find((each) => each.id === theme)
  return (
    <span className={chosen ? 'tp-tile on' : 'tp-tile'} data-theme-option={theme}>
      <span className="tp-mini" aria-hidden="true">
        <span className="tp-board" data-theme={theme}>
          <span className="tp-rail">
            <i />
            <i />
            <i />
            <i />
          </span>
          <span className="tp-main">
            <span className="tp-h" />
            <span className="tp-cards">
              <span className="tp-card">
                <u />
                <s />
              </span>
              <span className="tp-card">
                <u />
                <s />
              </span>
            </span>
            <span className="tp-wide" />
          </span>
        </span>
        <span className="tp-tick">
          <Sign name="tick" />
        </span>
      </span>
      <span className="tp-name">{known?.name ?? theme}</span>
      <span className="tp-ds">{known?.words ?? ''}</span>
    </span>
  )
}

/** The theme the page wears: its root's `data-theme`, Parchment without one. */
function pageTheme(): string {
  return typeof document === 'undefined' ? 'parchment' : (document.documentElement.dataset.theme ?? 'parchment')
}

/**
 * The winter lights (web/src/sky/WinterLights.tsx): a cable draped from hook to hook, glass bulbs hanging under it, breathing.
 * Their colours are the theme's (sky.ts, winterPalette): classic on the warm themes, frost on Anastasya's, Mist and
 * Mondstadt, with crimson on Snezhnaya's. `theme` chooses them; the page's own theme without it. Put it first in a box with
 * the page's room round it (16 pixels above, 20 at the sides), as the Board's top is.
 */
export function WinterLights({ theme }: { theme?: string }) {
  return <Lights colours={winterPalette((theme ?? pageTheme()) as ThemeName)} />
}

/** The names of the signs, in the app's order. */
export const signNames: readonly SignName[] = SIGN_NAMES

export { Bar, Dial, Pips, Seal, SegmentRing, Sign, SnowCap, StreakBody }

const GuildBoard = {
  Sign,
  Pips,
  Bar,
  Seal,
  SegmentRing,
  Dial,
  WidgetCard,
  Plate,
  PlateCell,
  ProfileCard,
  StreakBody,
  SnowCap,
  WinterLights,
  ThemeSwatch,
  themes,
  signNames,
  demoNow,
  demoStreaks,
}

if (typeof window !== 'undefined') {
  // The decorations show: the app's SnowCap draws while the store the window's sky layer keeps says so (sky.ts).
  setWinterShown({ winter: true, theme: 'parchment' })
  // The namespace on `window` whatever the page does with the script (inlined in a module, wrapped in a function).
  const host = window as unknown as { GuildBoard?: typeof GuildBoard }
  host.GuildBoard = Object.assign(host.GuildBoard ?? {}, GuildBoard)
}
