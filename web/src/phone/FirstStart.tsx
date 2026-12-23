import { useLayoutEffect, useRef } from 'react'
import { Icon } from './bits.tsx'
import { anim, SOFT, SP2 } from './motion.ts'

export default function FirstStart({ notice, onScan }: { notice: string | null; onScan: () => void }) {
  const page = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    page.current?.querySelectorAll('[data-fin]').forEach((el, i) =>
      anim(el, [{ opacity: 0, transform: 'translateY(18px)' }, { opacity: 1, transform: 'none' }],
        { duration: 520, delay: 80 + i * 60, easing: SOFT.easing, fill: 'backwards' }))
    anim(page.current?.querySelector('.f-star svg'), [{ transform: 'scale(0) rotate(-140deg)' }, { transform: 'none' }],
      { duration: SP2.duration, delay: 160, easing: SP2.easing, fill: 'backwards' })
  }, [])
  return (
    <main className="first" ref={page}>
      <div className="f-star" data-fin><Icon name="star" /></div>
      <h1 data-fin>Your Guild Board, away from your PC</h1>
      {notice !== null && <p className="f-notice" role="status" data-fin>{notice}</p>}
      <p data-fin>Guild Board on your PC sends this phone what it last read. Only your devices can open it.</p>
      <ol className="steps">
        <li data-fin><span>On your PC, open <b>Settings</b>, then <b>Online</b>.</span></li>
        <li data-fin><span>Turn on <b>Phone</b> and press <b>Connect a phone</b>. A code appears.</span></li>
        <li data-fin><span>Scan it here. That is all: no login on the phone.</span></li>
      </ol>
      <button className="btn" data-fin onClick={onScan}>Scan the code</button>
      <p className="quiet" data-fin>You can only look here. Nothing changes in your account.</p>
    </main>
  )
}
