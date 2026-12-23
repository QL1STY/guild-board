import { expect, test } from 'vitest'
import icons from '../../../src/guildboard/api/icons.py?raw'
import netpolicy from '../../../src/guildboard/netpolicy.py?raw'
import page from '../../phone.html?raw'
import { contrast, tokenValues } from '../styles/contrast.ts'
import themes from '../styles/themes.css?raw'
import tokens from '../styles/tokens.css?raw'
import { DARK_THEME_NAMES, THEME_NAMES, type ThemeName } from '../theme.ts'
import phone from './phone.css?raw'
import { PHONE_THEMES } from './themes.ts'

/** The `--ph-*` names of one rule of phone.css, each with the PC token it takes. */
function mapping(selector: string): Record<string, string> {
  const plain = phone.replace(/\/\*[\s\S]*?\*\//g, '')
  const rule = new RegExp(`(?:^|\\})\\s*${selector.replace(/\./g, '\\.')}\\s*\\{([^}]*)\\}`).exec(plain)
  if (rule === null) throw new Error(`phone.css has no rule ${selector}`)
  return Object.fromEntries([...rule[1].matchAll(/(--ph-[\w-]+)\s*:\s*var\((--[\w-]+)\)/g)].map((m) => [m[1], m[2]]))
}

function colours(theme: ThemeName): (name: string) => string {
  const pc = { ...tokenValues(tokens), ...tokenValues(tokens, theme), ...tokenValues(themes, theme) }
  const map = { ...mapping('.tk'), ...(DARK_THEME_NAMES.includes(theme) ? mapping('.tk.dark') : {}) }
  return (name) => {
    const value = pc[map[name] ?? name]
    if (value === undefined) throw new Error(`${theme}: ${name} is no colour`)
    return value
  }
}

test.each(THEME_NAMES)("the phone's pairs hold in %s", (theme) => {
  const c = colours(theme)
  expect(contrast(c('--muted'), c('--ph-card'))).toBeGreaterThanOrEqual(4.5)
  expect(contrast(c('--ph-slate-muted'), c('--ph-slate'))).toBeGreaterThanOrEqual(4.5)
  expect(contrast(c('--ph-pill-ink'), c('--ph-pill'))).toBeGreaterThanOrEqual(4.5)
  expect(contrast(c('--ph-gold'), c('--ph-card'))).toBeGreaterThanOrEqual(3)
})

test('phone.css writes no colour of its own', () => {
  const plain = phone.replace(/\/\*[\s\S]*?\*\//g, '')
  expect(plain.match(/#[0-9a-fA-F]{3,8}\b|rgba?\(|hsla?\(/g)).toBeNull()
})

test('every theme of the PC is on the phone, with Match the phone among them', () => {
  expect(PHONE_THEMES.map((t) => t.value).filter((v) => v !== 'system')).toEqual([...THEME_NAMES])
  expect(PHONE_THEMES.find((t) => t.value === 'system')?.name).toBe('Match the phone')
})

test("the page's policy allows the core's cloud host and picture hosts, and nothing else", () => {
  const cloud = /^CLOUD_HOST = "([^"]+)"/m.exec(netpolicy)?.[1]
  const list = /^PICTURE_HOSTS = \(([^)]*)\)/m.exec(icons)?.[1] ?? ''
  const hosts = [...list.matchAll(/"([^"]+)"/g)].map((m) => `https://${m[1]}`)
  expect(hosts.length).toBeGreaterThan(0)
  const policy = /http-equiv="Content-Security-Policy"\s+content="([^"]+)"/.exec(page)?.[1]
  expect(policy?.split(';').map((part) => part.trim())).toEqual([
    "default-src 'self'",
    `connect-src https://${cloud}`,
    `img-src 'self' data: blob: ${hosts.join(' ')}`,
    "style-src 'self' 'unsafe-inline'",
    "object-src 'none'",
    "base-uri 'none'",
  ])
  expect(page).toContain('<meta name="referrer" content="no-referrer"')
})
