import { useEffect, useState } from 'react'
import { api, messageOf } from '../../api.ts'
import type { RankingAnswer, RankScope, RankState, RankTeam, RankTeamAnswer } from '../../resultstypes.ts'
import type { Filters } from './rankview.ts'

type Answer<T> = { path: string; data: T | null; error: string | null }

/**
 * The newest answer to `path`, with the path it answers. The one before stays until it comes. A read that a later one took
 * the place of is called off and never shown, so a slow old answer cannot come over a newer one.
 */
function useAnswer<T>(path: string | null, version: number): Answer<T> | null {
  const [answer, setAnswer] = useState<Answer<T> | null>(null)
  useEffect(() => {
    if (path === null) return
    let current = true
    const reading = new AbortController()
    api.get<T>(path, { signal: reading.signal }).then(
      (data) => {
        if (current) setAnswer({ path, data, error: null })
      },
      (failure: unknown) => {
        if (current) setAnswer({ path, data: null, error: messageOf(failure) })
      },
    )
    return () => {
      current = false
      reading.abort()
    }
  }, [path, version])
  return answer
}

/** A ranking as it is on the page: whose, under which filter, its teams and the chosen team's players. */
export type Shown = {
  scope: RankScope
  max: number | null
  matched: boolean
  state: RankState
  /** Why the core could not answer, where it could not. */
  error: string | null
  teams: RankTeam[]
  /** The chosen team's answer, or null where there is no team to show. */
  detail: RankTeamAnswer | null
  from: readonly [Answer<RankingAnswer>, Answer<RankTeamAnswer> | null]
}

export const matching = <T extends { characters: readonly { name: string }[] }>(teams: readonly T[], find: string): T[] => {
  const wanted = find.trim().toLowerCase()
  return wanted === '' ? [...teams] : teams.filter((team) => team.characters.some((one) => one.name.toLowerCase().includes(wanted)))
}

/**
 * Reads the chosen ranking and its chosen team. `shown` is the last ranking both answers were there for: it stays on the
 * page, unchanged, while the next is read (`reading`), and only a whole one takes its place. It is null for one's own
 * teams (`scope` null), which the page works out itself.
 */
export function useRanking(scope: RankScope | null, { max, matched }: Filters, pick: string | null, find: string, version: number) {
  const [shown, setShown] = useState<Shown | null>(null)
  const asked = `max=${max ?? ''}${matched ? '&matched=1' : ''}`
  const listPath = scope === null ? null : `/api/results/ranking?scope=${scope}&${asked}`
  const list = useAnswer<RankingAnswer>(listPath, version)
  const here = list !== null && list.path === listPath ? list : null
  const teams = here?.data?.state === 'ok' ? here.data.teams : []
  const found = matching(teams, find)
  const chosen = found.find((team) => team.team === pick) ?? found[0]
  const teamPath = chosen === undefined ? null : `/api/results/ranking/team?scope=${scope}&team=${encodeURIComponent(chosen.team)}&${asked}`
  const team = useAnswer<RankTeamAnswer>(teamPath, version)
  const detail = team !== null && team.path === teamPath ? team : null
  const ready = here !== null && (teamPath === null || detail !== null)
  if (scope === null) {
    if (shown !== null) setShown(null)
  } else if (ready && (shown === null || shown.from[0] !== here || shown.from[1] !== detail)) {
    const failed = here.error ?? detail?.error ?? null
    const state = failed !== null ? 'offline' : here.data!.state !== 'ok' ? here.data!.state : (detail?.data?.state ?? 'ok')
    setShown({ scope, max, matched, state, error: failed, teams, detail: state === 'ok' ? (detail?.data ?? null) : null, from: [here, detail] })
  }
  return { shown: scope === null ? null : shown, reading: scope !== null && !ready }
}
