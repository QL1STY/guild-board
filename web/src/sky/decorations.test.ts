import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { afterEach, expect, test } from 'vitest'
import { setWinterShown } from './sky.ts'
import { SnowCap } from './SnowCap.tsx'
import { WinterLights } from './WinterLights.tsx'

// The decorations as the page draws them to text: there only while the window's sky layer says the winter shows (sky.ts,
// setWinterShown), which the overlay's window never does.
afterEach(() => setWinterShown({ winter: false, theme: 'parchment' }))

test('out of the season, or with the decorations off, no cap and no lights are drawn', () => {
  expect(renderToStaticMarkup(createElement(SnowCap, { seed: 7, icicles: 2 }))).toBe('')
  expect(renderToStaticMarkup(createElement(WinterLights))).toBe('')
})

test('in the season a card gets its cap, hidden from screen readers, and the page its lights', () => {
  setWinterShown({ winter: true, theme: 'anastasya-night' })
  const cap = renderToStaticMarkup(createElement(SnowCap, { seed: 7, icicles: 2 }))
  expect(cap).toMatch(/^<svg class="gb-cap" aria-hidden="true"/)
  const lights = renderToStaticMarkup(createElement(WinterLights))
  expect(lights).toMatch(/^<div class="gb-lights" aria-hidden="true"/)
})
