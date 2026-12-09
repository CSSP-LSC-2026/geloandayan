import AxeBuilder from '@axe-core/playwright'
import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { readFile } from 'node:fs/promises'
import { dateOffset } from '../src/lib/prompts'
import { STORY_KINDS } from '../src/lib/story-kinds'
import type { ScrapbookData } from '../src/types'
import { exampleScrapbook } from './fixtures/scrapbook'
import { createTestCloud, failStateWrites, unlock, WRITE_ERROR } from './helpers/cloud'
import type { TestCloud } from './helpers/cloud'

let backend: TestCloud
async function stories(page: Page) {
  await expect(page.getByRole('heading', { name: 'Gelo & Ayan', exact: true })).toBeVisible()
  await page.evaluate(() => document.fonts.ready)
  await page.getByRole('button', { name: 'Open our daily stories', exact: true }).click()
  await expect(
    page.getByRole('heading', { name: 'A little story, every day.', exact: true }),
  ).toBeVisible()
}
const today = (page: Page) =>
  page.evaluate(() => {
    const now = new Date()
    return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`
  })
const reader = (page: Page) => page.locator('.story-reader')
async function publish(page: Page, title: string, category: string) {
  await page.getByLabel('Kind of day', { exact: true }).selectOption(category)
  await page.getByLabel(/Name this day/).fill(title)
  await page
    .getByLabel('Dear little diary…')
    .fill(`A whole little chapter about ${title}.\n\nA second paragraph to keep, just for us.`)
  await page.getByRole('button', { name: /Save (today|this day)’s story/, exact: true }).click()
  await expect(reader(page)).toContainText(title)
  await expect(page.getByLabel('Dear little diary…')).toHaveCount(0)
}
test.beforeAll(async () => {
  backend = await createTestCloud()
})
test.afterAll(async () => {
  await backend.close()
})
test.beforeEach(async ({ context }) => {
  await backend.reset(exampleScrapbook())
  await backend.attach(context)
})

test('kept stories open as readable pages, with an explicit editor and discard protection', async ({
  page,
}) => {
  await page.goto('/')
  await unlock(page)
  await stories(page)
  const card = page.getByRole('button', {
    name: 'Read story: The ordinary kind of wonderful',
    exact: true,
  })
  await card.focus()
  await card.press('Enter')
  await expect(
    reader(page).getByRole('heading', { name: 'The ordinary kind of wonderful', exact: true }),
  ).toBeVisible()
  await expect(reader(page).locator('#reader-title')).toBeFocused()
  await expect(reader(page)).toContainText('By Gelo & Ayan')
  await expect(reader(page)).toContainText('Everyday')
  await expect(
    reader(page).getByRole('button', { name: 'Read previous story', exact: true }),
  ).toBeDisabled()
  await expect(page.getByLabel('Dear little diary…')).toHaveCount(0)
  await page.getByRole('button', { name: 'Larger story text', exact: true }).click()
  await expect(reader(page).locator('.story-reader-content')).toHaveAttribute(
    'data-large-text',
    'true',
  )
  await page.getByRole('button', { name: 'Edit this story', exact: true }).click()
  await expect(page.getByLabel('Kind of day', { exact: true })).toHaveValue('everyday')
  await page.getByLabel(/Name this day/).fill('An unsaved title')
  page.once('dialog', (dialog) => dialog.dismiss())
  await page.getByRole('button', { name: 'Back to reading', exact: true }).click()
  await expect(page.getByLabel(/Name this day/)).toHaveValue('An unsaved title')
  page.once('dialog', (dialog) => dialog.accept())
  await page.getByRole('button', { name: 'Back to reading', exact: true }).click()
  await expect(reader(page)).toContainText('The ordinary kind of wonderful')
  await expect(reader(page)).not.toContainText('An unsaved title')
  const result = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21aa'])
    .analyze()
  expect(result.violations).toEqual([])
})

test('special-day categories publish inside the same story form and can be filtered and read in order', async ({
  page,
}) => {
  test.setTimeout(90000)
  await page.goto('/')
  await unlock(page)
  await stories(page)
  const day = await today(page)
  for (const [index, kind] of STORY_KINDS.entries()) {
    await page.getByLabel('Story date', { exact: true }).fill(dateOffset(day, -(index + 3)))
    await publish(page, `Our ${kind.label.toLowerCase()} chapter`, kind.id)
    await expect(reader(page).locator('.story-kind-badge')).toContainText(kind.label)
  }
  for (const kind of STORY_KINDS) {
    await page.getByLabel('Filter stories by kind of day', { exact: true }).selectOption(kind.id)
    const cards = page.locator('.story-card')
    await expect(cards).toHaveCount(kind.id === 'everyday' ? 2 : 1)
    await expect(cards.first().locator('.story-kind-badge')).toContainText(kind.label)
  }
  await expect(
    page.getByRole('button', { name: 'Read previous story', exact: true }),
  ).toBeDisabled()
  await page.getByRole('button', { name: 'Read next story', exact: true }).click()
  await expect(reader(page).locator('.story-kind-badge')).toContainText('Anniversary')
  await page.getByLabel('Filter stories by kind of day', { exact: true }).selectOption('all')
  const [stored] = await backend.db.query<{ document: ScrapbookData }>(
    'SELECT document FROM scrapbook_state WHERE id = 1',
  )
  expect(new Set(stored.document.stories.map((story) => story.category).filter(Boolean))).toEqual(
    new Set(STORY_KINDS.map((kind) => kind.id)),
  )
  await page.reload()
  await stories(page)
  await page
    .getByRole('button', { name: 'Read story: Our wedding day chapter', exact: true })
    .click()
  await expect(reader(page).locator('.story-kind-badge')).toContainText('Wedding day')
  await expect(page.getByRole('button', { name: /event/i })).toHaveCount(0)
})

test('story categories survive backups and explicit restores without adding a separate event record', async ({
  page,
}) => {
  await page.goto('/')
  await unlock(page)
  await stories(page)
  await publish(page, 'Our big yes', 'wedding')
  await page.getByRole('button', { name: 'Backups and storage', exact: true }).click()
  const [download] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('button', { name: 'Download a backup', exact: true }).click(),
  ])
  const contents = await readFile((await download.path())!, 'utf8')
  const backup = JSON.parse(contents) as ScrapbookData
  expect(backup.stories.find((story) => story.title === 'Our big yes')?.category).toBe('wedding')
  expect(Object.keys(backup).sort()).toEqual(['exportedAt', 'memories', 'stories', 'version'])
  await page.getByRole('button', { name: 'Close dialog', exact: true }).click()
  await page.getByRole('button', { name: 'Edit this story', exact: true }).click()
  await page.getByLabel('Kind of day', { exact: true }).selectOption('date')
  await page.getByRole('button', { name: 'Update this story', exact: true }).click()
  await expect(reader(page).locator('.story-kind-badge')).toContainText('Date day')
  await page.getByRole('button', { name: 'Backups and storage', exact: true }).click()
  page.once('dialog', (dialog) => dialog.accept())
  await page.getByLabel('Choose a scrapbook backup').setInputFiles({
    name: 'special-days.json',
    mimeType: 'application/json',
    buffer: Buffer.from(contents),
  })
  await expect(page.getByRole('status').filter({ hasText: 'has been restored' })).toBeVisible()
  await page.getByRole('button', { name: 'Close dialog', exact: true }).click()
  await stories(page)
  await expect(reader(page).locator('.story-kind-badge')).toContainText('Wedding day')
})

test('a rejected special-day save keeps the category and draft until a successful retry', async ({
  page,
}) => {
  await page.goto('/')
  await unlock(page)
  await stories(page)
  await page.getByLabel('Kind of day', { exact: true }).selectOption('official')
  await page.getByLabel(/Name this day/).fill('The day we became us')
  await page
    .getByLabel('Dear little diary…')
    .fill('A very special little yes, still waiting to be saved.')
  await failStateWrites(page, true)
  await page.getByRole('button', { name: 'Save today’s story', exact: true }).click()
  await expect(page.getByRole('alert')).toContainText(WRITE_ERROR)
  await expect(page.getByLabel('Kind of day', { exact: true })).toHaveValue('official')
  await expect(page.getByLabel(/Name this day/)).toHaveValue('The day we became us')
  await expect(reader(page)).toHaveCount(0)
  page.once('dialog', (dialog) => dialog.dismiss())
  await page
    .getByRole('button', { name: 'Read story: The ordinary kind of wonderful', exact: true })
    .click()
  await expect(page.getByLabel('Kind of day', { exact: true })).toHaveValue('official')
  await page.getByRole('button', { name: 'Save today’s story', exact: true }).click()
  await expect(reader(page).locator('.story-kind-badge')).toContainText('We became official')
})

test('publishing locks day switching until the cloud confirms the save', async ({ page }) => {
  await page.goto('/')
  await unlock(page)
  await stories(page)
  await page
    .getByLabel('Dear little diary…')
    .fill('Keep this page steady while the cloud is saving.')
  let release!: () => void
  const gate = new Promise<void>((resolve) => {
    release = resolve
  })
  await page.route('**/api/scrapbook', async (route) => {
    if (route.request().method() === 'PUT') await gate
    await route.fallback()
  })
  try {
    await page.getByRole('button', { name: 'Save today’s story', exact: true }).click()
    await expect(page.getByRole('button', { name: 'Keeping it safe…', exact: true })).toBeDisabled()
    await expect(page.getByLabel('Story date', { exact: true })).toBeDisabled()
    await expect(page.getByRole('button', { name: 'Previous month', exact: true })).toBeDisabled()
    await expect(
      page.getByRole('button', { name: 'Read story: The ordinary kind of wonderful', exact: true }),
    ).toBeDisabled()
    release()
    await expect(reader(page)).toContainText('Keep this page steady while the cloud is saving.')
  } finally {
    release()
  }
})

test('the cover volume updates on a new month without reloading and catches up after sleep', async ({
  page,
}) => {
  await page.clock.install({ time: new Date('2026-12-31T15:59:00.000Z') })
  await page.goto('/')
  await unlock(page)
  await expect(page.locator('.cover-volume')).toHaveText('VOL. 01')
  await expect(page.locator('.cover-edition')).toContainText('DECEMBER 2026')
  await page.clock.fastForward(65000)
  await expect(page.locator('.cover-volume')).toHaveText('VOL. 02')
  await expect(page.locator('.cover-edition')).toContainText('JANUARY 2027')
  await page.clock.setFixedTime(new Date('2027-02-01T04:00:00.000Z'))
  await page.evaluate(() => window.dispatchEvent(new Event('focus')))
  await expect(page.locator('.cover-volume')).toHaveText('VOL. 03')
  await expect(page.locator('.cover-edition')).toContainText('FEBRUARY 2027')
})

test('real cover photos and a surprise memory are keyboard-accessible ways to revisit saved moments', async ({
  page,
}) => {
  const data = exampleScrapbook()
  data.memories = data.memories.map((memory) => ({ ...memory, example: false }))
  await backend.reset(data)
  await page.goto('/')
  await unlock(page)
  const cover = page.getByRole('button', {
    name: 'Revisit a memory: Chasing the sunset',
    exact: true,
  })
  await cover.focus()
  await cover.press('Enter')
  await expect(page.getByRole('dialog', { name: 'Chasing the sunset', exact: true })).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(cover).toBeFocused()
  const surprise = page.getByRole('button', { name: 'Surprise me with a memory', exact: true })
  await surprise.click()
  const first = await page.locator('dialog[open] #memory-title').textContent()
  await page.keyboard.press('Escape')
  await surprise.click()
  await expect(page.locator('dialog[open] #memory-title')).not.toHaveText(first!)
})

test('selecting the current blank day keeps its category-only draft protected', async ({
  page,
}) => {
  await page.goto('/')
  await unlock(page)
  await stories(page)
  await page.getByLabel('Kind of day', { exact: true }).selectOption('anniversary')
  await page.locator('.story-calendar-day[aria-current="date"]').click()
  await expect(page.getByLabel('Kind of day', { exact: true })).toHaveValue('anniversary')
  await expect(
    page.getByRole('status').filter({ hasText: 'A few thoughts still to save' }),
  ).toBeVisible()
  let confirmed = false
  page.once('dialog', (dialog) => {
    confirmed = true
    return dialog.dismiss()
  })
  const wide = await page
    .getByRole('navigation', { name: 'Main navigation', exact: true })
    .isVisible()
  await page
    .getByRole('navigation', { name: wide ? 'Main navigation' : 'Mobile navigation', exact: true })
    .getByRole('button', { name: 'Home', exact: true })
    .click()
  expect(confirmed).toBe(true)
  await expect(page.getByLabel('Kind of day', { exact: true })).toHaveValue('anniversary')
  await expect(
    page.getByRole('heading', { name: 'A little story, every day.', exact: true }),
  ).toBeVisible()
})

test('obvious Write a story actions open a text-only form and allow another story without replacing saved pages', async ({
  page,
}) => {
  await page.goto('/')
  await unlock(page)
  await page.getByRole('button', { name: 'Write a story', exact: true }).click()
  await expect(page.getByLabel('Dear little diary…')).toBeVisible()
  await expect(page.locator('input[type="file"]')).toHaveCount(0)
  await expect(page.getByRole('button', { name: 'Write a story', exact: true })).toBeVisible()
  await publish(page, 'Our first little chapter', 'date')
  const day = await today(page)
  const original = await reader(page).locator('.story-reader-content').textContent()
  await reader(page).getByRole('button', { name: 'Write another story', exact: true }).click()
  const chooser = page.getByRole('dialog', { name: 'Write a story', exact: true })
  await expect(chooser).toContainText('Today already has a story')
  await chooser.getByLabel('Date for your new story', { exact: true }).fill(day)
  await expect(chooser.getByRole('alert')).toContainText('already a story')
  await expect(chooser.getByRole('button', { name: 'Start writing', exact: true })).toBeDisabled()
  await chooser.getByLabel('Date for your new story', { exact: true }).fill(dateOffset(day, -2))
  await chooser.getByRole('button', { name: 'Start writing', exact: true }).click()
  await expect(chooser).not.toBeVisible()
  await expect(page.getByLabel('Dear little diary…')).toHaveValue('')
  await expect(page.getByLabel(/Name this day/)).toHaveValue('')
  await expect(page.getByLabel('Story date', { exact: true })).toHaveValue(dateOffset(day, -2))
  await publish(page, 'Another little chapter', 'celebration')
  const [row] = await backend.db.query<{ document: ScrapbookData }>(
    'SELECT document FROM scrapbook_state WHERE id = 1',
  )
  expect(row.document.stories).toHaveLength(3)
  expect(row.document.stories.find((story) => story.date === day)?.title).toBe(
    'Our first little chapter',
  )
  await page.getByRole('button', { name: 'Gelo & Ayan scrapbook home', exact: true }).click()
  await page.getByRole('button', { name: 'Write a story', exact: true }).click()
  await expect(chooser).toBeVisible()
  expect(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth)).toBe(false)
  await chooser.getByRole('button', { name: 'Keep reading', exact: true }).click()
  await expect(reader(page).locator('.story-reader-content')).toHaveText(original!)
})
