import { expect, test } from 'vitest'
import settingsCss from './settings.css?raw'
import streakCss from './streak.css?raw'
import widgetStreakCss from './widget-streak.css?raw'

/*
 * The commission streak's stylesheets (the winter design, 7.5). The widget's words while today is due are in the warning
 * ink, the widgets' --w-warn, which is the theme's --warn-ink on every look; --w-gold-ink turns into the accent on some
 * looks, where "resets in 5 h 12 min" would read as good news. The Settings row's switches are drawn by the stylesheet
 * Settings imports, so that they do not wait for the top bar to load the streak's.
 */

/** The declarations of the rules whose selector names `part`, comments left out, as `selector { declarations }`. */
function rulesNaming(css: string, part: string): string[] {
  const plain = css.replace(/\/\*[\s\S]*?\*\//g, '')
  return [...plain.matchAll(/([^{}]+)\{([^{}]*)\}/g)]
    .filter(([, selector]) => selector.includes(part))
    .map(([, selector, body]) => `${selector.trim().replace(/\s+/g, ' ')} { ${body.trim().replace(/\s+/g, ' ')} }`)
}

test("the streak's due words are drawn in the warning ink, never in --w-gold-ink", () => {
  const due = rulesNaming(streakCss, '.sk-state small')
  expect(due).toHaveLength(1)
  expect(due[0]).toContain('.sk-compact small')
  expect(due[0]).toMatch(/color:\s*var\(--w-warn\)/)
  for (const sheet of [streakCss, widgetStreakCss]) expect(sheet).not.toContain('--w-gold-ink')
})

test('the Settings row of the streak is drawn by the stylesheet Settings imports', () => {
  expect(rulesNaming(settingsCss, '.set-streak')).toHaveLength(1)
  expect(rulesNaming(streakCss, '.set-streak')).toEqual([])
})
