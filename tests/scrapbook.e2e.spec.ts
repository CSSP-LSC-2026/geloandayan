import AxeBuilder from '@axe-core/playwright'
import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { readFile } from 'node:fs/promises'
import { dateOffset, formatDate } from '../src/lib/prompts'
import { exampleScrapbook } from './fixtures/scrapbook'
import { createTestCloud, failStateWrites, unlock, WRITE_ERROR } from './helpers/cloud'
import type { TestCloud } from './helpers/cloud'

type Destination = 'home' | 'memories' | 'story' | 'add'
async function navigate(page: Page, destination: Destination) {
  await expect(
    page.getByRole('button', { name: 'Gelo & Ayan scrapbook home', exact: true }),
  ).toBeVisible()
  const desktop = page.getByRole('navigation', { name: 'Main navigation', exact: true })
  const isDesktop = await desktop.isVisible()
  const labels = {
    home: 'Home',
    memories: isDesktop ? 'Our memories' : 'Memories',
    story: isDesktop ? 'Daily stories' : 'Stories',
    add: isDesktop ? 'Add a memory' : 'Add',
  }
  const nav = isDesktop ? desktop : page.getByRole('navigation', { name: 'Mobile navigation' })
  await nav.getByRole('button', { name: labels[destination], exact: true }).click()
}
async function today(page: Page) {
  return page.evaluate(() => {
    const d = new Date()
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
  })
}
const errors = new WeakMap<Page, string[]>()
let backend: TestCloud
test.beforeAll(async () => {
  backend = await createTestCloud()
})
test.afterAll(async () => {
  await backend.close()
})
test.beforeEach(async ({ page, context }) => {
  await backend.reset(exampleScrapbook())
  await backend.attach(context)
  const collected: string[] = []
  errors.set(page, collected)
  page.on('pageerror', (error) => collected.push(error.message))
  await page.goto('/')
  await unlock(page)
  await expect(page.getByRole('heading', { name: 'Gelo & Ayan', exact: true })).toBeVisible()
  await page.evaluate(() => document.fonts.ready)
})
test.afterEach(async ({ page }) => {
  expect(errors.get(page)).toEqual([])
})

test('home, search, filters, favorites, and keyboard-friendly memory dialogs', async ({
  page,
}, testInfo) => {
  await expect(page.locator('main article')).toHaveCount(3)
  expect(
    await page
      .locator('main img')
      .evaluateAll((images) =>
        images.every((image) => (image as HTMLImageElement).naturalWidth > 0),
      ),
  ).toBeTruthy()
  await page.screenshot({ path: testInfo.outputPath('home.png'), fullPage: true })
  await navigate(page, 'memories')
  await expect(page.getByRole('heading', { name: 'Our memories, all here.' })).toBeVisible()
  await page.getByRole('button', { name: /^Photos,/ }).click()
  await expect(page.locator('main article')).toHaveCount(2)
  await page.getByLabel('Search memories').fill('  COFFEE  ')
  await expect(page.locator('main article')).toHaveCount(1)
  const card = page.getByRole('button', { name: 'Open memory: Two cups, one happy place' })
  await card.focus()
  await card.press('Enter')
  const dialog = page.getByRole('dialog', { name: 'Two cups, one happy place' })
  await expect(dialog).toBeVisible()
  await dialog.getByRole('button', { name: 'Add to favorites' }).click()
  await expect(dialog.getByRole('button', { name: 'Remove from favorites' })).toHaveAttribute(
    'aria-pressed',
    'true',
  )
  await page.keyboard.press('Escape')
  await expect(dialog).not.toBeVisible()
  await expect(card).toBeFocused()
  await page.getByRole('button', { name: 'Clear search' }).click()
  await page.getByRole('button', { name: /^Favorites,/ }).click()
  await expect(page.locator('main article')).toHaveCount(2)
  await page.getByLabel('Search memories').fill('a moment that is not here')
  await expect(page.getByRole('heading', { name: 'That little moment is hiding.' })).toBeVisible()
  await page.getByRole('button', { name: 'Show all memories' }).click()
  await expect(page.locator('main article')).toHaveCount(3)
  await page.getByLabel('Sort memories').selectOption('old')
  await expect(page.locator('main article').first()).toContainText('The little things in motion')
})

