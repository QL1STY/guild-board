/**
 * Settings' Phone group (the phone app's design, sections 5 and 6): the switch, the QR code that connects a phone, the phones
 * and the last copy. The group is there only where the core says `shown`. The code of a QR holds the copy's key: it is held in
 * this group's state alone, and only while it is on the screen.
 */

import { useEffect, useRef, useState } from 'react'
import { api, messageOf } from '../api.ts'
import { localTime } from '../format.ts'
import { type Live, useModel, useTick } from '../live.ts'
import { makeCode } from '../scan/make.ts'
import type { PhoneCode, PhoneView } from '../types.ts'
import { Switch } from '../ui/Switch.tsx'
import {
  CODE_TOO_OLD, codeLine, DISCONNECT_NOTE, lastCopyLine, newPhone, PHONE_CONNECTED, PHONE_SENDS, phoneLine, phoneSeen,
  squaresPath, TAKE_QUESTION,
} from './phoneview.ts'
import { Group, Notice, Row } from './SettingsParts.tsx'

/** How often the phones are read while a code is on the screen. */
const POLL_MS = 2000
/** The white border a reader needs around a code, in squares. */
const QUIET = 4

/** Dark on white in every theme, as cameras read it best. */
function QrCode({ text }: { text: string }) {
  const squares = makeCode(text)
  const side = squares.length + 2 * QUIET
  return (
    <svg
      className="set-qr"
      role="img"
      aria-label="QR code that connects a phone"
      viewBox={`${-QUIET} ${-QUIET} ${side} ${side}`}
      shapeRendering="crispEdges"
    >
      <rect x={-QUIET} y={-QUIET} width={side} height={side} fill="#fff" />
      <path d={squaresPath(squares)} fill="#000" />
    </svg>
  )
}

type Asking = { kind: 'take' } | { kind: 'forget'; id: string; name: string }

export function PhoneGroup({ live }: { live: Live }) {
  const [reads, setReads] = useState(0)
  const { data: view } = useModel<PhoneView>('/api/phone', live.version + reads)
  const [code, setCode] = useState<PhoneCode | null>(null)
  const [asking, setAsking] = useState<Asking | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  useTick(1000) // the minutes a code is good for

  const waiting = code !== null
  useEffect(() => {
    if (!waiting) return
    const poll = window.setInterval(() => setReads((count) => count + 1), POLL_MS)
    return () => {
      window.clearInterval(poll)
    }
  }, [waiting])

  // A phone that connected ends the code, and so do its time and a Phone that is no longer on.
  if (code !== null && view !== null) {
    const connected = newPhone(code.phones, view)
    const late = live.now().getTime() >= Date.parse(code.until)
    if (connected !== undefined || late || view.state !== 'on') {
      setCode(null)
      setNotice(connected !== undefined ? `${PHONE_CONNECTED}: ${connected.name}` : late ? CODE_TOO_OLD : null)
    }
  }

  // Leaving the page with a code on the screen ends it, as Close does. A code whose answer comes after that is ended as it comes.
  const onScreen = useRef(false)
  const left = useRef(false)
  useEffect(() => {
    onScreen.current = waiting
  }, [waiting])
  useEffect(() => {
    left.current = false
    return () => {
      left.current = true
      if (onScreen.current) void api.post('/api/phone/stop').catch(() => {})
    }
  }, [])

  if (view === null || !view.shown) return null

  const act = async (action: () => Promise<void>) => {
    if (busy) return
    setBusy(true)
    setAsking(null)
    setNotice(null)
    try {
      await action()
    } catch (error) {
      setNotice(messageOf(error))
    }
    setBusy(false)
    setReads((count) => count + 1)
  }
  const turnOn = (take: boolean) =>
    act(async () => {
      const after = await api.post<PhoneView>('/api/phone/on', { take })
      if (!take && after.elsewhere && after.state !== 'on') setAsking({ kind: 'take' })
    })
  const on = view.state === 'on' || view.state === 'paused'
  const press = () => {
    if (view.state === 'signed_out') return
    if (on) void act(async () => void (await api.post('/api/phone/off')))
    else if (view.elsewhere) setAsking({ kind: 'take' })
    else void turnOn(false)
  }
  const connect = () =>
    act(async () => {
      const made = await api.post<PhoneCode>('/api/phone/connect')
      if (left.current) {
        await api.post('/api/phone/stop')
        return
      }
      setCode(made)
    })
  // Never through `act`: a code that went from the screen must end on the server too, whatever else is waiting for its answer. The core
  // tries again by itself where the server cannot be reached.
  const close = () => {
    setCode(null)
    void api.post('/api/phone/stop').catch((error: unknown) => setNotice(messageOf(error)))
  }
  const line = phoneLine(view)
  const unavailable = busy || undefined

  return (
    <Group name="Phone" sign="phone">
      <Row name="Show on your phone" sentence={PHONE_SENDS}>
        <Switch on={on} label="Phone" className="set-switch" onPress={press} />
      </Row>
      {line !== null && <p className="set-aside">{line}</p>}
      {asking?.kind === 'take' && (
        <div className="set-more" role="alertdialog" aria-label="Confirm moving Phone to this PC">
          <p>{TAKE_QUESTION}</p>
          <div className="set-actions">
            <button type="button" className="gb-btn" onClick={() => void turnOn(true)}>
              Use this PC
            </button>
            <button type="button" className="gb-btn quiet" onClick={() => setAsking(null)}>
              Cancel
            </button>
          </div>
        </div>
      )}
      {on && (
        <>
          {view.phones.map((phone) => (
            <Row key={phone.id} name={phone.name} sentence={phoneSeen(phone, localTime)}>
              <button
                type="button"
                className="gb-btn quiet"
                aria-disabled={unavailable}
                onClick={() => setAsking({ kind: 'forget', id: phone.id, name: phone.name })}
              >
                Disconnect
              </button>
            </Row>
          ))}
          {asking?.kind === 'forget' && (
            <div className="set-more" role="alertdialog" aria-label="Confirm disconnecting a phone">
              <p>
                Disconnect {asking.name}? {DISCONNECT_NOTE}
              </p>
              <div className="set-actions">
                <button
                  type="button"
                  className="gb-btn"
                  onClick={() => void act(async () => void (await api.post('/api/phone/forget', { id: asking.id })))}
                >
                  Disconnect
                </button>
                <button type="button" className="gb-btn quiet" onClick={() => setAsking(null)}>
                  Cancel
                </button>
              </div>
            </div>
          )}
          {code !== null ? (
            <div className="set-more set-code" role="group" aria-label="Connect a phone">
              <QrCode text={code.code} />
              <p>Scan it with Guild Board on your phone.</p>
              <p className="set-aside">{codeLine(code.until, live.now())}</p>
              <div className="set-actions">
                <button type="button" className="gb-btn quiet" onClick={close}>
                  Close
                </button>
              </div>
            </div>
          ) : (
            view.state === 'on' && (
              <div className="set-actions set-connect">
                <button type="button" className="gb-btn" aria-disabled={unavailable} onClick={() => void connect()}>
                  Connect a phone
                </button>
              </div>
            )
          )}
          <p className="set-aside set-last">{lastCopyLine(view, localTime)}</p>
        </>
      )}
      <Notice text={notice ?? view.message} />
    </Group>
  )
}
