import { dayMonth, num } from '../../format.ts'
import type { RankRow, RankScope, TeamCharacter } from '../../resultstypes.ts'
import { Face } from './Faces.tsx'
import { buildMark, tableOf } from './rankview.ts'

/**
 * Who has the team, each with their best. A row is keyed by where it stands: another team or filter changes what the rows
 * say, and a row is made only where there are more of them than before.
 */
export function Players({
  team,
  rows,
  players,
  scope,
  matched,
  full,
  onFull,
}: {
  team: readonly TeamCharacter[]
  rows: readonly RankRow[]
  players: number
  scope: RankScope
  /** The ranking is of the results whose stats match alone. */
  matched: boolean
  full: boolean
  onFull: () => void
}) {
  const table = tableOf(rows, players, full)
  const top = rows[0]?.dps ?? 1
  return (
    <section className="gb-panel rs-card rs-players" data-testid="results-players">
      <h2 className="gb-section-h">Players with this team</h2>
      <p className="rs-sub">
        {matched
          ? 'Each player’s best, among results whose stats match alone.'
          : 'Each player’s best. Extra copies are constellations and refinements of 5★ characters and weapons beyond the first.'}
      </p>
      <div className="rs-scroll">
        <table className="rs-pt">
          <thead>
            <tr>
              <th aria-label="Place" />
              <th>Player</th>
              <th className="r">DPS</th>
              <th aria-hidden="true" />
              <th>Constellations</th>
              <th className="r">Extra copies</th>
              <th>Build</th>
              <th className="r">Tested</th>
            </tr>
          </thead>
          <tbody>
            {table.rows.map((row, index) =>
              row === null ? (
                <tr key={index} className="gap">
                  <td colSpan={8}>···</td>
                </tr>
              ) : (
                <tr key={index} className={row.mine ? 'me' : undefined}>
                  <td className={row.place === 1 ? 'rs-rank top' : 'rs-rank'}>{num(row.place)}</td>
                  <td>
                    <span className="rs-nm">
                      <b title={row.mine ? undefined : `${row.name} #${row.tag}`}>{row.mine ? 'You' : row.name}</b>
                      {!row.mine && <small>#{row.tag}</small>}
                    </span>
                  </td>
                  <td className="r">
                    <b>{num(row.dps)}</b>
                  </td>
                  <td className="rs-barcell">
                    <div className="rs-bar">
                      <i style={{ width: `${Math.min(100, (100 * row.dps) / top)}%` }} />
                    </div>
                  </td>
                  <td>
                    <div className="rs-cs">
                      {team.map((who, place) => {
                        const had = row.characters.find((one) => one.id === who.id)
                        return (
                          <span key={place} className={had?.constellation ? undefined : 'c0'}>
                            <Face who={who} size="26px" />
                            {had === undefined ? '' : `C${had.constellation}`}
                          </span>
                        )
                      })}
                    </div>
                  </td>
                  <td className="r">{row.extra > 0 ? `+${row.extra}` : '0'}</td>
                  <td>
                    {buildMark(row, scope).map((mark, place) => (
                      <span key={place} className={mark.ok ? 'rs-mk ok' : 'rs-mk'} title={mark.title}>
                        {mark.text}
                      </span>
                    ))}
                  </td>
                  <td className="r rs-when">{row.day === null ? '' : dayMonth(row.day)}</td>
                </tr>
              ),
            )}
          </tbody>
        </table>
      </div>
      {table.more !== null && (
        <button type="button" className="gb-btn quiet rs-more" onClick={onFull}>
          {table.more}
        </button>
      )}
    </section>
  )
}