test('uploads a real photo, saves its details, survives reload, and confirms deletion', async ({
  page,
}) => {
  await navigate(page, 'add')
  await page.locator('#memory-upload').setInputFiles('public/images/coffee.jpg')
  await expect(page.getByAltText('Your memory preview')).toBeVisible()
  await expect
    .poll(() =>
      page
        .getByAltText('Your memory preview')
        .evaluate((img) => (img as HTMLImageElement).naturalWidth),
    )
    .toBeGreaterThan(0)
  await page.getByLabel(/Name this moment/).fill('Our test memory')
  await page.getByLabel(/A little caption/).fill('A moment worth a whole page.')
  await page.getByText('Make it extra personal', { exact: true }).click()
  await page
    .getByLabel('The story behind it')
    .fill('We made a scrapbook and kept our favorite coffee photo.')
  await page.getByLabel('Where were we?').fill('San Fernando')
  await page.getByLabel('Tags', { exact: true }).fill('coffee, favorite, coffee')
  await page.getByLabel('Added by', { exact: true }).selectOption('Ayan')
  await page.getByLabel('A favorite little moment').check()
  await page.getByRole('button', { name: 'Add to our scrapbook', exact: true }).click()
  await expect(page.getByRole('heading', { name: 'Our memories, all here.' })).toBeVisible()
  await expect(page.locator('main article')).toHaveCount(4)
  await page.reload()
  await expect(page.getByRole('heading', { name: 'Gelo & Ayan', exact: true })).toBeVisible()
  await navigate(page, 'memories')
  await page.getByLabel('Search memories').fill('San Fernando')
  await expect(page.locator('main article')).toHaveCount(1)
  await page.getByRole('button', { name: 'Open memory: Our test memory' }).click()
  const dialog = page.getByRole('dialog', { name: 'Our test memory' })
  await expect(dialog).toContainText('We made a scrapbook and kept our favorite coffee photo.')
  await expect(dialog).toContainText('Added by Ayan')
  await expect(dialog.getByText('#coffee', { exact: true })).toHaveCount(1)
  page.once('dialog', (d) => d.dismiss())
  await dialog.getByRole('button', { name: 'Remove memory', exact: true }).click()
  await expect(dialog).toBeVisible()
  page.once('dialog', (d) => d.accept())
  await dialog.getByRole('button', { name: 'Remove memory', exact: true }).click()
  await expect(dialog).not.toBeVisible()
  await expect(page.getByRole('heading', { name: 'That little moment is hiding.' })).toBeVisible()
})

test('uploads and plays a video memory with native video controls', async ({ page }) => {
  await navigate(page, 'add')
  await page.locator('#memory-upload').setInputFiles('public/examples/flower.mp4')
  const preview = page.getByLabel('Video preview')
  await expect(preview).toBeVisible()
  await expect
    .poll(() => preview.evaluate((video) => (video as HTMLVideoElement).readyState))
    .toBeGreaterThan(0)
  await page.getByLabel(/Name this moment/).fill('Our tiny film')
  await page.getByRole('button', { name: 'Add to our scrapbook', exact: true }).click()
  await expect(page.getByRole('heading', { name: 'Our memories, all here.' })).toBeVisible()
  await page.getByRole('button', { name: /^Videos,/ }).click()
  await expect(page.locator('main article')).toHaveCount(2)
  await page.getByRole('button', { name: 'Open memory: Our tiny film' }).click()
  const video = page.getByRole('dialog', { name: 'Our tiny film' }).locator('video')
  await expect(video).toHaveAttribute('controls', '')
  await video.evaluate(async (node) => {
    node.muted = true
    await node.play()
  })
  await expect.poll(() => video.evaluate((node) => node.currentTime)).toBeGreaterThan(0)
  await page.keyboard.press('Escape')
  await page.reload()
  await navigate(page, 'memories')
  await page.getByRole('button', { name: /^Videos,/ }).click()
  await expect(page.locator('main article')).toHaveCount(2)
})

