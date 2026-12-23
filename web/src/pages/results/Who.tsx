import type { ResultBuild, TeamCharacter } from '../../resultstypes.ts'
import { elementClass } from '../characters/elements.ts'
import { Face } from './Faces.tsx'
import { weaponLine } from './resultsview.ts'

/** A character's constellation and weapon as they were in a result, or null where HoYoLAB had nothing. */
export type Built = Pick<ResultBuild, 'constellation' | 'weapon'> | null

/**
 * The team as it was in a result: each face with the constellation it had, and, where asked, the name and the weapon.
 * `built` says what each of the team had in that result.
 */
export function Who({
  team,
  built,
  names = true,
  weapons = false,
  size = '84px',
  className = '',
}: {
  team: readonly TeamCharacter[]
  built: (id: number) => Built
  names?: boolean
  weapons?: boolean
  size?: string
  className?: string
}) {
  return (
    <div className={`rs-who ${className}`}>
      {team.map((who, index) => {
        const build = built(who.id)
        return (
          <div key={index} className={elementClass(who.element)}>
            <Face who={who} size={size} />
            <span className="rs-cn" hidden={build === null}>
              C{build?.constellation}
            </span>
            {names && <b>{who.name}</b>}
            {weapons && <small>{build === null ? 'Not on HoYoLAB' : weaponLine(build.weapon)}</small>}
          </div>
        )
      })}
    </div>
  )
}
