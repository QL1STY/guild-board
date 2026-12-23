import { type ReactNode, useState } from 'react'
import { messageOf } from '../../api.ts'
import { num, plural } from '../../format.ts'
import type { RankScope, ResultTeam, Sharing, TeamCharacter } from '../../resultstypes.ts'
import { hashOf } from '../../route.ts'
import { Segmented } from '../../ui/Segmented.tsx'
import { Switch } from '../../ui/Switch.tsx'
import { Faces } from './Faces.tsx'
import { Players } from './Players.tsx'
import { leadOf, missingCheck, SHARE_WORDS, withExtra } from './rankview.ts'
import { builtIn, ranking } from './resultsview.ts'
import { Swarm } from './Swarm.tsx'
import { matching, type Shown, useRanking } from './useRanking.ts'
import { type Built, Who } from './Who.tsx'

export type Scope = 'own' | RankScope
const SCOPES: readonly { value: Scope; label: string }[] = [
  { value: 'own', label: 'My teams' },
  { value: 'friends', label: 'Friends' },
  { value: 'everyone', label: 'Everyone' },
]

export type Copies = '99' | '0' | '3' | '8'
const COPIES: readonly { value: Copies; label: string }[] = [
  { value: '99', label: 'Any' },
  { value: '0', label: 'None' },
  { value: '3', label: 'Up to 3' },
  { value: '8', label: 'Up to 8' },
]

const TITLES: Record<Scope, string> = { own: 'Your teams', friends: 'Teams among friends', everyone: 'Teams' }
const READING: Record<RankScope, string> = { friends: 'Reading the Friends ranking…', everyone: 'Reading the Everyone ranking…' }

type TeamLine = { team: string; characters: readonly TeamCharacter[]; dps: number; under: string }
type Hero = { label: string; dps: number; said: ReactNode; team: readonly TeamCharacter[]; built: (id: number) => Built }

/** What stands where the chosen team would, when there is no ranking to show. */
function Without({ shown, onShare, onRetry }: { shown: Shown; onShare: (scope: RankScope) => Promise<void>; onRetry: () => void }) {
  const [refused, setRefused] = useState<string | null>(null)
  if (shown.state === 'signed_out') {
    return (
      <div className="rs-state">
        <p>
          Sign in to see the rankings, under Online in <a href={hashOf('settings')}>Settings</a>.
        </p>
      </div>
    )
  }
  if (shown.state === 'not_sharing') {
    const share = () => {
      setRefused(null)
      onShare(shown.scope).catch((failure: unknown) => setRefused(messageOf(failure)))
    }
    return (
      <div className="rs-state">
        <p>A ranking is read by those who share in it.</p>
        <p className="rs-note">{SHARE_WORDS[shown.scope]}</p>
        <button type="button" className="gb-btn" onClick={share}>
          {shown.scope === 'friends' ? 'Share with friends' : 'Share with everyone'}
        </button>
        {refused !== null && (
          <p className="rs-error" role="alert">
            {refused}
          </p>
        )}
      </div>
    )
  }
  if (shown.state === 'offline') {
    return (
      <div className="rs-state">
        <p>{shown.error ?? 'The server could not be reached.'}</p>
        <button type="button" className="gb-btn quiet" onClick={onRetry}>
          Try again
        </button>
      </div>
    )
  }
  return (
    <div className="rs-state">
      <p>
        {shown.teams.length > 0 || shown.max !== null || shown.matched
          ? 'No result fits what is chosen.'
          : shown.scope === 'friends'
            ? 'Nobody yet. A friend’s result shows here once they share with friends.'
            : 'Nobody yet.'}
      </p>
    </div>
  )
}

/**
 * The ranking: the teams' list, the chosen team beside it and, among friends and everyone, its players. The two cards stay
 * whatever is chosen: a choice changes the numbers and the pictures in them, and no card is made again (the player's
 * wish). While another ranking is read the one on the page stays as it is, under its own names, and the row of choices
 * says that it is being read.
 */
