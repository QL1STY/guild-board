import { useState } from 'react'
import { num } from '../format.ts'
import { timeLeft } from '../pages/timersview.ts'
import type { BoardModel, CheckInModel, EndgameResetsModel, NextUpModel } from '../types.ts'
import { Gem, Icon, Odo, Ring } from './bits.tsx'
import { answer, picture } from './deps.ts'
import {
  checkinLine, commissionsTile, expeditionTile, headerDate, isOldReading, nextUpList, offlineLine, realmTile, resetRows, resinView,
  transformerTile, when, type Notes,
} from './todayview.ts'

/** What Today shows from the status part; an older or newer PC may leave any of it out. */
export type PhoneStatus = {
  last_ok_at?: string | null
  savings?: { primogems: number; fates: number; pulls: number } | null
  theme?: string
}

type Props = {
  now: Date
  age: number | null
  offline: boolean
  update: boolean
  onSync: () => void
  onCheck: () => void
}

/** The game's picture of the primogem where the copy names it and it loads; the drawn sign otherwise. */
function Primogem() {
  const [failed, setFailed] = useState(false)
  const address = picture('/api/icon/static.primogem')
  return (
    <span className="gem-box" data-gem>
      {address !== null && !failed ? <img src={address} alt="" width={23} height={23} onError={() => setFailed(true)} /> : <Gem size={23} />}
    </span>
  )
}

function Tiles({ notes, now }: { notes: Notes; now: Date }) {
  const expeditions = expeditionTile(notes, now)
  const commissions = commissionsTile(notes, now)
  const realm = realmTile(notes, now)
  const transformer = transformerTile(notes, now)
  return (
    <div className="tiles" data-in>
      <div className="tile card" data-testid="expeditions">
        <span className="tl">Expeditions</span>
        <div className="exp">
          {expeditions.slots.map((slot, i) => (
            <Ring key={i} size={25} stroke={3.2} frac={slot === 'back' ? 1 : 0} done={slot === 'back'} />
          ))}
        </div>
        <b className="tv">{expeditions.title}</b>
        {expeditions.sub !== null && <span className="ts">{expeditions.sub}</span>}
      </div>
      <div className="tile card" data-testid="commissions">
        <span className="tl">Commissions</span>
        <b className="tv">{commissions.title}</b>
        {commissions.done ? (
          <span className="seal"><Icon name="check" />Done today</span>
        ) : (
          commissions.sub !== null && <span className="ts">{commissions.sub}</span>
        )}
      </div>
      <div className="tile card" data-testid="realm">
        <span className="tl">Realm currency</span>
        <b className="tv">{realm.title}</b>
        <div className="bar"><i data-bar style={{ transform: `scaleX(${realm.share})` }} /></div>
        {realm.sub !== null && <span className="ts">{realm.sub}</span>}
      </div>
      <div className="tile card" data-testid="transformer">
        <span className="tl">Transformer</span>
        <b className="tv">{transformer.title}</b>
        {transformer.sub !== null && <span className="ts">{transformer.sub}</span>}
      </div>
    </div>
  )
}

export default function Today({ now, age, offline, update, onSync, onCheck }: Props) {
  const status = answer<PhoneStatus>('/api/phone/status', now)
  const board = answer<BoardModel>('/api/board', now)
  const nextUp = answer<NextUpModel>('/api/next-up', now)
  const notes = (board?.notes ?? null) as Notes | null
  const resin = notes === null ? null : resinView(notes, now)
  const next = nextUp?.items ? nextUpList(nextUp, now) : null
  const resets = nextUp?.items ? resetRows(nextUp, answer<EndgameResetsModel>('/api/endgame-resets', now), now) : []
  const checkin = checkinLine(answer<CheckInModel>('/api/checkin', now))
  const savings = status?.savings ?? null
  const old = isOldReading(status?.last_ok_at ?? null, age, now)

  return (
    <>
      <div className="hd" data-in>
        <div><small>{headerDate(now)}</small><h1>Today</h1></div>
        <div className="hd-r">
          {savings !== null && (
            <div className="primo">
              <span className="primo-n"><Primogem /><Odo value={savings.primogems} /></span>
              <small>{num(savings.pulls)} pulls saved</small>
            </div>
          )}
          <button className={old ? 'syncb old' : 'syncb'} onClick={onSync} aria-label={old ? 'Last sync, this copy is old' : 'Last sync'}>
            <span className="syncb-face"><Icon name="turn" /></span><i />
          </button>
        </div>
      </div>
      {update && <p className="note" data-testid="update">Update Guild Board on this phone.</p>}
      {offline && age !== null && <p className="note" data-testid="offline">{offlineLine(new Date(now.getTime() - age), now)}</p>}
      {status === null && update ? null : status === null ? (
        <div className="card empty" data-in>
          <p>{offline ? 'The online server cannot be reached. Nothing is on this phone yet.' : 'Your PC has not sent anything yet. Leave Guild Board running.'}</p>
          <button className="btn" onClick={onCheck}>Check for a newer copy</button>
        </div>
      ) : (
        <>
          {resin !== null && (
            <section className="resin" data-in data-testid="resin">
              <div className="rr" data-pop>
                <Ring size={224} stroke={13} frac={resin.value / resin.max} />
                <div className="mid"><span className="k">Resin</span><Odo value={resin.value} className="big" /><span className="of">of {num(resin.max)}</span></div>
              </div>
              <p className="when">
                {resin.full ? (
                  <b>Full</b>
                ) : (
                  resin.fullAt !== null && <>Full at <b>{when(resin.fullAt, now)}</b>, {timeLeft((Date.parse(resin.fullAt) - now.getTime()) / 1000)}</>
                )}
              </p>
            </section>
          )}
          {notes !== null && <Tiles notes={notes} now={now} />}
          {next !== null && (next.rows.length > 0 || checkin !== null) && (
            <>
              <h2 className="sh" data-in>Next up {next.meta !== null && <em>{next.meta}</em>}</h2>
              <div className="rows card" data-in data-testid="next-up">
                {next.rows.map((row) => (
                  <div className="row" key={row.key}>
                    {row.ready ? <span className="okdot"><Icon name="check" /></span> : <Ring size={26} stroke={3.2} frac={row.progress ?? 0} />}
                    <div><b>{row.name}</b><small>{row.sub}</small></div>
                    <span className={row.ready ? 'r good' : 'r'}>{row.right}</span>
                  </div>
                ))}
                {checkin !== null && <p className="row quiet-row">{checkin}</p>}
              </div>
            </>
          )}
          {resets.length > 0 && (
            <>
              <h2 className="sh" data-in>Resets and banners</h2>
              <div className="rows card" data-in data-testid="resets">
                {resets.map((row) => (
                  <div className="row two" key={row.key}>
                    <div><b>{row.name}</b><small>{row.sub}</small></div>
                    <span className="r">{row.right}</span>
                  </div>
                ))}
              </div>
            </>
          )}
        </>
      )}
    </>
  )
}
