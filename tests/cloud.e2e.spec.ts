import AxeBuilder from '@axe-core/playwright'
import { expect, test } from '@playwright/test'
import type { BrowserContext, Page } from '@playwright/test'
import { readFile } from 'node:fs/promises'
import type { Database } from '../server/db'
import type { ScrapbookData } from '../src/types'
import { createTestCloud, TEST_PASSWORD, unlock } from './helpers/cloud'
import type { TestCloud } from './helpers/cloud'
import { exampleScrapbook } from './fixtures/scrapbook'

let backend: TestCloud
let db: Database
const attachApi = (context: BrowserContext) => backend.attach(context)
async function navigate(page: Page, tab: 'memories' | 'add' | 'story') {
  await expect(
    page.getByRole('button', { name: 'Gelo & Ayan scrapbook home', exact: true }),
  ).toBeVisible()
  const desktop = page.getByRole('navigation', { name: 'Main navigation', exact: true })
  const wide = await desktop.isVisible()
  const nav = wide ? desktop : page.getByRole('navigation', { name: 'Mobile navigation' })
  const labels = {
    memories: wide ? 'Our memories' : 'Memories',
    add: wide ? 'Add a memory' : 'Add',
    story: wide ? 'Daily stories' : 'Stories',
  }
  await nav.getByRole('button', { name: labels[tab], exact: true }).click()
}

test.beforeAll(async () => {
  backend = await createTestCloud()
  db = backend.db
})
test.afterAll(async () => {
  await backend.close()
})
test.beforeEach(async ({ context }) => {
  await backend.reset()
  await attachApi(context)
})

