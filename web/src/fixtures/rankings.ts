/*
 * Made-up rankings for the tests and the pictures of the Results page (contract Q4): the teams of the fixture's results and
 * others of the same made-up roster, among two friends and among a few hundred players. No name and no number here is
 * anyone's.
 */

import type { RankCharacter, RankingAnswer, RankRow, RankScope, RankTeam, RankTeamAnswer, TeamCharacter } from '../resultstypes.ts'
import { RESULTS } from './results.ts'

const ROSTER: TeamCharacter[] = RESULTS.teams.flatMap((team) => team.characters)
const who = (name: string) => ROSTER.find((one) => one.name === name)!

const NAMES = ['Brindle', 'Corvid', 'Tamsin', 'Oakley', 'Vesper', 'Halcyon', 'Rowanne', 'Pike', 'Dunmore', 'Skylark', 'Fenwick', 'Marlow', 'Quince', 'Larkin', 'Sorrel', 'Thistle', 'Cobalt', 'Merrow', 'Ansel', 'Birchall']
const WEAPONS = ['Signature', 'Favonius', 'Sacrificial', 'Deathmatch', 'Wolf-Fang']

type Made = { names: string[]; top: number; players: number; mine: number | null }

/** The teams: the player's own three, with her best of each, and some she has not tested. */
const MADE: Made[] = [
  { names: ['Danica', 'Yae Miko', 'Odette', 'Anastasya'], top: 611_000, players: 212, mine: 346_910 },
  { names: ['Columbina', 'Ineffa', 'Sucrose', 'Flins'], top: 302_000, players: 1_204, mine: 118_600 },
  { names: ['Arlecchino', 'Durin', 'Fischl', 'Chevreuse'], top: 251_000, players: 86, mine: 99_870 },
  { names: ['Columbina', 'Yae Miko', 'Odette', 'Anastasya'], top: 548_000, players: 388, mine: null },
  { names: ['Arlecchino', 'Durin', 'Columbina', 'Chevreuse'], top: 472_000, players: 131, mine: null },
  { names: ['Flins', 'Ineffa', 'Columbina', 'Fischl'], top: 318_000, players: 44, mine: null },
]

const teamId = (team: Made) => team.names.map((name) => who(name).id).sort((a, b) => a - b).join('-')

/** A stream of numbers from 0 to 1, the same at every run. */
function chance(seed: number): () => number {
  let state = seed
  return () => (state = (state * 16807) % 2147483647) / 2147483647
}

type Entry = Omit<RankRow, 'place'>

function characters(team: Made, constellations: number[], weapon: (index: number) => string, damage: number): RankCharacter[] {
  return team.names.map((name, index) => {
    const one = who(name)
    return { ...one, damage: Math.round(damage / 4), constellation: constellations[index], weapon: { name: weapon(index), rarity: one.rarity, refinement: one.rarity === 5 ? 1 : 5 } }
  })
}

/** A team's players in a scope, the highest first. */
function entries(scope: RankScope, at: number, max: number | null, matched: boolean): Entry[] {
  const team = MADE[at]
  const rnd = chance(101 + at * 7)
  const count = scope === 'friends' ? (at === 2 || at === 5 ? 0 : 2) : team.players - (team.mine === null ? 0 : 1)
  const list: Entry[] = []
  for (let index = 0; index < count; index += 1) {
    const extra = Math.floor(rnd() * rnd() * 18)
    const strength = (0.45 + 0.4 * Math.min(1, extra / 17) + 0.15 * rnd()) * (scope === 'friends' ? 0.6 : 1)
    const dps = Math.round(team.top * strength) - index
    let left = extra
    const constellations = team.names.map((name) => {
      if (who(name).rarity !== 5) return 6
      const had = Math.min(left, 6, Math.floor(rnd() * 5))
      left -= had
      return had
    })
    list.push({
      name: NAMES[(index * 3 + at + (scope === 'friends' ? 1 : 0)) % NAMES.length],
      tag: String(1000 + Math.floor(rnd() * 9000)),
      mine: false,
      dps,
      day: `2026-12-${String(1 + Math.floor(rnd() * 22)).padStart(2, '0')}`,
      extra,
      matched: rnd() < 0.9 ? true : rnd() < 0.5 ? false : null,
      checked: scope === 'everyone' || rnd() < 0.4,
      characters: characters(team, constellations, () => WEAPONS[Math.floor(rnd() * WEAPONS.length)], dps * 60),
    })
  }
  const own = RESULTS.teams.find((one) => one.team === teamId(team))
  if (team.mine !== null && own !== undefined) {
    const best = own.tests.find((test) => test.id === own.best)!
    list.push({
      name: 'Traveler',
      tag: '0412',
      mine: true,
      dps: team.mine,
      day: best.day,
      extra: best.extra!,
      matched: true,
      checked: true,
      characters: best.characters.map((had) => ({ ...who(had.name), damage: had.damage, constellation: had.build!.constellation, weapon: had.build!.weapon })),
    })
  }
  return list.filter((one) => (max === null || one.extra <= max) && (!matched || one.matched === true)).sort((a, b) => b.dps - a.dps)
}

export function rankingAnswer(scope: RankScope, max: number | null, matched = false): RankingAnswer {
  const teams: RankTeam[] = []
  MADE.forEach((team, at) => {
    const list = entries(scope, at, max, matched)
    if (list.length === 0) return
    const mine = list.findIndex((one) => one.mine)
    teams.push({
      team: teamId(team),
      characters: team.names.map(who),
      players: list.length,
      best: { dps: list[0].dps, name: list[0].name, mine: list[0].mine },
      my_place: mine < 0 ? null : mine + 1,
      my_dps: mine < 0 ? null : list[mine].dps,
    })
  })
  return { state: 'ok', teams: teams.sort((a, b) => b.best.dps - a.best.dps) }
}

export function rankTeamAnswer(scope: RankScope, id: string, max: number | null, matched = false): RankTeamAnswer {
  const at = MADE.findIndex((team) => teamId(team) === id)
  const list = at < 0 ? [] : entries(scope, at, max, matched)
  const rows = list.map((one, index) => ({ ...one, place: index + 1 }))
  const mine = rows.findIndex((one) => one.mine)
  return {
    state: 'ok',
    team: id,
    players: list.length,
    my_place: mine < 0 ? null : mine + 1,
    rows: rows.filter((_, index) => index < 100 || (mine >= 0 && Math.abs(index - mine) <= 1)),
    dots: list.slice(0, 1_000).map((one) => [one.dps, one.extra]),
  }
}
