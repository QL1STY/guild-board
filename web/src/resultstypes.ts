/*
 * The map's results, as the core gives them (the plan of the Results page, part 1, contracts R1 to R5). Names are the
 * wire's: snake_case.
 */

import type { Element } from './types.ts'

/** What HoYoLAB had for a character when the result was read. `matched`: CRIT Rate, CRIT DMG and Energy Recharge agree. */
export type ResultBuild = {
  constellation: number
  level: number
  weapon: { name: string; rarity: number; refinement: number }
  sets: { name: string; pieces: number }[]
  rarity: number
  matched: boolean | null
}

/** One character's numbers on the Report page (R1). Percentages as the page has them. */
export type ReportNumbers = {
  id: number
  name: string
  damage: number
  dps: number
  biggest_hit: number
  crits: number
  hits: number
  crit_rate: number
  crit_dmg: number
  atk: number
  max_hp: number
  energy_recharge: number
}

/** A result as it is read from a picture (R1): what POST /api/results takes. `window` 0 is a rotation. */
export type ReportBody = {
  day: string | null
  window: number
  targets: number
  whole: boolean
  own: boolean
  seconds: number
  damage: number
  dps: number
  crits: number
  hits: number
  characters: ReportNumbers[]
  /** The map's check of the page, 16 digits, and the UTC minute it was made in: both, or neither. */
  check?: string | null
  minute?: number | null
}

export type ResultCharacter = ReportNumbers & { build: ResultBuild | null }

/** A kept result (R5). `counts`: a whole 60 s test of the player's own on one target. */
export type MapResult = Omit<ReportBody, 'characters'> & {
  id: string
  /** When it was read, an instant with its zone. */
  read_at: string
  counts: boolean
  /** The constellations of its 5★ characters and the refinements above 1 of their weapons; null when a build is missing. */
  extra: number | null
  hidden: boolean
  characters: ResultCharacter[]
}

export type TeamCharacter = { id: number; name: string; element: Element; rarity: number; icon: string | null }

export type ResultTeam = {
  team: string
  characters: TeamCharacter[]
  /** The id of the team's best result that counts, or null. */
  best: string | null
  /** Newest first. */
  tests: MapResult[]
}

export type HotkeyState = 'held' | 'taken' | 'none'

/** What of the player's goes to the online rankings (contract Q4). `refused`: a result the server would not take, and why. */
export type Sharing = {
  state: 'off' | 'signed_out' | 'on'
  friends: boolean
  everyone: boolean
  refused: { id: string; why: string }[]
  /** The results whose check the server did not take: more than a day lay between the test and it. */
  unchecked?: string[]
}

/** GET /api/results. A core or a recording from before the rankings has no `sharing`. */
export type Results = { enabled: boolean; hotkey: string; hotkey_state: HotkeyState; teams: ResultTeam[]; sharing?: Sharing }

export type RankScope = 'friends' | 'everyone'

export type RankState = 'ok' | 'signed_out' | 'offline' | 'not_sharing'

export type RankTeam = {
  team: string
  characters: TeamCharacter[]
  players: number
  best: { dps: number; name: string; mine: boolean }
  my_place: number | null
  my_dps: number | null
}

/** GET /api/results/ranking: the teams of a ranking, the highest best first. */
export type RankingAnswer = { state: RankState; teams: RankTeam[] }

export type RankCharacter = TeamCharacter & {
  damage: number
  constellation: number
  weapon: ResultBuild['weapon']
}

export type RankRow = {
  place: number
  name: string
  tag: string
  mine: boolean
  dps: number
  day: string | null
  extra: number
  /** Whether every character's stats are those HoYoLAB has; false when one is not, null where it could not be compared. */
  matched: boolean | null
  /** Whether the map's check of the numbers agreed. */
  checked: boolean
  characters: RankCharacter[]
}

/**
 * GET /api/results/ranking/team: a team's players. `rows` are the first 100 and the player's own with one on each side of
 * it; `dots` every player's DPS and extra copies, the highest first, 1,000 at most. With `matched=1` asked, the places,
 * the counts, the best and the dots are of the results whose stats match alone.
 */
export type RankTeamAnswer = {
  state: RankState
  team: string
  players: number
  my_place: number | null
  rows: RankRow[]
  dots: [number, number][]
}

/** What became of one reading (R3): the answer of POST /api/results and the data of the map_result event. */
export type MapResultMessage = {
  outcome: 'record' | 'kept' | 'not_ranked' | 'known' | 'no_report' | 'unreadable' | 'no_picture'
  dps: number | null
  /** The team's ids. */
  characters: number[]
  /** `record`: above the old best, null for a team's first test. `kept`: under the best. */
  by: number | null
  best: number | null
  /** `known`: when it was read first. */
  at: string | null
  /** The player's place among everyone with this team, of `players`, once the result has gone up; else null or absent. */
  place?: number | null
  players?: number | null
}
