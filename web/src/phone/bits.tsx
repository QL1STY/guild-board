/* The drawn parts of the phone's screens, as the accepted mockup draws them. */
import type { CSSProperties, ReactNode } from 'react'
import { useEffect, useRef } from 'react'
import { num } from '../format.ts'

const PATHS = {
  star: <path d="M12 2.5c.7 5.5 2.5 7.8 9.5 9.5-7 1.7-8.8 4-9.5 9.5-.7-5.5-2.5-7.8-9.5-9.5 7-1.7 8.8-4 9.5-9.5z" />,
  more: (
    <>
      <rect x="4.5" y="4.5" width="6" height="6" rx="1.8" /><rect x="13.5" y="4.5" width="6" height="6" rx="1.8" />
      <rect x="4.5" y="13.5" width="6" height="6" rx="1.8" /><rect x="13.5" y="13.5" width="6" height="6" rx="1.8" />
    </>
  ),
  scan: <path d="M4 8V6a2 2 0 0 1 2-2h2M16 4h2a2 2 0 0 1 2 2v2M20 16v2a2 2 0 0 1-2 2h-2M8 20H6a2 2 0 0 1-2-2v-2M8 12h8" />,
  back: <path d="M14.5 5l-7 7 7 7" />,
  check: <path d="M5 12.5l4.2 4.2L19 7" />,
  turn: (
    <>
      <path d="M4 12a8 8 0 0 1 13.7-5.6L20 8.5" /><path d="M20 4.5v4h-4" /><path d="M20 12a8 8 0 0 1-13.7 5.6L4 15.5" /><path d="M4 19.5v-4h4" />
    </>
  ),
}

export function Icon({ name }: { name: keyof typeof PATHS }) {
  return <svg className={`ic ic-${name}`} viewBox="0 0 24 24" aria-hidden="true">{PATHS[name]}</svg>
}

export function Ring({ size, stroke, frac, done = false }: { size: number; stroke: number; frac: number; done?: boolean }) {
  const r = (size - stroke) / 2
  const c = 2 * Math.PI * r
  const h = size / 2
  const share = Math.max(0, Math.min(1, frac))
  return (
    <svg className={done ? 'rg green' : 'rg'} width={size} height={size} viewBox={`0 0 ${size} ${size}`} aria-hidden="true">
      <circle className="rg-t" cx={h} cy={h} r={r} fill="none" strokeWidth={stroke} />
      <circle className="rg-v" cx={h} cy={h} r={r} fill="none" strokeWidth={stroke} strokeLinecap="round" strokeDasharray={c.toFixed(2)}
        strokeDashoffset={(c * (1 - share)).toFixed(2)} transform={`rotate(-90 ${h} ${h})`} opacity={share <= 0 ? 0 : 1} />
    </svg>
  )
}

/** A figure that rolls into place digit by digit. */
export function Odo({ value, className }: { value: number; className?: string }) {
  const chars = [...num(value)]
  return (
    <b className={className} aria-label={num(value)}>
      {chars.map((ch, i) =>
        /\d/.test(ch) ? (
          <span key={chars.length - i} className="od" aria-hidden="true">
            <s>{ch}</s>
            <span className="od-c" style={{ '--d': ch } as CSSProperties}>{'0\n1\n2\n3\n4\n5\n6\n7\n8\n9'}</span>
          </span>
        ) : (
          <span key={chars.length - i} aria-hidden="true">{ch}</span>
        ),
      )}
    </b>
  )
}

/** The primogem's drawn sign, shown where the game's own picture is not there. */
export function Gem({ size }: { size: number }) {
  return (
    <svg className="gem" width={size} height={size} viewBox="0 0 24 24" aria-hidden="true">
      <defs>
        <linearGradient id="gem-fill" x1=".2" y1="0" x2=".8" y2="1">
          <stop className="gem-1" offset="0" /><stop className="gem-2" offset=".4" /><stop className="gem-3" offset="1" />
        </linearGradient>
      </defs>
      <path className="gem-body" d="M12 1.5c.8 6.2 2.9 8.8 10.5 10.5-7.6 1.7-9.7 4.3-10.5 10.5-.8-6.2-2.9-8.8-10.5-10.5 7.6-1.7 9.7-4.3 10.5-10.5z" fill="url(#gem-fill)" />
      <path className="gem-shine" d="M12 7c.4 3 1.4 4.2 5 5-3.6.8-4.6 2-5 5-.4-3-1.4-4.2-5-5 3.6-.8 4.6-2 5-5z" />
    </svg>
  )
}

/** A bottom sheet. It stays mounted so that it slides both ways; `content` null is closed. */
export function Sheet({ content, onClose }: { content: ReactNode; onClose: () => void }) {
  const open = content !== null
  const last = useRef<ReactNode>(null)
  const box = useRef<HTMLDivElement>(null)
  if (open) last.current = content
  useEffect(() => {
    if (!open) return
    box.current?.focus()
    const escape = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    window.addEventListener('keydown', escape)
    return () => window.removeEventListener('keydown', escape)
  }, [open, onClose])
  return (
    <>
      <div className={open ? 'scrim on' : 'scrim'} onClick={onClose} />
      <div ref={box} className={open ? 'sheet on' : 'sheet'} role="dialog" aria-modal="true" tabIndex={-1} inert={!open}>
        {last.current}
      </div>
    </>
  )
}
