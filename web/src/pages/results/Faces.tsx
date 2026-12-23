import '../characters/characters.css'
import '../characters/elements.css'
import type { TeamCharacter } from '../../resultstypes.ts'
import { Avatar } from '../characters/Avatar.tsx'

/** One face of a team, in her element's ring, with her name for the pointer. */
export function Face({ who, size }: { who: TeamCharacter; size: string }) {
  return (
    <span className="rs-face" title={who.name}>
      <Avatar src={who.icon} element={who.element} size={size} />
    </span>
  )
}

/**
 * A team's faces in a row, overlapping. The faces are keyed by their place: another team changes the pictures where
 * they stand, and no face is made again.
 */
export function Faces({ team, size = '40px' }: { team: readonly TeamCharacter[]; size?: string }) {
  return (
    <span className="rs-fs" role="img" aria-label={team.map((who) => who.name).join(', ')}>
      {team.map((who, index) => (
        <Face key={index} who={who} size={size} />
      ))}
    </span>
  )
}
