/* The scanner: the camera's picture inside four corners, which close on a code that connects. */
import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { Icon } from './bits.tsx'
import { openCamera } from './camera.ts'
import { findCode, pair, readCode, WrongCode } from './deps.ts'
import { anim, buzz, SP } from './motion.ts'

type Step =
  | { at: 'looking'; say: string | null }
  | { at: 'connecting' }
  | { at: 'connected' }
  | { at: 'failed'; say: string }
  | { at: 'no-camera' }

const READ_EVERY_MS = 200

/** The model, where the web view tells it (Chrome hides it behind "K"). */
function phoneName(): string {
  const model = /Android [^;)]*; ([^;)]+?)(?: Build[^;)]*)?[;)]/.exec(navigator.userAgent)?.[1]
  return model !== undefined && model !== 'K' ? model : 'Android phone'
}

export default function Scanner({ onClose, onConnected }: { onClose: () => void; onConnected: () => void }) {
  const [step, setStep] = useState<Step>({ at: 'looking', say: null })
  const [attempt, setAttempt] = useState(0)
  const screen = useRef<HTMLDivElement>(null)
  const video = useRef<HTMLVideoElement>(null)
  const connected = useRef(onConnected)
  connected.current = onConnected
  const [live, setLive] = useState(false) // the camera has given a picture
  const busy = useRef(false)
  busy.current = step.at === 'connecting' || step.at === 'connected'

  useLayoutEffect(() => {
    anim(screen.current, [{ opacity: 0, transform: 'translateY(24px)' }, { opacity: 1, transform: 'none' }], { duration: SP.duration, easing: SP.easing })
    buzz(6)
  }, [])

  useEffect(() => {
    let stream: MediaStream | null = null
    let timer = 0
    let over = false
    let paired = false
    const canvas = document.createElement('canvas')
    const stop = () => {
      window.clearTimeout(timer)
      stream?.getTracks().forEach((track) => track.stop())
      stream = null
    }

    // Told once, and also when the scanner was closed meanwhile: the code is used and the phone is connected.
    const done = () => {
      if (!paired) return
      paired = false
      connected.current()
    }

    const connect = async (key: Uint8Array, code: Uint8Array) => {
      setStep({ at: 'connecting' })
      try {
        await pair(key, code, phoneName())
      } catch (error) {
        if (!over) {
          setStep({
            at: 'failed',
            say: error instanceof WrongCode
              ? `${error.message} Press Connect a phone on your PC again.`
              : 'The online server cannot be reached. Try again.',
          })
        }
        return
      }
      paired = true
      if (over) {
        done()
        return
      }
      setStep({ at: 'connected' })
      buzz(18)
      timer = window.setTimeout(done, 950)
    }

    const look = () => {
      const source = video.current
      if (over || source === null) return
      if (source.videoWidth > 0) {
        canvas.width = source.videoWidth
        canvas.height = source.videoHeight
        const pen = canvas.getContext('2d', { willReadFrequently: true })
        if (pen !== null) {
          pen.drawImage(source, 0, 0)
          const text = findCode(pen.getImageData(0, 0, canvas.width, canvas.height))
          if (text !== null) {
            const read = readCode(text)
            if (read.kind === 'pair') {
              stop()
              void connect(read.key, read.code)
              return
            }
            const say = {
              result: 'This is a result from a map. This version cannot keep it yet.',
              newer: 'This code needs a newer Guild Board.',
              other: 'This is not a Guild Board code.',
            }[read.kind]
            setStep({ at: 'looking', say })
          }
        }
      }
      timer = window.setTimeout(look, READ_EVERY_MS)
    }

    const open = async () => {
      setStep({ at: 'looking', say: null })
      try {
        const got = await openCamera()
        if (over || video.current === null) {
          got.getTracks().forEach((track) => track.stop())
          return
        }
        stream = got
        video.current.srcObject = got
        await video.current.play()
        look()
      } catch {
        if (!over) setStep({ at: 'no-camera' })
      }
    }

    // The camera is let go while the app is hidden. A code that was read goes on: it works once, so it cannot be scanned again.
    const seen = () => {
      if (busy.current) return
      if (document.hidden) stop()
      else setAttempt((n) => n + 1)
    }
    document.addEventListener('visibilitychange', seen)
    void open()
    return () => {
      over = true
      stop()
      done()
      document.removeEventListener('visibilitychange', seen)
    }
  }, [attempt])

  const got = step.at === 'connecting' || step.at === 'connected'
  const title = {
    looking: 'Point the camera at the code',
    connecting: 'Connecting',
    connected: 'Connected',
    failed: 'Not connected',
    'no-camera': 'Guild Board may not use the camera',
  }[step.at]
  const text = step.at === 'looking' ? (step.say ?? 'The code is in Settings on your PC.')
    : step.at === 'connected' ? 'Reading the copy from your PC.'
      : step.at === 'failed' ? step.say
        : step.at === 'no-camera' ? "Allow it in the phone's settings: Apps, Guild Board, Permissions, Camera. Then try again."
          : ''

  return (
    <div ref={screen} className={got ? 'scan tk dark got' : 'scan tk dark'} data-theme="midnight" role="dialog" aria-modal="true" aria-label="Scan a code">
      <button className="x" onClick={onClose} aria-label="Close"><Icon name="back" /></button>
      <div className="eye">
        <u /><u /><u /><u />
        <video ref={video} className={live ? 'live' : ''} onPlaying={() => setLive(true)} muted playsInline />
      </div>
      <div>
        <h1>{title}</h1>
        <p role="status">{text}</p>
        {(step.at === 'failed' || step.at === 'no-camera') && <button className="btn" onClick={() => setAttempt((n) => n + 1)}>Try again</button>}
      </div>
    </div>
  )
}