test('cloud pages unlock privately and saved photos and stories are visible on another device', async ({
  page,
  browser,
}) => {
  await page.goto('/')
  await expect(page.getByRole('heading', { name: 'Our little world, for keeps.' })).toBeVisible()
  await page.getByLabel('Our scrapbook password', { exact: true }).fill('wrong-test-password')
  await page.getByRole('button', { name: 'Unlock our scrapbook', exact: true }).click()
  await expect(page.getByRole('alert')).toContainText('doesn’t look right')
  await unlock(page)
  await expect(page.getByText('Saved to Neon', { exact: true })).toBeVisible()
  await navigate(page, 'add')
  await page.locator('#memory-upload').setInputFiles('public/images/coffee.jpg')
  await expect
    .poll(() =>
      page
        .getByAltText('Your memory preview')
        .evaluate((image) => (image as HTMLImageElement).naturalWidth),
    )
    .toBeGreaterThan(0)
  await page.getByLabel(/Name this moment/).fill('Coffee, saved in the cloud')
  await page.getByRole('button', { name: 'Add to our scrapbook', exact: true }).click()
  await expect(
    page.getByRole('button', { name: 'Open memory: Coffee, saved in the cloud' }),
  ).toBeVisible()
  await navigate(page, 'story')
  await page
    .getByLabel('Dear little diary…')
    .fill('A shared little chapter, from two different screens.')
  await page.getByRole('button', { name: 'Save today’s story', exact: true }).click()
  await expect(page.getByRole('button', { name: 'Edit this story', exact: true })).toBeVisible()
  const [stored] = await db.query<{ document: ScrapbookData }>(
    'SELECT document FROM scrapbook_state WHERE id = 1',
  )
  expect(stored.document.memories[0].mediaUrl).toMatch(/^\/api\/media\//)
  const [bytes] = await db.query<{ size: number }>(
    'SELECT sum(octet_length(body))::integer AS size FROM scrapbook_media_chunks',
  )
  expect(bytes.size).toBeGreaterThan(10000)
  expect(
    await page.evaluate(async () =>
      (await indexedDB.databases()).some((database) => database.name === 'gelo-ayan-scrapbook'),
    ),
  ).toBe(false)
  const other = await browser.newContext({ baseURL: 'http://127.0.0.1:5173' })
  await attachApi(other)
  const second = await other.newPage()
  await second.goto('/')
  await expect(second.getByRole('heading', { name: 'Our little world, for keeps.' })).toBeVisible()
  await unlock(second)
  await expect(
    second.getByRole('button', { name: 'Open memory: Coffee, saved in the cloud' }),
  ).toBeVisible()
  await navigate(second, 'story')
  await expect(second.locator('.story-reader-content')).toContainText(
    'A shared little chapter, from two different screens.',
  )
  await expect(second.getByLabel('Dear little diary…')).toHaveCount(0)
  await other.close()
})

test('cloud video plays, backup includes actual bytes, and restoring uploads the media again', async ({
  page,
}) => {
  test.setTimeout(90000)
  await page.goto('/')
  await unlock(page)
  await navigate(page, 'add')
  await page.locator('#memory-upload').setInputFiles('public/examples/flower.mp4')
  await expect
    .poll(() =>
      page.getByLabel('Video preview').evaluate((node) => (node as HTMLVideoElement).readyState),
    )
    .toBeGreaterThan(0)
  await page.getByLabel(/Name this moment/).fill('A tiny cloud movie')
  await page.getByRole('button', { name: 'Add to our scrapbook', exact: true }).click()
  await page.getByRole('button', { name: 'Open memory: A tiny cloud movie' }).click()
  const video = page.getByRole('dialog', { name: 'A tiny cloud movie' }).locator('video')
  await video.evaluate(async (node) => {
    node.muted = true
    await node.play()
  })
  await expect.poll(() => video.evaluate((node) => node.currentTime)).toBeGreaterThan(0)
  await page.getByRole('button', { name: 'Close dialog', exact: true }).click()
  await page.getByRole('button', { name: 'Backups and storage', exact: true }).click()
  const settings = page.getByRole('dialog', { name: 'Keep our little world safe' })
  await expect(settings).toContainText('Saved in Neon')
  const [download] = await Promise.all([
    page.waitForEvent('download'),
    settings.getByRole('button', { name: 'Download a backup', exact: true }).click(),
  ])
  const contents = await readFile((await download.path())!, 'utf8')
  const backup = JSON.parse(contents) as ScrapbookData
  expect(backup.memories[0].mediaUrl).toMatch(/^data:video\/mp4;base64,/)
  const original = await readFile('public/examples/flower.mp4')
  expect(Buffer.from(backup.memories[0].mediaUrl.split(',')[1], 'base64')).toEqual(original)
  page.once('dialog', (dialog) => dialog.accept())
  await page.getByLabel('Choose a scrapbook backup').setInputFiles({
    name: 'cloud-backup.json',
    mimeType: 'application/json',
    buffer: Buffer.from(contents),
  })
  await expect(settings.getByRole('status')).toContainText('has been restored')
  await page.getByRole('button', { name: 'Close dialog', exact: true }).click()
  await page.reload()
  await navigate(page, 'memories')
  await expect(page.getByRole('button', { name: 'Open memory: A tiny cloud movie' })).toBeVisible()
})

test('an expired cloud session can be unlocked without losing the open story draft', async ({
  page,
  context,
}) => {
  await page.goto('/')
  await unlock(page)
  await navigate(page, 'story')
  await page.getByLabel('Dear little diary…').fill('A first cloud chapter.')
  await page.getByRole('button', { name: 'Save today’s story', exact: true }).click()
  await expect(page.getByRole('button', { name: 'Edit this story', exact: true })).toBeVisible()
  await page.getByRole('button', { name: 'Edit this story', exact: true }).click()
  await page
    .getByLabel('Dear little diary…')
    .fill('Please keep this unsaved chapter while I unlock again.')
  await context.clearCookies()
  await page.getByRole('button', { name: 'Update this story', exact: true }).click()
  const locked = page.getByRole('dialog', { name: 'Our little world, for keeps.' })
  await expect(locked).toBeVisible()
  await locked.getByLabel('Our scrapbook password').fill(TEST_PASSWORD)
  await locked.getByRole('button', { name: 'Unlock our scrapbook', exact: true }).click()
  await expect(locked).not.toBeVisible()
  await expect(page.getByLabel('Dear little diary…')).toHaveValue(
    'Please keep this unsaved chapter while I unlock again.',
  )
  await page.getByRole('button', { name: 'Update this story', exact: true }).click()
  await expect(page.getByRole('status').filter({ hasText: 'Safely saved to Neon' })).toBeVisible()
})

test('a misconfigured cloud backend never silently falls back to browser storage', async ({
  page,
  context,
}) => {
  await context.unroute('**/api/**')
  await context.route('**/api/**', (route) =>
    route.fulfill({
      status: 503,
      contentType: 'application/json',
      body: JSON.stringify({
        error: 'Cloud storage isn’t configured yet. Set the DATABASE_URL server secret.',
      }),
    }),
  )
  await page.goto('/')
  await expect(page.getByRole('alert')).toContainText('Cloud storage isn’t configured')
  await expect(page.getByRole('button', { name: 'Try again' })).toBeVisible()
  expect(
    await page.evaluate(async () =>
      (await indexedDB.databases()).some((database) => database.name === 'gelo-ayan-scrapbook'),
    ),
  ).toBe(false)
})

test('a story edited on another device cannot silently overwrite an open draft', async ({
  page,
}) => {
  await page.goto('/')
  await unlock(page)
  await navigate(page, 'story')
  await page.getByLabel('Dear little diary…').fill('The first shared page.')
  await page.getByRole('button', { name: 'Save today’s story', exact: true }).click()
  await expect(page.getByRole('button', { name: 'Edit this story', exact: true })).toBeVisible()
  await page.getByRole('button', { name: 'Edit this story', exact: true }).click()
  await page.getByLabel('Dear little diary…').fill('My unsaved version of our day.')
  const [row] = await db.query<{ document: ScrapbookData }>(
    'SELECT document FROM scrapbook_state WHERE id = 1',
  )
  row.document.stories[0].content = 'A newer page from the other device.'
  row.document.stories[0].updatedAt = new Date(Date.now() + 1000).toISOString()
  await db.query(
    'UPDATE scrapbook_state SET document = $1::jsonb, revision = revision + 1 WHERE id = 1',
    [JSON.stringify(row.document)],
  )
  await page.getByRole('button', { name: 'Update this story', exact: true }).click()
  await expect(page.getByRole('alert')).toContainText('changed on another device')
  await expect(page.getByLabel('Dear little diary…')).toHaveValue('My unsaved version of our day.')
  const [result] = await db.query<{ document: ScrapbookData }>(
    'SELECT document FROM scrapbook_state WHERE id = 1',
  )
  expect(result.document.stories[0].content).toBe('A newer page from the other device.')
})

test('the private unlock screen and cloud hero remain accessible on narrow screens', async ({
  page,
}) => {
  await page.goto('/')
  await expect(page.getByRole('heading', { name: 'Our little world, for keeps.' })).toBeVisible()
  await page.evaluate(() => document.fonts.ready)
  const locked = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21aa'])
    .analyze()
  expect(locked.violations).toEqual([])
  await unlock(page)
  await expect(page.locator('main > div')).toHaveCSS('opacity', '1')
  for (const width of [320, 390, 768, 1024, 1440]) {
    await page.setViewportSize({ width, height: 1000 })
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
      `cloud header/hero overflows at ${width}px`,
    ).toBe(true)
  }
  const opened = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21aa'])
    .analyze()
  expect(opened.violations).toEqual([])
})

