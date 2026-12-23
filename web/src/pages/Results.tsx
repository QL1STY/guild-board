import { useCallback, useState } from 'react'
import '../styles/results.css'
import { Frame } from '../frame/Frame.tsx'
import { type Live, useModel } from '../live.ts'
import type { Results as ResultsModel } from '../resultstypes.ts'
import { hashOf } from '../route.ts'
import { Segmented } from '../ui/Segmented.tsx'
import { usePictures } from './results/AddPicture.tsx'
import { MyTests } from './results/MyTests.tsx'
import { type Copies, Ranking, type Scope } from './results/Ranking.tsx'
import { isoDay } from './results/resultsview.ts'
import { Summary } from './results/Summary.tsx'

type View = 'rank' | 'team' | 'sum'
const VIEWS: readonly { value: View; label: string }[] = [
  { value: 'rank', label: 'Ranking' },
  { value: 'team', label: 'My tests' },
  { value: 'sum', label: 'Summary' },
]

/** Before the first result: how one comes to be here. */
function First({ model }: { model: ResultsModel }) {
  return (
    <section className="gb-panel rs-card rs-first" data-testid="results-first">
      <h2 className="gb-section-h">No results yet</h2>
      <ol>
        <li>
          {model.enabled ? (
            'Read results from the screen is on.'
          ) : (
            <>
              Turn on Read results from the screen in <a href={hashOf('settings')}>Settings</a>.
            </>
          )}
        </li>
        <li>
          Finish a test in Perygeum DPS Lab, a Wonderland map (Stage GUID 29093341033, on the Europe server), and open Report.
        </li>
        <li>Press {model.hotkey}. The result shows here.</li>
      </ol>
      {model.enabled && model.hotkey_state === 'taken' && (
        <p className="rs-error">
          Another program uses {model.hotkey}. Choose another key in <a href={hashOf('settings')}>Settings</a>.
        </p>
      )}
      <p className="rs-note">
        Or add a screenshot of the Report page: paste it here, drop it on this page, or use Add a screenshot.
      </p>
    </section>
  )
}

/**
 * The Results page (the plan of the Results page, part 1; the accepted mockup results.html): the player's own DPS tests
 * from the map, ranked, by team and by month, and beside
 * them the rankings of friends and everyone (part 2). A choice of team, filter or month changes what the cards say, never the
 * cards: once the player has chosen anything (`chosen`), a card that is new to the page comes in without the settle of
 * Anastasya's themes (results.css).
 */
export function Results({ live }: { live: Live }) {
  const [added, setAdded] = useState(0)
  const reread = useCallback(() => setAdded((count) => count + 1), [])
  const { data, error } = useModel<ResultsModel>('/api/results', live.version + added)
  const [view, setView] = useState<View>('rank')
  const [pick, setPick] = useState<string | null>(null)
  const [copies, setCopies] = useState<Copies>('99')
  const [find, setFind] = useState('')
  const [scope, setScope] = useState<Scope>('own')
  const [matched, setMatched] = useState(false)
  const [retried, setRetried] = useState(0)
  const [month, setMonth] = useState<string | null>(null)
  const [chosen, setChosen] = useState(false)
  const pictures = usePictures(reread)
  const today = isoDay(live.now())
  const choose = <T,>(set: (value: T) => void) => (value: T) => {
    setChosen(true)
    set(value)
  }
  const teams = data?.teams ?? []
  return (
    <Frame
      page="results"
      live={live}
      beside={<Segmented label="View" options={VIEWS} value={view} onChange={choose(setView)} />}
      controls={pictures.button}
    >
      <div className={chosen ? 'rs chosen' : 'rs'}>
        {data === null ? (
          <div className="gb-panel gb-empty">{error ?? 'Reading your results…'}</div>
        ) : data.teams.length === 0 && data.sharing?.state !== 'on' ? (
          <First model={data} />
        ) : view === 'rank' ? (
          <Ranking
            teams={teams}
            scope={scope}
            matched={matched}
            version={live.version + live.onlineVersion + added + retried}
            sharing={data.sharing}
            onScope={choose(setScope)}
            onMatched={choose(setMatched)}
            onShare={async (whose) => {
              await live.saveSettings(whose === 'friends' ? { results_share_friends: true } : { results_share_everyone: true })
              setRetried((count) => count + 1)
            }}
            onRetry={() => setRetried((count) => count + 1)}
            pick={pick}
            copies={copies}
            find={find}
            onPick={choose(setPick)}
            onCopies={choose(setCopies)}
            onFind={choose(setFind)}
            onOpen={(team) => {
              choose(setPick)(team)
              setView('team')
            }}
          />
        ) : view === 'team' ? (
          <MyTests teams={teams} pick={pick} today={today} refused={data.sharing?.refused} onPick={choose(setPick)} onChanged={reread} />
        ) : (
          <Summary teams={teams} month={month} today={today} onMonth={choose(setMonth)} />
        )}
        {pictures.card(teams)}
      </div>
    </Frame>
  )
}
