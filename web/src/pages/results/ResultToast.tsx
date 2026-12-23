import '../../styles/results.css'
import { num } from '../../format.ts'
import type { TeamCharacter } from '../../resultstypes.ts'
import { Sign } from '../../ui/Sign.tsx'
import { Faces } from './Faces.tsx'
import type { Said } from './resultsview.ts'

/**
 * What became of a reading (contract R6, the mockup's card): over the game in the overlay, and on the page after a
 * screenshot was added. `keys` names the key that was pressed; `onClose` gives the card a button that closes it.
 */
export function ResultToast({ said, team, keys, onClose }: { said: Said; team: readonly TeamCharacter[]; keys?: string; onClose?: () => void }) {
  return (
    <div className="gb-panel rs-toast" data-testid="results-said">
      <div className="rs-toast-head">
        <span aria-hidden="true">✦</span>
        {said.title}
        {keys !== undefined && <small>{keys}</small>}
        {onClose !== undefined && (
          <button type="button" className="rs-close" aria-label="Close" onClick={onClose}>
            <Sign name="cross" />
          </button>
        )}
      </div>
      {said.dps !== null && (
        <div className="rs-toast-main">
          <div className="rs-amt">
            {num(said.dps)}
            <small>DPS</small>
          </div>
          {team.length > 0 && <Faces team={team} size="46px" />}
        </div>
      )}
      <p>{said.text}</p>
    </div>
  )
}

/** The characters of a reading, in its order, as the results know them. */
export function facesOf(ids: readonly number[], teams: readonly { characters: TeamCharacter[] }[]): TeamCharacter[] {
  const known = teams.flatMap((team) => team.characters)
  return ids.map((id) => known.find((one) => one.id === id)).filter((one) => one !== undefined)
}
