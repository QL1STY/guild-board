import { Fragment, useEffect, useRef } from 'react'
import { DARK_THEME_NAMES, resolveTheme, type ThemeName, type ThemeSetting } from '../theme.ts'
import { Icon } from './bits.tsx'
import { PHONE_THEMES } from './themes.ts'

const tileClass = (name: ThemeName) => (DARK_THEME_NAMES.includes(name) ? 'tb tk dark' : 'tb tk')

/** A tiny picture of Today in that theme's own colours. */
function Picture({ value }: { value: ThemeSetting }) {
  if (value === 'system') {
    return (
      <span className="tb two">
        <span className="tk" data-theme="parchment" />
        <span className="tk dark" data-theme="midnight" />
      </span>
    )
  }
  const name = resolveTheme(value, false)
  return (
    <span className={tileClass(name)} data-theme={name}>
      <i className="t-h" /><i className="t-r" /><i className="t-1" /><i className="t-2" /><i className="t-d" /><i className="t-p" />
    </span>
  )
}

type Props = {
  theme: ThemeSetting
  since: string | null
  onTheme: (value: ThemeSetting) => void
  onScan: () => void
  onDisconnect: () => void
}

export default function More({ theme, since, onTheme, onScan, onDisconnect }: Props) {
  const row = useRef<HTMLDivElement>(null)
  // The chosen tile is brought to the middle of the row.
  useEffect(() => {
    const box = row.current
    const tile = box?.querySelector<HTMLElement>('[aria-checked="true"]')
    if (box && tile && box.clientWidth > 0) box.scrollLeft = tile.offsetLeft - box.clientWidth / 2 + tile.offsetWidth / 2
  })
  return (
    <>
      <div className="hd" data-in><h1>More</h1></div>
      <div className="rows card" data-in>
        <button className="row two" onClick={onScan}>
          <div><b>Connect a PC</b><small>Scan the code on its screen</small></div>
          <span className="r"><Icon name="scan" /></span>
        </button>
      </div>
      <h2 className="sh" data-in>Look</h2>
      <div className="themes" data-in role="radiogroup" aria-label="Look" ref={row}>
        {PHONE_THEMES.map((one) => (
          <Fragment key={one.value}>
            {one.mark !== null && <span className="thg">{one.mark}</span>}
            <button className={one.value === theme ? 'th on' : 'th'} role="radio" aria-checked={one.value === theme} onClick={() => onTheme(one.value)}>
              <Picture value={one.value} />
              {one.name}
            </button>
          </Fragment>
        ))}
      </div>
      <h2 className="sh" data-in>This phone</h2>
      <div className="rows card" data-in>
        <button className="row two" onClick={onDisconnect}>
          <div><b>Connected to your PC</b>{since !== null && <small>Since {since}</small>}</div>
          <span className="r">Disconnect</span>
        </button>
      </div>
    </>
  )
}
