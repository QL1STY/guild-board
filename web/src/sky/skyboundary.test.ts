import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { afterEach, expect, test, vi } from 'vitest'
import { SkyBoundary } from './SkyBoundary.tsx'

// The sky's own boundary (App.tsx): a sky that fails, as when a canvas cannot be drawn, takes nothing else with it. The page
// beside it is drawn as before, and the failure is said once in the console. The browser test makes a canvas fail in the
// window itself (e2e/winter.spec.ts).
afterEach(() => vi.restoreAllMocks())

/** The boundary as React leaves it once its sky has thrown: React asks the class for its state after an error. */
function failed(children: string): SkyBoundary {
  const boundary = new SkyBoundary({ children })
  boundary.state = SkyBoundary.getDerivedStateFromError()
  return boundary
}

test('a sky that draws draws as it is', () => {
  const page = createElement('main', null, 'The page')
  const html = renderToStaticMarkup(createElement('div', null, createElement(SkyBoundary, null, createElement('canvas')), page))
  expect(html).toBe('<div><canvas></canvas><main>The page</main></div>')
})

test('a sky that fails draws nothing, and the page beside it still shows', () => {
  const boundary = failed('the sky')
  expect(boundary.state).toEqual({ failed: true })
  expect(boundary.render()).toBeNull()
  const html = renderToStaticMarkup(createElement('div', null, boundary.render(), createElement('main', null, 'The page')))
  expect(html).toBe('<div><main>The page</main></div>')
})

test('the failure is said once, however often the sky fails', () => {
  const said = vi.spyOn(console, 'error').mockImplementation(() => undefined)
  const boundary = failed('the sky')
  boundary.componentDidCatch(new Error('The canvas could not be drawn'))
  boundary.componentDidCatch(new Error('Nor again'))
  failed('a sky drawn again').componentDidCatch(new Error('Nor a third time'))
  expect(said).toHaveBeenCalledTimes(1)
  expect(String(said.mock.calls[0][0])).toMatch(/sky/)
})