test('writes, reopens, edits and deletes daily stories without losing unsaved thoughts', async ({
  page,
}) => {
  const day = await today(page)
  await navigate(page, 'story')
  await page.getByLabel(/Name this day/).fill('A day for our little book')
  await page.getByLabel('Dear little diary…').fill('Today we started keeping the little things.')
  await page.getByLabel('Written by').selectOption('Gelo')
  await page.getByRole('button', { name: 'Save today’s story', exact: true }).click()
  await expect(page.getByRole('button', { name: 'Edit this story' })).toBeVisible()
  await navigate(page, 'home')
  await expect(
    page.getByRole('heading', { name: 'A day for our little book', exact: true }),
  ).toBeVisible()
  await navigate(page, 'story')
  await expect(page.locator('.story-reader')).toContainText('A day for our little book')
  await expect(page.getByLabel('Dear little diary…')).toHaveCount(0)
  await page.getByRole('button', { name: 'Edit this story', exact: true }).click()
  await expect(page.getByLabel(/Name this day/)).toHaveValue('A day for our little book')
  await expect(page.getByLabel('Dear little diary…')).toHaveValue(
    'Today we started keeping the little things.',
  )
  await page.getByLabel('Dear little diary…').fill('An updated little story — still ours.')
  const previousDay = page.getByRole('button', {
    name: `${formatDate(dateOffset(day, -1))}, story written`,
    exact: true,
  })
  page.once('dialog', (d) => d.dismiss())
  await previousDay.click()
  await expect(page.getByLabel('Dear little diary…')).toHaveValue(
    'An updated little story — still ours.',
  )
  await page.getByRole('button', { name: 'Update this story' }).click()
  await page.reload()
  await navigate(page, 'story')
  await expect(page.locator('.story-reader-content')).toContainText(
    'An updated little story — still ours.',
  )
  await previousDay.click()
  await expect(page.locator('.story-reader')).toContainText('The ordinary kind of wonderful')
  await expect(page.getByLabel('Dear little diary…')).toHaveCount(0)
  await page.getByRole('button', { name: 'Back to today’s page' }).click()
  await expect(page.locator('.story-reader')).toContainText('A day for our little book')
  await page.getByRole('button', { name: 'Edit this story', exact: true }).click()
  page.once('dialog', (d) => d.accept())
  await page.getByRole('button', { name: 'Delete story', exact: true }).click()
  await expect(page.getByLabel('Dear little diary…')).toHaveValue('')
  await expect(page.getByRole('button', { name: 'Save today’s story', exact: true })).toBeVisible()
})

test('exports a backup, clears only examples, validates imports, and restores the scrapbook', async ({
  page,
}) => {
  await page.getByRole('button', { name: 'Backups and storage', exact: true }).click()
  const dialog = page.getByRole('dialog', { name: 'Keep our little world safe' })
  await expect(dialog).toContainText('Saved in Neon · shared across devices')
  const [download] = await Promise.all([
    page.waitForEvent('download'),
    dialog.getByRole('button', { name: 'Download a backup', exact: true }).click(),
  ])
  const contents = await readFile((await download.path())!, 'utf8')
  const backup = JSON.parse(contents)
  expect(backup.memories).toHaveLength(3)
  expect(backup.stories).toHaveLength(1)
  page.once('dialog', (d) => d.accept())
  await dialog.getByRole('button', { name: 'Remove the example pages', exact: true }).click()
  await expect(dialog.getByRole('status')).toContainText('A fresh page')
  await page.getByRole('button', { name: 'Close dialog', exact: true }).click()
  await expect(
    page.getByRole('heading', { name: 'The best pages are still unwritten.' }),
  ).toBeVisible()
  await page.getByRole('button', { name: 'Backups and storage', exact: true }).click()
  await page.getByLabel('Choose a scrapbook backup').setInputFiles({
    name: 'broken.json',
    mimeType: 'application/json',
    buffer: Buffer.from(
      '{"version":2,"memories":[{"mediaUrl":"javascript:alert(1)"}],"stories":[]}',
    ),
  })
  await expect(dialog.getByRole('alert')).toContainText('isn’t a valid')
  page.once('dialog', (d) => d.accept())
  await page.getByLabel('Choose a scrapbook backup').setInputFiles({
    name: 'our-backup.json',
    mimeType: 'application/json',
    buffer: Buffer.from(contents),
  })
  await expect(dialog.getByRole('status')).toContainText('has been restored')
  await page.getByRole('button', { name: 'Close dialog', exact: true }).click()
  await expect(page.locator('main article')).toHaveCount(3)
  await page.reload()
  await expect(page.locator('main article')).toHaveCount(3)
})

