/* The frame: the first start, the two pages of stage 1, the dock, the sheet, the toast and the reading of the copy. */
import { useCallback, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { useTick } from '../live.ts'
import { DARK_THEME_NAMES, useTheme, type ThemeSetting } from '../theme.ts'
import { dayLine } from '../widgets/widgetview.ts'
import { Icon, Sheet } from './bits.tsx'
import Crystals from './Crystals.tsx'
import * as deps from './deps.ts'
import FirstStart from './FirstStart.tsx'
import More from './More.tsx'
import { onBack, wearBars } from './native.ts'
import { anim, buzz, enter, SP } from './motion.ts'
import Scanner from './Scanner.tsx'
import Shown from './Shown.tsx'
import { chooseTheme, chosenTheme, forgetTheme, takeTheme } from './themes.ts'
import Today, { type PhoneStatus } from './Today.tsx'
import { syncSheet } from './todayview.ts'

type Page = 'today' | 'more'
const PAGES = [{ key: 'today', name: 'Today', icon: 'star' }, { key: 'more', name: 'More', icon: 'more' }] as const

const SINCE = 'gb-phone-since'
/** Right after pairing the PC needs a moment to send the first copy. */
const FIRST_TRIES = 10
const FIRST_WAIT_MS = 3000
/** Back to the front after this long, the phone asks for a newer copy. */
const AWAY_MS = 60_000
const PTR_MS = 900

export default function Phone() {
  const [phase, setPhase] = useState<'boot' | 'first' | 'app'>('boot')
  const [page, setPage] = useState<Page>('today')
  const [scanning, setScanning] = useState(false)
  const [notice, setNotice] = useState<string | null>(null)
  const [result, setResult] = useState<deps.Refresh | null>(null)
  const [sheet, setSheet] = useState<'sync' | 'disconnect' | null>(null)
  const [toast, setToast] = useState<string | null>(null)
  const [spinning, setSpinning] = useState(false)
  const [small, setSmall] = useState(false)
  const [setting, setSetting] = useState<ThemeSetting>(() => chosenTheme() ?? 'system')
  const theme = useTheme(setting)
  useTick(1000)
  const now = deps.now()

  const pages = useRef<Record<Page, HTMLElement | null>>({ today: null, more: null })
  const seen = useRef(new Set<Page>())
  const asking = useRef(false)

  useLayoutEffect(() => {
    document.documentElement.classList.add('tk')
    document.documentElement.classList.toggle('dark', DARK_THEME_NAMES.includes(theme))
  }, [theme])
  useEffect(() => {
    const worn = getComputedStyle((scanning ? document.querySelector('.scan') : null) ?? document.documentElement)
    const [light, dark] = ['--page-light', '--page-dark'].map((name) => worn.getPropertyValue(name).trim())
    wearBars(scanning || DARK_THEME_NAMES.includes(theme), scanning ? dark : light, dark)
  }, [scanning, theme])

  const lost = useCallback((why: string | null) => {
    localStorage.removeItem(SINCE)
    setNotice(why)
    setResult(null)
    setSheet(null)
    setScanning(false)
    setPage('today')
    seen.current.clear()
    setPhase('first')
  }, [])

  const toastTimer = useRef(0)
  const say = useCallback((text: string) => {
    setToast(text)
    window.clearTimeout(toastTimer.current)
    toastTimer.current = window.setTimeout(() => setToast(null), 2600)
  }, [])

  /** Asks for a newer copy. `told` says the outcome, for a check the player asked for. */
  const check = useCallback(async (told: boolean): Promise<deps.Refresh | null> => {
    if (asking.current) return null
    asking.current = true
    setSheet(null)
    if (told) {
      setSpinning(true)
      buzz(12)
    }
    const started = Date.now()
    const got = await deps.refresh()
    if (told) await new Promise((done) => setTimeout(done, Math.max(0, PTR_MS - (Date.now() - started))))
    asking.current = false
    setSpinning(false)
    if (got === 'gone') {
      forgetTheme()
      lost('Your PC disconnected this phone. The copy on this phone was deleted.')
      return got
    }
    if (got === 'changed') return got
    setResult(got)
    if (got === 'new' && chosenTheme() === null) {
      const fromPc = takeTheme(deps.answer<PhoneStatus>('/api/phone/status', deps.now())?.theme)
      if (fromPc !== null) setSetting(fromPc)
    }
    if (told) {
      if (got === 'same') say('No newer copy.')
      else if (got === 'new') say('Up to date.')
      else if (got === 'offline') say('The online server cannot be reached.')
      else if (got === 'none') say('Your PC has not sent anything yet.')
    }
    return got
  }, [lost, say])

  useEffect(() => {
    let over = false
    void deps.start().catch(() => false).then((paired) => {
      if (over) return
      setPhase(paired ? 'app' : 'first')
      if (paired) void check(false)
    })
    return () => {
      over = true
    }
  }, [check])

  // Back to the front after a minute or more.
  useEffect(() => {
    if (phase !== 'app') return
    let left = 0
    const seenAgain = () => {
      if (document.hidden) left = Date.now()
      else if (left > 0 && Date.now() - left >= AWAY_MS) void check(false)
    }
    document.addEventListener('visibilitychange', seenAgain)
    return () => document.removeEventListener('visibilitychange', seenAgain)
  }, [phase, check])

  const leave = async () => {
    setSheet(null)
    try {
      await deps.disconnect()
    } catch {
      say('The online server cannot be reached. This phone stays connected.')
      return
    }
    forgetTheme()
    lost(null)
  }

  const connected = async () => {
    setScanning(false)
    setNotice(null)
    forgetTheme()
    localStorage.setItem(SINCE, dayLine(deps.now()))
    seen.current.clear()
    setPage('today')
    setPhase('app')
    for (let attempt = 0; attempt < FIRST_TRIES; attempt++) {
      const got = await check(false)
      if (got === 'new' || got === 'same' || got === 'gone' || got === 'update') return
      await new Promise((done) => setTimeout(done, FIRST_WAIT_MS))
    }
  }

  // One entrance the first time a page is seen with what it shows; later visits only slide.
  const hasCopy = phase === 'app' && deps.answer('/api/phone/status', now) !== null
  useLayoutEffect(() => {
    const el = pages.current[page]
    if (phase !== 'app' || el === null || seen.current.has(page) || (page === 'today' && !hasCopy)) return
    seen.current.add(page)
    enter(el, 80)
  }, [phase, page, hasCopy])

  const go = (next: Page) => {
    const el = pages.current[next]
    if (next === page) {
      el?.scrollTo({ top: 0, behavior: 'smooth' })
      return
    }
    const dir = next === 'more' ? 1 : -1
    setPage(next)
    setSmall(false)
    buzz(6)
    requestAnimationFrame(() => {
      el?.scrollTo({ top: 0 })
      if (seen.current.has(next)) anim(el, [{ opacity: 0, transform: `translateX(${28 * dir}px)` }, { opacity: 1, transform: 'none' }], { duration: SP.duration, easing: SP.easing })
    })
  }

  // The phone's back button: what is open closes, then Today, then the app is left as it is.
  const back = useRef<() => boolean>(() => false)
  back.current = () => {
    if (scanning) setScanning(false)
    else if (sheet !== null) setSheet(null)
    else if (phase === 'app' && page !== 'today') go('today')
    else return false
    return true
  }
  useEffect(() => onBack(() => back.current()), [])

  // The dock's pill follows the chosen button while its name opens.
  const dock = useRef<HTMLElement>(null)
  const pill = useRef<HTMLElement>(null)
  useLayoutEffect(() => {
    const from = performance.now()
    let frame = 0
    const follow = () => {
      const on = dock.current?.querySelector<HTMLElement>('button.on')
      if (on && pill.current) {
        pill.current.style.width = `${on.offsetWidth}px`
        pill.current.style.transform = `translateX(${on.offsetLeft - 6}px)`
      }
      if (performance.now() - from < SP.duration + 120) frame = requestAnimationFrame(follow)
    }
    follow()
    return () => cancelAnimationFrame(frame)
  }, [page, phase])

  const lastY = useRef(0)
  const scrolled = (el: HTMLElement) => {
    const y = el.scrollTop
    if (Math.abs(y - lastY.current) > 6) {
      setSmall(y > lastY.current && y > 30)
      lastY.current = y
    }
  }

  const pull = useRef<number | null>(null)
  const age = deps.age(now)

  if (phase === 'boot') return null

  let content: ReactNode = null
  if (sheet === 'sync') {
    const words = syncSheet(deps.answer<PhoneStatus>('/api/phone/status', now)?.last_ok_at ?? null, age, now)
    content = (
      <>
        <h2>{words.title}</h2>
        <p>{words.text}</p>
        <button className="btn" onClick={() => void check(true)}>Check for a newer copy</button>
      </>
    )
  } else if (sheet === 'disconnect') {
    content = (
      <>
        <h2>Disconnect this phone?</h2>
        <p>The copy on this phone is deleted. Your PC and your account keep everything. To connect again, scan a new code.</p>
        <button className="btn" onClick={() => void leave()}>Disconnect</button>
      </>
    )
  }

  return (
    <div className="app">
      {(theme === 'anastasya' || theme === 'anastasya-night') && <Crystals theme={theme} />}
      {phase === 'first' ? (
        <FirstStart notice={notice} onScan={() => setScanning(true)} />
      ) : (
        <>
          <main
            className="screen"
            hidden={page !== 'today'}
            ref={(el) => void (pages.current.today = el)}
            onScroll={(e) => scrolled(e.currentTarget)}
            onTouchStart={(e) => void (pull.current = e.currentTarget.scrollTop <= 0 ? e.touches[0].clientY : null)}
            onTouchEnd={(e) => {
              if (pull.current !== null && e.changedTouches[0].clientY - pull.current > 90 && e.currentTarget.scrollTop <= 0) void check(true)
              pull.current = null
            }}
          >
            <Shown copy={deps.number()} onCheck={() => void check(true)}>
              <Today now={now} age={age} offline={result === 'offline'} update={result === 'update'}
                onSync={() => { setSheet('sync'); buzz(6) }} onCheck={() => void check(true)} />
            </Shown>
          </main>
          <main className="screen" hidden={page !== 'more'} ref={(el) => void (pages.current.more = el)} onScroll={(e) => scrolled(e.currentTarget)}>
            <More theme={setting} since={localStorage.getItem(SINCE)}
              onTheme={(value) => { chooseTheme(value); setSetting(value); buzz(8) }}
              onScan={() => setScanning(true)} onDisconnect={() => { setSheet('disconnect'); buzz(6) }} />
          </main>
          <nav className={small ? 'dock small' : 'dock'} aria-label="Pages" ref={dock}>
            <i className="dock-pill" ref={pill} />
            {PAGES.map((one) => (
              <button key={one.key} className={one.key === page ? 'on' : undefined} onClick={() => go(one.key)} aria-label={one.name} aria-current={one.key === page ? 'page' : undefined}>
                <Icon name={one.icon} />
                <span>{one.name}</span>
              </button>
            ))}
          </nav>
          <div className={spinning ? 'ptr spin' : 'ptr'} aria-hidden="true"><Icon name="star" /></div>
          <Sheet content={content} onClose={() => setSheet(null)} />
          <div className={toast === null ? 'toast' : 'toast on'} role="status">{toast}</div>
        </>
      )}
      {scanning && <Scanner onClose={() => setScanning(false)} onConnected={() => void connected()} />}
    </div>
  )
}
