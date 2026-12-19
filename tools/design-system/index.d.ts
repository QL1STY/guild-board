// Guild Board's components for the Design System, as `window.GuildBoard` (components/bundle.js). Types as documentation.
import type * as React from 'react'

/** The names of Guild Board's drawn signs (`GuildBoard.signNames` lists them in the app's order). */
export type SignName =
  | 'hourglass' | 'pin' | 'star' | 'cup' | 'moon' | 'compass' | 'book' | 'cycle' | 'play' | 'bolt' | 'stopwatch' | 'clock'
  | 'quill' | 'banner' | 'ring' | 'wish' | 'cards' | 'dice' | 'gem' | 'teapot' | 'transformer' | 'boss' | 'fish' | 'mask'
  | 'person' | 'map' | 'chest' | 'oculus' | 'waypoint' | 'scroll' | 'cells' | 'bars' | 'gear' | 'cross' | 'tick' | 'chevron'
  | 'grip' | 'sync' | 'warn' | 'bust' | 'sword' | 'claymore' | 'polearm' | 'bow' | 'catalyst' | 'flower' | 'stars' | 'crown'
  | 'people' | 'next' | 'calendar' | 'tower' | 'flag' | 'abyss' | 'theater' | 'stygian'

export interface SignProps {
  name: SignName
  /** Added after `sign`; size the sign with a rule for it. */
  className?: string
}
/** A line drawing on a 20 px square, 1.5 px lines with round ends, in `currentColor`. Hidden from screen readers. */
export declare function Sign(props: SignProps): React.ReactElement

export interface PipsProps {
  total: number
  filled: number
  /** Dotted outlines: the count is not known yet. */
  unknown?: boolean
  /** What a screen reader hears, such as "3 of 4 done". */
  label: string
}
/** A few steps counted in diamonds: filled in the progress gold, the rest outlined. */
export declare function Pips(props: PipsProps): React.ReactElement

export interface BarProps {
  value: number
  max: number
  /** Cuts the track into that many parts, such as 7 for a week. */
  notches?: number
}
/** A 6 px meter in the progress gold on its track, as wide as its place. Hidden from screen readers. */
export declare function Bar(props: BarProps): React.ReactElement

export interface SealProps {
  children: React.ReactNode
  /** The off look: muted ink on the plate. */
  quiet?: boolean
}
/** The ✦ and a word, in the ready green on its tint: Ready, Full, Done today. */
export declare function Seal(props: SealProps): React.ReactElement

export interface SegmentRingProps {
  value: number
  max: number
  /** The size of one part, cut by a gap (20 for Resin's 200); 0 for none. */
  segment: number
  /** A short dash across the ring at this point of the maximum (where soft pity starts). */
  mark?: number
  /** Centred inside, sized in cqi of the ring's width. */
  children?: React.ReactNode
}
/** Resin's ring of segments, filled clockwise from the top; square, as wide as its place. Hidden from screen readers. */
export declare function SegmentRing(props: SegmentRingProps): React.ReactElement

export interface DialProps {
  /** 0 to 1, or null for an empty track. */
  progress: number | null
  /** Full and green with a tick badge. */
  ready: boolean
  /** A CSS length; 36px without it. */
  size?: string
  /** A Sign or a picture. */
  children: React.ReactNode
}
/** A ring of the time passed round a sign or a picture. Hidden from screen readers. */
export declare function Dial(props: DialProps): React.ReactElement

export interface WidgetCardProps {
  sign: SignName
  title: string
  /** A few words at the right of the heading: "read 10:02". */
  meta?: string
  /** Width in cells, 2 without it. */
  w?: number
  /** Height in cells, 2 without it. */
  h?: number
  /** One cell's width in pixels: 171 (the Board in the usual window) without it, 168 on the overlay. */
  cellWidth?: number
  /** A seed: the winter's snow cap on the card. */
  snow?: number
  children?: React.ReactNode
}
/** A widget's frame: the card, its heading plate with the sign, name and meta, and the body (a size container). */
export declare function WidgetCard(props: WidgetCardProps): React.ReactElement

/** The plate in the top right, which holds PlateCells; `snow` puts its snow cap with four icicles on it. */
export declare function Plate(props: { snow?: boolean; children?: React.ReactNode }): React.ReactElement

/** A game day of the commission streak, as the core gives it. */
export type StreakDayState = 'done' | 'restored' | 'pending' | 'missed' | 'unknown' | 'due' | 'later'

/** The commission streak, as the core gives it (`GuildBoard.demoStreaks` has four on the demo's day). */
export interface Streak {
  /** False before any primogem history was read. */
  known: boolean
  /** Days in a row. */
  now: number
  longest: number
  today: { state: 'done' | 'due'; done: number | null; of: number | null }
  /** When today's game day ends (ISO 8601). */
  resets_at: string
  /** Last week and this week, Monday to Sunday. */
  weeks: { start: string; days: { day: string; state: StreakDayState }[] }[]
  /** The one missed day a restore is offered for. */
  offer: { day: string } | null
  /** This month's restore. */
  restores_left: 0 | 1
  /** The 1st of next month, once this month's restore is used. */
  next_restore: string | null
}