test('validates uploads and links and warns before leaving an unsaved page', async ({ page }) => {
  await navigate(page, 'add')
  await page.locator('#memory-upload').setInputFiles({
    name: 'not-a-photo.txt',
    mimeType: 'text/plain',
    buffer: Buffer.from('not an image'),
  })
  await expect(page.getByRole('alert')).toContainText('Please choose a JPG')
  await page.getByText('Use a link instead', { exact: true }).click()
  await page.getByLabel('Direct media URL').fill('javascript:alert(1)')
  await page.getByRole('button', { name: 'Use link', exact: true }).click()
  await expect(page.getByRole('alert')).toContainText('direct, public')
  await page.getByLabel(/Name this moment/).fill('A thought we haven’t saved')
  page.once('dialog', (d) => d.dismiss())
  await navigate(page, 'home')
  await expect(page.getByLabel(/Name this moment/)).toHaveValue('A thought we haven’t saved')
  await page.getByRole('button', { name: 'Backups and storage', exact: true }).click()
  await expect(page.getByRole('button', { name: 'Restore from a backup' })).toBeDisabled()
  await page.getByRole('button', { name: 'Close dialog', exact: true }).click()
  page.once('dialog', (d) => d.accept())
  await navigate(page, 'home')
  await expect(page.getByRole('heading', { name: 'Gelo & Ayan', exact: true })).toBeVisible()
})

test('all main views are accessible and stay within a narrow screen', async ({
  page,
}, testInfo) => {
  for (const destination of ['home', 'memories', 'story', 'add'] as const) {
    await navigate(page, destination)
    await expect(page.locator('main h1')).toBeVisible()
    await page.evaluate(() => document.fonts.ready)
    await expect(page.locator('main > div')).toHaveCSS('opacity', '1')
    const results = await new AxeBuilder({ page })
      .withTags(['wcag2a', 'wcag2aa', 'wcag21aa'])
      .analyze()
    expect(
      results.violations,
      `${destination}: ${JSON.stringify(results.violations.map((v) => ({ rule: v.id, nodes: v.nodes.map((n) => n.html) })))}`,
    ).toEqual([])
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
      `${destination} overflows`,
    ).toBeTruthy()
    await page.screenshot({ path: testInfo.outputPath(`${destination}.png`), fullPage: true })
  }
  if (testInfo.project.name === 'mobile') {
    await page.setViewportSize({ width: 320, height: 700 })
    for (const destination of ['home', 'memories', 'story', 'add'] as const) {
      await navigate(page, destination)
      await expect(page.locator('main h1')).toBeVisible()
      expect(
        await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
        `${destination} overflows at 320px`,
      ).toBeTruthy()
    }
  }
})

test('a Neon write failure keeps the draft and never claims the upload was saved', async ({
  page,
}) => {
  await navigate(page, 'add')
  await page.locator('#memory-upload').setInputFiles('public/images/coffee.jpg')
  await expect
    .poll(() =>
      page
        .getByAltText('Your memory preview')
        .evaluate((img) => (img as HTMLImageElement).naturalWidth),
    )
    .toBeGreaterThan(0)
  await page.getByLabel(/Name this moment/).fill('A draft when Neon is unavailable')
  await failStateWrites(page)
  await page.getByRole('button', { name: 'Add to our scrapbook', exact: true }).click()
  await expect(page.getByRole('alert')).toContainText(WRITE_ERROR)
  await expect(page.getByLabel(/Name this moment/)).toHaveValue('A draft when Neon is unavailable')
  await expect(
    page.getByRole('button', { name: 'Add to our scrapbook', exact: true }),
  ).toBeEnabled()
  page.once('dialog', (dialog) => dialog.accept())
  await navigate(page, 'memories')
  await expect(page.locator('main article')).toHaveCount(3)
})

test('changes made from two tabs do not overwrite each other', async ({ page, context }) => {
  const otherTab = await context.newPage()
  await otherTab.goto('/')
  await expect(otherTab.getByRole('heading', { name: 'Gelo & Ayan', exact: true })).toBeVisible()
  await navigate(otherTab, 'memories')
  await otherTab
    .getByRole('button', { name: 'Favorite Two cups, one happy place', exact: true })
    .click()
  await expect(
    otherTab.getByRole('button', { name: 'Unfavorite Two cups, one happy place', exact: true }),
  ).toHaveAttribute('aria-pressed', 'true')
  await navigate(page, 'story')
  await page
    .getByLabel('Dear little diary…')
    .fill('A new page, while the other tab saves a favorite.')
  await page.getByRole('button', { name: 'Save today’s story', exact: true }).click()
  await expect(page.getByRole('button', { name: 'Edit this story' })).toBeVisible()
  await navigate(page, 'memories')
  await expect(
    page.getByRole('button', { name: 'Unfavorite Two cups, one happy place', exact: true }),
  ).toHaveAttribute('aria-pressed', 'true')
  await otherTab.close()
})