export function Ranking({
  teams,
  scope,
  pick,
  copies,
  find,
  matched,
  version,
  sharing,
  onScope,
  onPick,
  onCopies,
  onFind,
  onMatched,
  onOpen,
  onShare,
  onRetry,
}: {
  teams: readonly ResultTeam[]
  scope: Scope
  pick: string | null
  copies: Copies
  find: string
  matched: boolean
  version: number
  sharing?: Sharing
  onScope: (scope: Scope) => void
  onPick: (team: string) => void
  onCopies: (copies: Copies) => void
  onFind: (find: string) => void
  onMatched: (matched: boolean) => void
  onOpen: (team: string) => void
  onShare: (scope: RankScope) => Promise<void>
  onRetry: () => void
}) {
  const max = copies === '99' ? null : Number(copies)
  const { shown, reading } = useRanking(scope === 'own' ? null : scope, { max, matched }, pick, find, version)
  const [full, setFull] = useState<string | null>(null) // the ranking and team whose table is shown whole

  let lines: TeamLine[]
  let chosen: string | undefined
  let hero: Hero | null = null
  if (shown === null) {
    const rows = ranking(teams, max, find)
    const current = rows.find((row) => row.team.team === pick) ?? rows[0]
    lines = rows.map((row) => ({ team: row.team.team, characters: row.team.characters, dps: row.best.dps, under: plural(row.team.tests.length, 'test') }))
    chosen = current?.team.team
    if (current !== undefined) {
      hero = {
        label: 'Your best',
        dps: current.best.dps,
        team: current.team.characters,
        built: builtIn(current.best),
        said: (
          <>
            {max === null ? 'Your record with this team' : `Your best with this team${withExtra(max)}`}, from {plural(current.team.tests.length, 'test')}.{' '}
            <button type="button" className="rs-link" onClick={() => onOpen(current.team.team)}>
              Open the team
            </button>
          </>
        ),
      }
    }
  } else {
    const found = matching(shown.teams, find)
    lines = found.map((team) => ({ team: team.team, characters: team.characters, dps: team.best.dps, under: team.best.mine ? 'by you' : team.best.name }))
    const picked = found.find((team) => team.team === pick) ?? found[0]
    chosen = picked?.team
    const detail = shown.detail
    const team = shown.teams.find((one) => one.team === detail?.team)
    if (detail !== null && team !== undefined && found.length > 0) {
      const own = teams.find((one) => one.team === detail.team)
      const asked = sharing?.everyone === true && own !== undefined && !sharing.refused.some((one) => one.id === own.best)
      const lead = leadOf(detail, shown.scope, shown, asked ? missingCheck(own, sharing.unchecked ?? []) : null)
      const row = lead.row
      if (row !== null) {
        hero = {
          label: lead.label,
          dps: row.dps,
          team: team.characters,
          built: (id) => row.characters.find((one) => one.id === id) ?? null,
          said: (
            <>
              {lead.rank !== null && <b>{lead.rank}</b>}
              {lead.text}
            </>
          ),
        }
      }
    }
  }
  const detail = shown?.detail ?? null
  const players = detail !== null && hero !== null ? shown!.teams.find((one) => one.team === detail.team) : undefined
  const mine = detail?.rows.find((one) => one.mine)
  const key = `${shown?.scope}:${detail?.team}`
  return (
    <>
      <div className="rs-top">
        <Segmented label="Whose results" options={SCOPES} value={scope} onChange={onScope} />
        <div className="rs-filter">
          <span aria-hidden="true">Extra copies</span>
          <Segmented label="Extra copies" options={COPIES} value={copies} onChange={onCopies} />
        </div>
        {scope !== 'own' && (
          <Switch on={matched} onPress={() => onMatched(!matched)} className="rs-matched">
            Stats match only
          </Switch>
        )}
        <span className="rs-reading" role="status">
          {reading && scope !== 'own' ? READING[scope] : ''}
        </span>
        <input className="rs-find" type="search" placeholder="Find a character" aria-label="Find a character" value={find} onChange={(event) => onFind(event.target.value)} />
      </div>
      <div className={shown === null ? 'rs-grid' : 'rs-grid ranked'}>
        <section className="gb-panel rs-card rs-teams" data-testid="results-teams">
          <h2 className="gb-section-h">{TITLES[shown?.scope ?? 'own']}</h2>
          <p className="rs-sub">The best result of each, 60 s on one target</p>
          <div className="rs-list">
            {lines.map((line, index) => (
              <button key={index} type="button" className={line.team === chosen ? 'on' : undefined} aria-pressed={line.team === chosen} onClick={() => onPick(line.team)}>
                <span className={index === 0 ? 'rs-rank top' : 'rs-rank'}>{index + 1}</span>
                <Faces team={line.characters} />
                <span className="rs-d">
                  {num(line.dps)}
                  <small>{line.under}</small>
                </span>
              </button>
            ))}
            {lines.length === 0 && <p className="rs-sub">{shown === null || shown.teams.length > 0 || shown.max !== null || shown.matched ? 'No team fits.' : 'No team yet.'}</p>}
          </div>
        </section>
        <div className="rs-right">
          <section className="gb-panel rs-card rs-lead" data-testid="results-team">
            {hero === null ? (
              shown === null ? (
                <p className="rs-sub">No result that counts fits what is chosen.</p>
              ) : (
                <Without shown={shown} onShare={onShare} onRetry={onRetry} />
              )
            ) : (
              <div className="rs-hero">
                <div>
                  <span className="rs-lbl">{hero.label}</span>
                  <div className="rs-big">
                    {num(hero.dps)}
                    <small>DPS</small>
                  </div>
                  <p>{hero.said}</p>
                </div>
                <Who team={hero.team} built={hero.built} weapons />
              </div>
            )}
            {players !== undefined && detail !== null && detail.dots.length > 8 && (
              <Swarm dots={detail.dots} mine={mine === undefined || detail.my_place === null ? null : { place: detail.my_place, dps: mine.dps }} />
            )}
          </section>
          {players !== undefined && detail !== null && shown !== null && detail.rows.length > 0 && (
            <Players
              team={players.characters}
              rows={detail.rows}
              players={detail.players}
              scope={shown.scope}
              matched={shown.matched}
              full={full === key}
              onFull={() => setFull(full === key ? null : key)}
            />
          )}
        </div>
      </div>
    </>
  )
}
