/* The phone's themes: the PC's list, in its order, with Match Windows named for the phone; the choice is the phone's own. */
import { THEME_OPTIONS, THEME_MARKS } from '../pages/themepickerview.ts'
import { THEME_NAMES, type ThemeSetting } from '../theme.ts'

export const PHONE_THEMES: readonly { value: ThemeSetting; name: string; mark: string | null }[] = THEME_OPTIONS.map((one) => ({
  value: one.value,
  name: one.value === 'system' ? 'Match the phone' : one.name,
  mark: THEME_MARKS[one.value] ?? null,
}))

const KEY = 'gb-phone-theme'

function isSetting(value: unknown): value is ThemeSetting {
  return value === 'system' || (THEME_NAMES as readonly unknown[]).includes(value)
}

export function chosenTheme(): ThemeSetting | null {
  const stored = localStorage.getItem(KEY)
  return isSetting(stored) ? stored : null
}

export function chooseTheme(value: ThemeSetting): void {
  localStorage.setItem(KEY, value)
}

/** At pairing the phone takes the PC's theme; a copy that names none it knows changes nothing. */
export function takeTheme(fromPc: unknown): ThemeSetting | null {
  if (!isSetting(fromPc)) return null
  chooseTheme(fromPc)
  return fromPc
}

export function forgetTheme(): void {
  localStorage.removeItem(KEY)
}