test('blocked browser databases do not prevent reading or saving to Neon', async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(window, 'indexedDB', {
      get() {
        throw new DOMException('Browser storage is blocked', 'SecurityError')
      },
    })
  })
  await page.reload()
  await expect(page.getByRole('heading', { name: 'Gelo & Ayan', exact: true })).toBeVisible()
  await expect(page.getByText('Saved to Neon', { exact: true })).toBeVisible()
  await navigate(page, 'story')
  await page.getByLabel('Dear little diary…').fill('Saved in Neon, without a browser database.')
  await page.getByRole('button', { name: 'Save today’s story', exact: true }).click()
  await expect(page.getByRole('button', { name: 'Edit this story', exact: true })).toBeVisible()
  await page.reload()
  await navigate(page, 'story')
  await expect(page.locator('.story-reader-content')).toContainText(
    'Saved in Neon, without a browser database.',
  )
  await expect(page.getByLabel('Dear little diary…')).toHaveCount(0)
})

test('hero text and photo captions never overlap at phone, tablet and desktop widths', async ({
  page,
}, testInfo) => {
  for (const width of [320, 360, 390, 479, 640, 768, 820, 860, 1024, 1280, 1440]) {
    await page.setViewportSize({ width, height: 1000 })
    await page.evaluate(() => document.fonts.ready)
    const layout = await page.evaluate(() => {
      const rect = (selector: string) => {
        const box = document.querySelector(selector)!.getBoundingClientRect()
        return { top: box.top, bottom: box.bottom, left: box.left, right: box.right }
      }
      return {
        title: rect('.cover-title'),
        subtitle: rect('.cover-subtitle'),
        description: rect('.cover-description'),
        actions: rect('.cover-actions'),
        note: rect('.cover-note'),
        copy: rect('.cover-copy'),
        art: rect('.cover-art'),
        front: rect('.cover-photo-front .cover-caption'),
        back: rect('.cover-photo-back .cover-caption'),
        frontPhoto: rect('.cover-photo-front'),
        stamp: rect('.love-stamp'),
        stampLabel: rect('.love-stamp-label'),
        overflow: document.documentElement.scrollWidth > innerWidth,
      }
    })
    expect(layout.title.bottom, `title/subtitle at ${width}px`).toBeLessThanOrEqual(
      layout.subtitle.top - 4,
    )
    expect(layout.subtitle.bottom, `subtitle/body at ${width}px`).toBeLessThanOrEqual(
      layout.description.top - 8,
    )
    expect(layout.description.bottom, `body/actions at ${width}px`).toBeLessThanOrEqual(
      layout.actions.top - 8,
    )
    expect(layout.actions.bottom, `actions/note at ${width}px`).toBeLessThanOrEqual(
      layout.note.top - 8,
    )
    if (width >= 1024)
      expect(layout.copy.right, `copy/photos at ${width}px`).toBeLessThan(layout.art.left)
    else
      expect(layout.copy.bottom, `stacked copy/photos at ${width}px`).toBeLessThan(layout.art.top)
    const captionsOverlap =
      layout.front.left < layout.back.right &&
      layout.front.right > layout.back.left &&
      layout.front.top < layout.back.bottom &&
      layout.front.bottom > layout.back.top
    expect(captionsOverlap, `photo captions overlap at ${width}px`).toBe(false)
    expect(layout.stampLabel.left, `stamp label left at ${width}px`).toBeGreaterThan(
      layout.stamp.left,
    )
    expect(layout.stampLabel.right, `stamp label right at ${width}px`).toBeLessThan(
      layout.stamp.right,
    )
    expect(layout.stampLabel.bottom, `stamp label bottom at ${width}px`).toBeLessThan(
      layout.stamp.bottom,
    )
    expect(layout.stamp.bottom, `stamp/photo overlap at ${width}px`).toBeLessThan(
      layout.frontPhoto.top,
    )
    expect(layout.overflow, `page overflows at ${width}px`).toBe(false)
  }
  await page.setViewportSize({
    width: testInfo.project.name === 'mobile' ? 390 : 1440,
    height: 1000,
  })
  await page.screenshot({ path: testInfo.outputPath('hero-fixed.png'), fullPage: true })
})
