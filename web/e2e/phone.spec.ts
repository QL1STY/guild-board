import type { Page } from '@playwright/test'
import type { PhoneView } from '../src/types.ts'
import { expect, test } from './fixtures.ts'

/** A code as the core makes one: a made-up key and code, never used anywhere. */
const CODE = `GB1:P:${'A'.repeat(86)}`
const PHONE = { id: 'p1', name: 'Pixel 8', since: '2026-10-13T08:00:00+00:00', last_seen: '2026-10-13T08:00:00+00:00' }

/** `/api/phone` answered by the test: the core's own routes of Phone are another part of the plan. */
async function standIn(page: Page, start: Partial<PhoneView> = {}) {
  const view: PhoneView = {
    shown: true, state: 'off', phones: [], sent_at: null, bytes: 0, waiting: false, message: null, elsewhere: false, ...start,
  }
  const posts: { path: string; body: unknown }[] = []
  await page.route(/\/api\/phone(\/[a-z]+)?$/, async (route) => {
    const request = route.request()
    const path = new URL(request.url()).pathname.slice('/api/phone'.length)
    if (request.method() === 'GET') return route.fulfill({ json: view })
    const body = request.postDataJSON() as { take?: boolean; id?: string } | null
    posts.push({ path, body })
    if (path === '/connect') return route.fulfill({ json: { code: CODE, until: '2026-10-13T08:10:00+00:00', phones: view.phones.map((phone) => phone.id) } })
    if (path === '/on' && (!view.elsewhere || body?.take === true)) Object.assign(view, { state: 'on', elsewhere: false })
    if (path === '/off') Object.assign(view, { state: 'off', phones: [] })
    if (path === '/forget') view.phones = view.phones.filter((phone) => phone.id !== body?.id)
    return route.fulfill({ json: view })
  })
  return { view, posts }
}

const group = (page: Page) => page.getByRole('region', { name: 'Phone', exact: true })
const groupSwitch = (page: Page) => group(page).getByRole('button', { name: 'Phone', exact: true })

test('the group is not there where the core does not show it', async ({ page, core }) => {
  await standIn(page, { shown: false })
  const read = page.waitForResponse((response) => response.url().endsWith('/api/phone'))
  await page.goto(`${core.origin}/#/settings`)
  await read
  await expect(page.getByRole('region', { name: 'Online', exact: true })).toBeVisible()
  await expect(group(page)).toHaveCount(0)
})

test('turning Phone on, connecting a phone and disconnecting it', async ({ page, core }) => {
  const { view, posts } = await standIn(page)
  await page.goto(`${core.origin}/#/settings`)
  const box = group(page)
  await expect(box).toContainText('Only your PC and your phones can read it.')
  await expect(box.getByRole('button', { name: 'Connect a phone' })).toHaveCount(0)
  await groupSwitch(page).click()
  await expect(groupSwitch(page)).toHaveAttribute('aria-pressed', 'true')

  await box.getByRole('button', { name: 'Connect a phone' }).click()
  const code = box.getByRole('img', { name: 'QR code that connects a phone' })
  await expect(code).toBeVisible()
  await expect(code.locator('rect')).toHaveAttribute('fill', '#fff')
  await expect(box).toContainText('It works once, for 10 more minutes.')

  // The phone scans it: the next read has it.
  Object.assign(view, { phones: [PHONE], sent_at: '2026-10-13T08:00:00+00:00', bytes: 1_048_576 })
  await expect(box).toContainText('Connected: Pixel 8')
  await expect(code).toHaveCount(0)
  await expect(box).toContainText('1 MB')

  await box.getByRole('button', { name: 'Disconnect' }).click()
  const ask = box.getByRole('alertdialog', { name: 'Confirm disconnecting a phone' })
  await expect(ask).toContainText('It keeps the last copy it has until it is online again.')
  await ask.getByRole('button', { name: 'Disconnect' }).click()
  await expect(box.getByText('Pixel 8', { exact: true })).toHaveCount(0)
  expect(posts.at(-1)).toEqual({ path: '/forget', body: { id: 'p1' } })
})

test('Close ends the code, and so does leaving the page', async ({ page, core }) => {
  const { posts } = await standIn(page, { state: 'on' })
  await page.goto(`${core.origin}/#/settings`)
  await group(page).getByRole('button', { name: 'Connect a phone' }).click()
  await group(page).getByRole('button', { name: 'Close' }).click()
  await expect(group(page).getByRole('img')).toHaveCount(0)
  await expect.poll(() => posts.map((post) => post.path)).toEqual(['/connect', '/stop'])

  await group(page).getByRole('button', { name: 'Connect a phone' }).click()
  await expect(group(page).getByRole('img')).toBeVisible()
  await page.goto(`${core.origin}/#/timers`)
  await expect.poll(() => posts.map((post) => post.path)).toEqual(['/connect', '/stop', '/connect', '/stop'])
})

test('Close ends the code while another request is still waiting for its answer', async ({ page, core }) => {
  const { posts } = await standIn(page, { state: 'on', phones: [PHONE] })
  let answer = () => {}
  const held = new Promise<void>((resolve) => (answer = resolve))
  await page.route('**/api/phone/forget', async (route) => {
    await held
    await route.fallback()
  })
  await page.goto(`${core.origin}/#/settings`)
  const box = group(page)
  await box.getByRole('button', { name: 'Connect a phone' }).click()
  await expect(box.getByRole('img')).toBeVisible()
  await box.getByRole('button', { name: 'Disconnect' }).click()
  await box.getByRole('alertdialog').getByRole('button', { name: 'Disconnect' }).click()
  await box.getByRole('button', { name: 'Close' }).click()
  await expect(box.getByRole('img')).toHaveCount(0)
  await expect.poll(() => posts.map((post) => post.path)).toEqual(['/connect', '/stop'])
  answer()
  await expect(box.getByText('Pixel 8', { exact: true })).toHaveCount(0)
})

test('a code that comes after the page was left is ended', async ({ page, core }) => {
  const { posts } = await standIn(page, { state: 'on' })
  let answer = () => {}
  const held = new Promise<void>((resolve) => (answer = resolve))
  await page.route('**/api/phone/connect', async (route) => {
    await held
    await route.fallback()
  })
  await page.goto(`${core.origin}/#/settings`)
  const asked = page.waitForRequest('**/api/phone/connect')
  await group(page).getByRole('button', { name: 'Connect a phone' }).click()
  await asked
  await page.goto(`${core.origin}/#/timers`)
  await expect(group(page)).toHaveCount(0)
  answer()
  await expect.poll(() => posts.map((post) => post.path)).toEqual(['/connect', '/stop'])
})

test('taking Phone over from another PC is asked first', async ({ page, core }) => {
  const { posts } = await standIn(page, { elsewhere: true })
  await page.goto(`${core.origin}/#/settings`)
  await groupSwitch(page).click()
  const ask = group(page).getByRole('alertdialog', { name: 'Confirm moving Phone to this PC' })
  await expect(ask).toContainText('Phones connected to your other PC will be disconnected.')
  expect(posts).toEqual([])
  await ask.getByRole('button', { name: 'Use this PC' }).click()
  await expect(groupSwitch(page)).toHaveAttribute('aria-pressed', 'true')
  expect(posts).toEqual([{ path: '/on', body: { take: true } }])
})