/** The cells of the plate, each as the app draws it. */
export type PlateCellProps =
  /** Resin: "148" of "200", and "full in 6 h 24 min" or "Full". */
  | { kind: 'resin'; value: string; max: string; sub?: string }
  /** The primogems: "12,340" and "77 pulls saved"; a link to Pulls. */
  | { kind: 'primogems'; value: string; sub?: string }
  /** The commission streak: the run and its line, amber while today is due or a restore is offered. `now` is the core's time. */
  | { kind: 'streak'; streak: Streak; now?: string | Date }
  /**
   * The sync part: "Synced" · "4 min ago" with its dot, the ring of the wait before the next manual sync (1 full); with the
   * `busy` dot ("Syncing…") the Sync button spins and its ring is empty, whatever `ring` says; with `action` the amber look,
   * the action in place of the Sync button ("Log in", "Verify", "Resume").
   */
  | { kind: 'sync'; state: string; sub?: string; dot?: 'green' | 'busy' | 'grey' | null; ring?: number; action?: string }
/** One cell of the plate: Resin, the primogems, the commission streak or the sync part. */
export declare function PlateCell(props: PlateCellProps): React.ReactElement

export interface ProfileCardProps {
  /** "Traveler" without it. */
  name?: string
  /** "UID 700000001 · Europe" without it; empty hides it. */
  line?: string
  /** "AR 60" without it; null hides the tab. */
  ar?: string | null
  /** Stand it on a piece of the rail (true without it). */
  rail?: boolean
  /** The commission streak at the card's foot. */
  streak?: Streak
  /** The core's time for the streak's words; the demo's day without it. */
  now?: string | Date
  /** The winter's snow cap with two icicles. */
  snow?: boolean
}
/** The card at the top of the rail: picture in a gold ring, Adventure Rank, name, UID and server, the streak at its foot. Demo values only. */
export declare function ProfileCard(props: ProfileCardProps): React.ReactElement

export interface StreakBodyProps {
  streak: Streak
  /** `full` from two cells tall, `row` at one. */
  layout: 'row' | 'full'
  /** The core's time. */
  now: Date
  /** Shows Restore while a restore is offered. */
  onRestore?: () => void
}
/** The commission streak as the Board's widget draws it; in a widget, inside `<div class="sk-widget">`, which scales it. */
export declare function StreakBody(props: StreakBodyProps): React.ReactElement

export interface SnowCapProps {
  /** So that no two caps are alike. */
  seed: number
  /** Icicles under it: the plate has 4, the profile card 2. */
  icicles?: number
}
/** A snow cap at the card's own width: put it last in a positioned card. */
export declare function SnowCap(props: SnowCapProps): React.ReactElement | null

export interface WinterLightsProps {
  /** Whose palette: classic, frost, or frost with crimson; the page's data-theme without it. */
  theme?: string
}
/** The winter lights across the top of the page: a cable and breathing glass bulbs, in the theme's palette. */
export declare function WinterLights(props: WinterLightsProps): React.ReactElement

export interface ThemeSwatchProps {
  /** A theme's id, as data-theme takes it. */
  theme: string
  /** Ringed in the progress gold, with a tick. */
  chosen?: boolean
}
/** A theme's tile from the theme picker: a tiny Board in that theme's colours, its name and two words. */
export declare function ThemeSwatch(props: ThemeSwatchProps): React.ReactElement

/** A theme of the window. */
export interface Theme {
  /** The data-theme value. */
  id: string
  name: string
  /** The picker's two words: "Warm light". */
  words: string
  dark: boolean
}

declare global {
  interface Window {
    GuildBoard: {
      Sign: typeof Sign
      Pips: typeof Pips
      Bar: typeof Bar
      Seal: typeof Seal
      SegmentRing: typeof SegmentRing
      Dial: typeof Dial
      WidgetCard: typeof WidgetCard
      Plate: typeof Plate
      PlateCell: typeof PlateCell
      ProfileCard: typeof ProfileCard
      StreakBody: typeof StreakBody
      SnowCap: typeof SnowCap
      WinterLights: typeof WinterLights
      ThemeSwatch: typeof ThemeSwatch
      /** Every theme, in the picker's order. */
      themes: Theme[]
      /** Every sign's name, in the app's order. */
      signNames: SignName[]
      /** The demo's day, Sunday 20 December 2026, 10:00 UTC, in the winter season (ISO 8601). */
      demoNow: string
      /** Four streak answers on the demo's day. */
      demoStreaks: Record<'done' | 'due' | 'broken' | 'restored', Streak>
    }
  }
}
