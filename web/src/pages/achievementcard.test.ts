import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { AchievementGroup } from '../types.ts'
import { AchievementCard } from './AchievementCard.tsx'
import { versionFilterOffered } from './achievementsview.ts'

// A card's "Added in" (the winter design, section 6): a button that sets the page's version filter, or, where the page has no
// version filter (the site's browser demo, whose recording holds no answer for a version), the words alone.

const group: AchievementGroup = {
  id: 80127, name: 'Zoo Tycoon', category: 'Wonders of the World', counter: null,
  stages: [{
    id: 80127, name: 'Zoo Tycoon', description: 'Capture a fox.', reward: 5, version: '2.3', status: 'not_started',
    done_at: null, pinned: false, note: '', parts: [], wiki: 'https://example.invalid',
  }],
}

const card = (onVersion: ((version: string) => void) | null): string =>
  renderToStaticMarkup(createElement(AchievementCard, {
    group, read: 0, change: async () => true, showCategory: false, open: false, onToggle: () => undefined,
    onWaiting: () => undefined, onVersion,
  }))

afterEach(() => vi.unstubAllEnvs())

describe("a card's Added in", () => {
  it('is a button that sets the version filter where the page has one', () => {
    const html = card(() => undefined)
    expect(html).toMatch(/<button type="button" class="ach-added" title="Show the achievements added in 2.3"[^>]*>Added in 2.3<\/button>/)
  })

  it('is the words alone where the page has no version filter', () => {
    const html = card(null)
    expect(html).toContain('Added in 2.3')
    expect(html).not.toContain('ach-added')
    expect(html).not.toContain('Show the achievements added in')
  })
})

describe('the version filter', () => {
  it('is offered in the app, and not in the site\'s browser demo, whose recording has no answer for a version', () => {
    expect(versionFilterOffered(false)).toBe(true)
    expect(versionFilterOffered(true)).toBe(false)
    expect(versionFilterOffered()).toBe(true) // this build is the app's
    vi.stubEnv('VITE_SITE_DEMO', '1')
    expect(versionFilterOffered()).toBe(false)
  })
})
