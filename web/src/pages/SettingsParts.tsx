/** What every group of the Settings page is made of. */

import { useId } from 'react'
import type { ReactNode } from 'react'
import type { TourTarget } from '../tour/steps.ts'
import { Sign, type SignName } from '../ui/Sign.tsx'

/** One group of settings: a panel that opens with a small round sign and the group's name. */
export function Group({ name, sign, tour, children }: { name: string; sign: SignName; /** What the first tour lights up here (tour/steps.ts). */ tour?: TourTarget; children: ReactNode }) {
  const id = useId()
  return (
    <section className="gb-panel set-group" aria-labelledby={id} data-tour={tour}>
      <h2 className="set-head" id={id}>
        <span className="set-icon">
          <Sign name={sign} />
        </span>
        {name}
      </h2>
      {children}
    </section>
  )
}

/** One option: its name in bold, one plain sentence under it, and the control on the right. */
export function Row({ name, sentence, className, tour, children }: { name: string; sentence?: ReactNode; className?: string; tour?: TourTarget; children?: ReactNode }) {
  return (
    <div className={className === undefined ? 'set-row' : `set-row ${className}`} data-tour={tour}>
      <div className="set-tx">
        <b>{name}</b>
        {sentence !== undefined && <span>{sentence}</span>}
      </div>
      {children !== undefined && <div className="set-ctl">{children}</div>}
    </div>
  )
}

export function Notice({ text }: { text: string | null }) {
  if (text === null) return null
  return (
    <p className="set-notice" role="status">
      {text}
    </p>
  )
}
