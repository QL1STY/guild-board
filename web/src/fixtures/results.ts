/*
 * Made-up results for the tests and the pictures of the Results page: three teams tested in November and December 2026,
 * with the shape of GET /api/results (contract R5). No number here is anyone's.
 */

import type { MapResult, ResultBuild, ResultCharacter, ResultTeam, Results, TeamCharacter } from '../resultstypes.ts'
import type { Element } from '../types.ts'

/** The fixture's evening: Tuesday 22 December 2026. */
export const RESULTS_NOW = '2026-12-22T19:30:00+00:00'

type Member = {
  id: number
  name: string
  element: Element
  rarity: number
  constellation: number
  weapon: ResultBuild['weapon']
  /** Its part of the team's damage. */
  share: number
  critRate: number
  critDmg: number
  atk: number
  maxHp: number
  er: number
}

const weapon = (name: string, rarity: number, refinement: number) => ({ name, rarity, refinement })

function member(id: number, name: string, element: Element, rarity: number, constellation: number, held: ResultBuild['weapon'], share: number, stats: [number, number, number, number, number]): Member {
  const [critRate, critDmg, atk, maxHp, er] = stats
  return { id: 10_000_000 + id, name, element, rarity, constellation, weapon: held, share, critRate, critDmg, atk, maxHp, er }
}

const ELECTRO: Member[] = [
  member(147, 'Danica', 'Electro', 4, 2, weapon('Torrents of Spring', 5, 1), 0.04, [21, 90, 3000, 18000, 210]),
  member(58, 'Yae Miko', 'Electro', 5, 1, weapon("Kagura's Verity", 5, 1), 0.22, [70, 240, 2300, 17000, 130]),
  member(150, 'Odette', 'Cryo', 5, 0, weapon('Freedom-Sworn', 5, 1), 0.11, [78, 200, 2100, 19000, 125]),
  member(149, 'Anastasya', 'Cryo', 5, 2, weapon('Silverdawn', 5, 2), 0.63, [62, 255, 2500, 17500, 115]),
]
const HYDRO: Member[] = [
  member(125, 'Columbina', 'Hydro', 5, 0, weapon("Nocturne's Curtain Call", 5, 1), 0.36, [60, 280, 1000, 38000, 130]),
  member(116, 'Ineffa', 'Electro', 5, 0, weapon('Fractured Halo', 5, 1), 0.33, [90, 160, 2000, 18000, 140]),
  member(43, 'Sucrose', 'Anemo', 4, 6, weapon('Sacrificial Fragments', 4, 5), 0.04, [30, 75, 1100, 15000, 175]),
  member(120, 'Flins', 'Electro', 5, 1, weapon('Bloodsoaked Ruins', 5, 1), 0.27, [58, 300, 2400, 20000, 118]),
]
const PYRO: Member[] = [
  member(96, 'Arlecchino', 'Pyro', 5, 0, weapon('Deathmatch', 4, 1), 0.58, [74, 220, 2800, 20000, 115]),
  member(123, 'Durin', 'Pyro', 5, 0, weapon('Wolf-Fang', 4, 5), 0.22, [78, 230, 2200, 17800, 116]),
  member(31, 'Fischl', 'Electro', 4, 6, weapon('Alley Hunter', 4, 3), 0.18, [62, 185, 2400, 17000, 100]),
  member(90, 'Chevreuse', 'Pyro', 4, 6, weapon('Favonius Lance', 4, 5), 0.02, [33, 80, 1180, 43000, 140]),
]

const FIVE_STAR_COPIES = (team: Member[]) =>
  team.reduce((sum, one) => sum + (one.rarity === 5 ? one.constellation : 0) + (one.weapon.rarity === 5 ? one.weapon.refinement - 1 : 0), 0)

type Options = { window?: number; whole?: boolean; hidden?: boolean; constellation?: Record<string, number>; weapon?: Record<string, string>; matched?: boolean | null; crits?: number; stats?: Record<string, Partial<Pick<Member, 'critRate' | 'critDmg' | 'atk' | 'er'>>> }

