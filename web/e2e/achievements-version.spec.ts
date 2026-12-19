import type { Page } from '@playwright/test'
import type { Achievements } from '../src/types.ts'
import { expect, test } from './fixtures.ts'

// The winter design, section 6: the Achievements page's version filter, and the cards' "Added in" that sets it.

test.beforeEach(async ({ page, core }) => {
  await page.goto(`${core.origin}/#/achievements`)
})

const versionFilter = (page: Page) => page.getByRole('combobox', { name: 'Version' })
const cards = (page: Page) => page.getByTestId('ach-group')
const addedIn = (page: Page) => cards(page).getByRole('button', { name: /^Added in / })
const categories = (page: Page) => page.getByRole('navigation', { name: 'Categories' })

/** The versions the cards shown say they were added in. */
async function shownVersions(page: Page): Promise<string[]> {
  const texts = await addedIn(page).allTextContents()
  return [...new Set(texts.map((text) => text.replace('Added in ', '')))]
}

test('a version chosen shows only its achievements, and a reload keeps it', async ({ page, api }) => {
  const opening = await api.get<Achievements>('/api/achievements')
  const filter = versionFilter(page)
  await expect(filter).toHaveValue('')
  // Every version of the list, the newest first, with its stages counted.
  await expect(filter.locator('option')).toHaveText([
    'All versions',
    ...opening.versions.map((entry) => `Version ${entry.version} · ${entry.stages.toLocaleString('en-US')}`),
  ])
  await expect(cards(page)).toHaveCount(opening.groups.length)
  // A version of some of the opening category's cards, but not of all of them.
  const versions = [...new Set(opening.groups.map((group) => group.stages[0].version))]
  expect(versions.length).toBeGreaterThan(1)
  const chosen = versions[1]
  const answer = await api.get<Achievements>(
    `/api/achievements?view=left&category=${opening.query.category}&v=${chosen}`,
  )
  await filter.selectOption(chosen)
  await expect(cards(page)).toHaveCount(answer.groups.length)
  await expect(addedIn(page)).toHaveText(answer.groups.map(() => `Added in ${chosen}`))
  await expect(page.locator('.ach-version')).toHaveClass(/\bon\b/) // the accent's tint and border
  await expect(page.getByRole('heading', { level: 2 })).toHaveText(
    opening.categories.find((category) => category.key === opening.query.category)!.name,
  )
  expect(new URL(page.url()).hash).toBe(`#/achievements?v=${chosen}`)
  await page.reload()
  await expect(versionFilter(page)).toHaveValue(chosen)
  await expect(addedIn(page)).toHaveText(answer.groups.map(() => `Added in ${chosen}`))
  // All versions again.
  await versionFilter(page).selectOption('')
  await expect(cards(page)).toHaveCount(opening.groups.length)
  await expect(page.locator('.ach-version')).not.toHaveClass(/\bon\b/)
  expect(new URL(page.url()).hash).toBe('#/achievements')
})

test("a card's Added in sets the filter to its version", async ({ page }) => {
  await expect(cards(page).first()).toBeVisible()
  expect((await shownVersions(page)).length).toBeGreaterThan(1)
  const button = addedIn(page).last()
  const version = ((await button.textContent()) ?? '').replace('Added in ', '')
  await expect(button).toHaveAttribute('title', `Show the achievements added in ${version}`)
  await button.click()
  await expect(versionFilter(page)).toHaveValue(version)
  await expect.poll(() => shownVersions(page)).toEqual([version])
  expect(new URL(page.url()).hash).toBe(`#/achievements?v=${version}`)
})

test('the filter stays through another category, Pinned and Timers', async ({ page }) => {
  await expect(cards(page).first()).toBeVisible()
  await versionFilter(page).selectOption('1.0')
  await expect.poll(() => shownVersions(page)).toEqual(['1.0'])
  await categories(page).getByRole('button', { name: /^All( |$)/ }).click()
  await expect(page.getByRole('heading', { level: 2 })).toHaveText('All achievements')
  await expect(versionFilter(page)).toHaveValue('1.0')
  await expect.poll(() => shownVersions(page)).toEqual(['1.0'])
  await categories(page).getByRole('button', { name: /^Pinned( |$)/ }).click()
  await expect(page.getByRole('heading', { level: 2 })).toHaveText('Pinned')
  await expect(versionFilter(page)).toHaveValue('1.0')
  await categories(page).getByRole('button', { name: /^Timers( |$)/ }).click()
  await expect(versionFilter(page)).toHaveCount(0) // Timers has no version
  expect(new URL(page.url()).hash).toBe('#/achievements/timers?v=1.0')
  await page.reload()
  await expect(page.getByRole('heading', { level: 2 })).toHaveText('Timers')
  await categories(page).getByRole('button', { name: /^All( |$)/ }).click()
  await expect(versionFilter(page)).toHaveValue('1.0')
  await expect.poll(() => shownVersions(page)).toEqual(['1.0'])
})

test('a version the list does not hold is kept, and shows nothing', async ({ page, core }) => {
  await page.goto(`${core.origin}/#/achievements?v=9.9`)
  await expect(versionFilter(page)).toHaveValue('9.9')
  await expect(versionFilter(page).locator('option:checked')).toHaveText('Version 9.9 · 0')
  await expect(page.locator('.gb-empty')).toHaveText('Nothing left in version 9.9.')
  await page.getByRole('radio', { name: 'All' }).click()
  await expect(page.locator('.gb-empty')).toHaveText('No achievement in version 9.9.')
  await versionFilter(page).selectOption('')
  await expect(cards(page).first()).toBeVisible()
})
