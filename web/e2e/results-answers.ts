import type { Page } from '@playwright/test'
import { rankingAnswer, rankTeamAnswer } from '../src/fixtures/rankings.ts'
import { RESULTS, RESULTS_NOW } from '../src/fixtures/results.ts'
import type { RankScope, Results } from '../src/resultstypes.ts'

/*
 * Stand-in answers for the Results page (contracts R3 to R5 of its plan), for the browser tests and the pictures: the
 * core's route is answered here, and the faces are drawn here.
 */

export { RESULTS_NOW }

const HUES = ['#7a5cc0', '#c05c8a', '#5c9ec0', '#8a9ad8', '#4f7fd0', '#4fa89c', '#8c6ad8', '#5a5ab8', '#c0603c', '#a04c5c', '#c09a3c', '#8c3c50']

/** A face that is nobody's: a ground, a head and shoulders. */
function face(id: number): string {
  const hue = HUES[id % HUES.length]
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect width="64" height="64" fill="${hue}"/><circle cx="32" cy="27" r="13" fill="#f3e3d3"/><path d="M8 64c3-16 12-22 24-22s21 6 24 22z" fill="#2c3347"/><path d="M18 26c1-13 8-18 14-18s13 5 14 18c-5-7-9-9-14-9s-9 2-14 9z" fill="#2c3347"/></svg>`
}

/** What the page sent: each request's path and body. */
export type Sent = { path: string; body: unknown }[]

/** Answers the Results page's reads with `model`, and keeps what it sends. POST /api/results answers `said`. */
export async function answerResults(page: Page, model: Results = RESULTS, said: object = {}): Promise<Sent> {
  const sent: Sent = []
  await page.route('**/api/icon/results.face.*', (route) =>
    route.fulfill({ contentType: 'image/svg+xml', body: face(Number(route.request().url().split('.').pop())) }),
  )
  await page.route('**/api/results', (route) => {
    if (route.request().method() === 'GET') return route.fulfill({ json: model })
    sent.push({ path: '/api/results', body: route.request().postDataJSON() })
    return route.fulfill({ json: said })
  })
  await page.route('**/api/results/*', (route) => {
    sent.push({ path: new URL(route.request().url()).pathname, body: route.request().postDataJSON() })
    return route.fulfill({ json: {} })
  })
  await answerRankings(page)
  return sent
}

/** A ranking's read as it was asked: which of the two, for whom, under which filter and, for a team's, which. */
export type Asked = { kind: 'teams' | 'team'; scope: RankScope; max: number | null; matched: boolean; team: string }

/**
 * Answers the rankings' two reads (contract Q4). `change` may give another answer, or wait before it, for the test at
 * hand; what it answers with undefined is the fixture's.
 */
export async function answerRankings(page: Page, change?: (asked: Asked) => Promise<object | undefined> | object | undefined): Promise<void> {
  await page.route(/\/api\/results\/ranking(\/team)?\?/, async (route) => {
    const url = new URL(route.request().url())
    const max = url.searchParams.get('max')
    const asked: Asked = {
      kind: url.pathname.endsWith('/team') ? 'team' : 'teams',
      scope: url.searchParams.get('scope') as RankScope,
      max: max ? Number(max) : null,
      matched: url.searchParams.get('matched') === '1',
      team: url.searchParams.get('team') ?? '',
    }
    const json = (await change?.(asked)) ?? (asked.kind === 'teams' ? rankingAnswer(asked.scope, asked.max, asked.matched) : rankTeamAnswer(asked.scope, asked.team, asked.max, asked.matched))
    await route.fulfill({ json }).catch(() => undefined) // the page may have called the read off
  })
}

/**
 * An init script that keeps the page's event stream as `window.stream`, so that a test can send it the events the core
 * would. It is text, so that nothing of the test runner's own goes into the page with it.
 */
export const HEAR_STREAM = `
  const Real = window.EventSource
  window.EventSource = class extends Real {
    constructor(url, options) {
      super(url, options)
      window.stream = this
    }
  }
`