/** One result: `at` is "2026-12-22T20:06", `dps` the team's. */
function result(team: Member[], at: string, dps: number, options: Options = {}): MapResult {
  const window = options.window ?? 60
  const whole = options.whole ?? true
  const damage = dps * window
  const members = team.map((one) => ({
    ...one,
    ...options.stats?.[one.name],
    constellation: options.constellation?.[one.name] ?? one.constellation,
    weapon: options.weapon?.[one.name] === undefined ? one.weapon : weapon(options.weapon[one.name], 5, 1),
  }))
  const characters: ResultCharacter[] = members.map((one, index) => ({
    id: one.id,
    name: one.name,
    damage: Math.round(damage * one.share),
    dps: Math.round(dps * one.share),
    biggest_hit: Math.round(dps * one.share * 3.1),
    crits: 30 + index * 10 + (options.crits ?? 0),
    hits: 50 + index * 12,
    crit_rate: one.critRate,
    crit_dmg: one.critDmg,
    atk: one.atk,
    max_hp: one.maxHp,
    energy_recharge: one.er,
    build: {
      constellation: one.constellation,
      level: 90,
      weapon: one.weapon,
      sets: [],
      rarity: one.rarity,
      matched: options.matched === undefined ? true : options.matched,
    },
  }))
  return {
    id: `${team[0].id}-${at}`.padEnd(32, '0'),
    day: at.slice(0, 10),
    read_at: `${at}:00+00:00`,
    window,
    targets: 1,
    whole,
    own: true,
    seconds: window,
    damage,
    dps,
    crits: characters.reduce((sum, one) => sum + one.crits, 0),
    hits: characters.reduce((sum, one) => sum + one.hits, 0),
    characters,
    counts: window === 60 && whole,
    extra: FIVE_STAR_COPIES(members),
    hidden: options.hidden ?? false,
  }
}

function team(members: Member[], tests: MapResult[]): ResultTeam {
  const characters: TeamCharacter[] = members.map((one) => ({
    id: one.id, name: one.name, element: one.element, rarity: one.rarity, icon: `/api/icon/results.face.${one.id}`,
  }))
  const newest = [...tests].sort((a, b) => b.read_at.localeCompare(a.read_at))
  const counting = newest.filter((one) => one.counts)
  const best = counting.reduce<MapResult | null>((found, one) => (found === null || one.dps > found.dps ? one : found), null)
  return { team: members.map((one) => one.id).sort((a, b) => a - b).join('-'), characters, best: best?.id ?? null, tests: newest }
}

const electro = team(ELECTRO, [
  result(ELECTRO, '2026-11-20T18:10', 214_300, { constellation: { Anastasya: 0 }, weapon: { Odette: 'Favonius Sword' } }),
  result(ELECTRO, '2026-11-28T21:02', 231_050, { constellation: { Anastasya: 0 }, weapon: { Odette: 'Favonius Sword' } }),
  result(ELECTRO, '2026-12-04T19:40', 248_900, { constellation: { Anastasya: 0 }, weapon: { Odette: 'Favonius Sword' } }),
  result(ELECTRO, '2026-12-05T20:15', 259_410, { constellation: { Anastasya: 0 }, weapon: { Odette: 'Favonius Sword' } }),
  result(ELECTRO, '2026-12-07T17:30', 255_020, { constellation: { Anastasya: 0 }, weapon: { Odette: 'Favonius Sword' } }),
  result(ELECTRO, '2026-12-09T22:05', 276_300, { constellation: { Anastasya: 1 }, weapon: { Odette: 'Favonius Sword' } }),
  result(ELECTRO, '2026-12-12T16:00', 288_120, { constellation: { Anastasya: 1 }, weapon: { Odette: 'Favonius Sword' } }),
  result(ELECTRO, '2026-12-13T16:30', 283_500, { constellation: { Anastasya: 1 }, weapon: { Odette: 'Favonius Sword' } }),
  result(ELECTRO, '2026-12-16T20:45', 305_700, { constellation: { Anastasya: 1 } }),
  result(ELECTRO, '2026-12-18T19:00', 301_200, { constellation: { Anastasya: 1 }, crits: -9, stats: { Anastasya: { critDmg: 231.4, atk: 2380 } } }),
  result(ELECTRO, '2026-12-20T18:25', 334_480, { hidden: true, crits: -4, stats: { Anastasya: { critDmg: 242.7, atk: 2540 }, 'Yae Miko': { critRate: 66.1, er: 136 } } }),
  result(ELECTRO, '2026-12-22T17:50', 161_900, { window: 30 }),
  result(ELECTRO, '2026-12-22T18:06', 346_910),
])

const hydro = team(HYDRO, [
  result(HYDRO, '2026-12-06T20:00', 88_400),
  result(HYDRO, '2026-12-11T20:10', 97_250),
  result(HYDRO, '2026-12-15T20:20', 118_600),
  result(HYDRO, '2026-12-22T18:14', 109_480),
])

const pyro = team(PYRO, [
  result(PYRO, '2026-12-10T21:00', 82_700, { matched: false }),
  result(PYRO, '2026-12-17T21:10', 91_330),
  result(PYRO, '2026-12-22T18:19', 99_870),
])

/** Nothing shared: both switches off, as the app starts. */
const NOT_SHARED = { state: 'off', friends: false, everyone: false, refused: [] } as const

export const RESULTS: Results = { enabled: true, hotkey: 'Ctrl+Alt+R', hotkey_state: 'held', teams: [pyro, hydro, electro], sharing: { ...NOT_SHARED, refused: [] } }

export const NO_RESULTS: Results = { enabled: false, hotkey: 'Ctrl+Alt+R', hotkey_state: 'none', teams: [], sharing: { ...NOT_SHARED, refused: [] } }