test('HTML fallbacks and invalid session APIs never open a browser-only scrapbook', async ({
  page,
  context,
}) => {
  test.setTimeout(60000)
  await page.addInitScript(() => {
    Object.defineProperty(window, 'indexedDB', {
      configurable: true,
      get() {
        throw new Error('The app must never read a browser database.')
      },
    })
  })
  for (const response of [
    { status: 200, contentType: 'text/html', body: '<html><body>Vite SPA fallback</body></html>' },
    { status: 404, contentType: 'text/html', body: '<html><body>No API here</body></html>' },
    {
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        storage: 'local',
        authenticated: false,
        passwordChangeRequired: false,
      }),
    },
    { status: 200, contentType: 'application/json', body: JSON.stringify({ storage: 'neon' }) },
    {
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ storage: 'neon', authenticated: false }),
    },
    {
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ storage: 'neon', authenticated: false, passwordChangeRequired: true }),
    },
    { status: 200, contentType: 'application/json', body: 'null' },
    { status: 200, contentType: 'application/json', body: '{broken' },
  ]) {
    await context.unroute('**/api/**')
    await context.route('**/api/**', (route) => route.fulfill(response))
    await page.goto('/')
    await expect(page.getByRole('alert')).toContainText('Neon')
    await expect(page.getByRole('button', { name: 'Try again', exact: true })).toBeVisible()
    await expect(page.getByText('Saved to Neon', { exact: true })).toHaveCount(0)
    await expect(page.getByRole('button', { name: 'Add a memory', exact: true })).toHaveCount(0)
    await expect(page.getByText('Local demo', { exact: false })).toHaveCount(0)
  }
})

test('existing browser-only pages are neither loaded, erased, nor silently uploaded', async ({
  page,
}) => {
  await page.addInitScript((data) => {
    localStorage.setItem('gelo-ayan-memories-v1', JSON.stringify(data.memories))
    localStorage.setItem('gelo-ayan-stories-v1', JSON.stringify(data.stories))
    Object.defineProperty(window, 'indexedDB', {
      configurable: true,
      get() {
        throw new Error('Legacy browser data must stay untouched.')
      },
    })
  }, exampleScrapbook())
  await page.goto('/')
  await unlock(page)
  await expect(page.locator('main article')).toHaveCount(0)
  await expect(
    page.getByRole('heading', { name: 'The best pages are still unwritten.', exact: true }),
  ).toBeVisible()
  const [stored] = await db.query<{ document: ScrapbookData }>(
    'SELECT document FROM scrapbook_state WHERE id = 1',
  )
  expect(stored.document).toEqual({ version: 2, memories: [], stories: [] })
  const legacy = await page.evaluate(() =>
    JSON.parse(localStorage.getItem('gelo-ayan-memories-v1')!),
  )
  expect(legacy).toEqual(exampleScrapbook().memories)
})
