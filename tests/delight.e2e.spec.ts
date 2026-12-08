import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { exampleScrapbook } from './fixtures/scrapbook'
import { createTestCloud, failStateWrites, unlock, WRITE_ERROR } from './helpers/cloud'
import type { TestCloud } from './helpers/cloud'

// Unlike the main accessibility suite, exercise the actual animated experience.
test.use({ reducedMotion: 'no-preference' })

interface FeedbackTrace {
  contexts: number
  tones: number
  rustles: number
  suspends: number
  bursts: number
}
declare global {
  interface Window {
    feedbackTrace: FeedbackTrace
  }
}

async function instrument(page: Page) {
  await page.addInitScript(() => {
    const trace = { contexts: 0, tones: 0, rustles: 0, suspends: 0, bursts: 0 }
    window.feedbackTrace = trace
    const NativeContext = window.AudioContext
    window.AudioContext = class extends NativeContext {
      constructor(options?: AudioContextOptions) {
        super(options)
        trace.contexts++
      }
      createOscillator() {
        const node = super.createOscillator()
        const start = node.start.bind(node)
        node.start = (when?: number) => {
          trace.tones++
          start(when)
        }
        return node
      }
      createBufferSource() {
        const node = super.createBufferSource()
        const start = node.start.bind(node)
        node.start = (when?: number, offset?: number, duration?: number) => {
          trace.rustles++
          start(when, offset, duration)
        }
        return node
      }
      suspend() {
        trace.suspends++
        return super.suspend()
      }
    }
    new MutationObserver((changes) => {
      for (const change of changes)
        for (const node of change.addedNodes) {
          if (node instanceof Element && node.matches('.delight-layer')) trace.bursts++
        }
    }).observe(document, { childList: true, subtree: true })
  })
}
async function open(page: Page) {
  await page.goto('/')
  await unlock(page)
  await expect(page.getByRole('heading', { name: 'Gelo & Ayan', exact: true })).toBeVisible()
  await page.evaluate(() => document.fonts.ready)
}
async function navigate(page: Page, destination: 'memories' | 'story' | 'add') {
  await expect(
    page.getByRole('button', { name: 'Gelo & Ayan scrapbook home', exact: true }),
  ).toBeVisible()
  const wide = await page
    .getByRole('navigation', { name: 'Main navigation', exact: true })
    .isVisible()
  const nav = page.getByRole('navigation', {
    name: wide ? 'Main navigation' : 'Mobile navigation',
    exact: true,
  })
  const labels = {
    memories: wide ? 'Our memories' : 'Memories',
    story: wide ? 'Daily stories' : 'Stories',
    add: wide ? 'Add a memory' : 'Add',
  }
  await nav.getByRole('button', { name: labels[destination], exact: true }).click()
  await expect(page.locator('main h1')).toBeVisible()
}
const trace = (page: Page) => page.evaluate(() => window.feedbackTrace)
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
  await instrument(page)
})
test.afterEach(async ({ page }) => {
  expect(errors.get(page)).toEqual([])
})

test('floating scrapbook, keyboard heart bursts, and a persistent animation pause', async ({
  page,
}, testInfo) => {
  await open(page)
  const controls = page.getByRole('button', { name: 'Playful animations', exact: true })
  await expect(controls).toHaveAttribute('aria-pressed', 'true')
  await expect(page.locator('.cover-photo-front')).toHaveCSS('animation-name', 'photo-float')
  await expect(page.locator('.cover-twinkle')).toHaveCSS('animation-name', 'soft-twinkle')
  await page.screenshot({ path: testInfo.outputPath('home-playful.png'), fullPage: true })
  const love = page.getByRole('button', { name: 'Send a little love', exact: true })
  await love.focus()
  await love.press('Enter')
  const burst = page.locator('.delight-layer')
  await expect(burst).toHaveAttribute('aria-hidden', 'true')
  await expect(burst).toHaveCSS('pointer-events', 'none')
  await expect(burst.locator('.delight-petal')).toHaveCount(8)
  await expect(burst.locator('.delight-petal').first()).toHaveCSS('opacity', '1')
  await expect(love).toBeFocused()
  await page.screenshot({ path: testInfo.outputPath('little-love.png') })
  await expect(burst).toHaveCount(0)
  expect((await trace(page)).contexts).toBe(0)
  await controls.click()
  await expect(controls).toHaveAttribute('aria-pressed', 'false')
  await expect(page.locator('.cover-photo-front')).toHaveCSS('animation-name', 'none')
  await love.click()
  await expect(burst).toHaveCount(0)
  await page.reload()
  await expect(controls).toHaveAttribute('aria-pressed', 'false')
  await controls.click()
  await expect(page.locator('.cover-photo-front')).toHaveCSS('animation-name', 'photo-float')
  for (const width of [320, 390, 768, 1024, 1440]) {
    await page.setViewportSize({ width, height: 1000 })
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
      `animated page at ${width}px`,
    ).toBe(true)
  }
})

test('sound is opt-in, quiet on reload, interactive after activation, and instantly mutable', async ({
  page,
}) => {
  await open(page)
  const toggle = page.getByRole('button', { name: 'Sound effects', exact: true })
  const love = page.getByRole('button', { name: 'Send a little love', exact: true })
  await expect(toggle).toHaveAttribute('aria-pressed', 'false')
  await love.click()
  expect((await trace(page)).contexts).toBe(0)
  await toggle.focus()
  await toggle.press('Enter')
  await expect(toggle).toHaveAttribute('aria-pressed', 'true')
  await expect.poll(async () => (await trace(page)).tones).toBeGreaterThanOrEqual(3)
  expect((await trace(page)).contexts).toBe(1)
  await page.reload()
  await expect(toggle).toHaveAttribute('aria-pressed', 'true')
  // A saved preference is not permission for autoplay or AudioContext creation.
  expect((await trace(page)).contexts).toBe(0)
  await love.click()
  await expect.poll(async () => (await trace(page)).tones).toBeGreaterThanOrEqual(3)
  await page.waitForTimeout(120) // The deliberate 90ms audio spam guard.
  await navigate(page, 'memories')
  await expect.poll(async () => (await trace(page)).rustles).toBeGreaterThan(0)
  await toggle.click()
  await expect(toggle).toHaveAttribute('aria-pressed', 'false')
  const muted = (await trace(page)).tones
  await page.getByRole('button', { name: 'Gelo & Ayan scrapbook home', exact: true }).click()
  await love.click()
  expect((await trace(page)).tones).toBe(muted)
  expect((await trace(page)).suspends).toBeGreaterThan(0)
  await page.reload()
  await expect(toggle).toHaveAttribute('aria-pressed', 'false')
  expect((await trace(page)).contexts).toBe(0)
})

test('follows live reduced-motion changes without disabling optional sound', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await open(page)
  const controls = page.getByRole('button', { name: 'Playful animations', exact: true })
  await expect(controls).toBeDisabled()
  await expect(controls).toHaveText('Motion reduced')
  await expect(page.locator('.cover-photo-front')).toHaveCSS('animation-name', 'none')
  await page.getByRole('button', { name: 'Send a little love', exact: true }).click()
  expect((await trace(page)).bursts).toBe(0)
  await page.getByRole('button', { name: 'Sound effects', exact: true }).click()
  await expect.poll(async () => (await trace(page)).tones).toBeGreaterThanOrEqual(3)
  await page.emulateMedia({ reducedMotion: 'no-preference' })
  await expect(controls).toBeEnabled()
  await expect(controls).toHaveAttribute('aria-pressed', 'true')
  await expect(page.locator('.cover-photo-front')).toHaveCSS('animation-name', 'photo-float')
  // Observe a short-lived effect immediately; waiting for unrelated scheduled
  // navigations can outlast the intentionally bounded 1.4-second burst.
  await page
    .getByRole('button', { name: 'Send a little love', exact: true })
    .click({ noWaitAfter: true })
  await expect(page.locator('.delight-layer')).toHaveCount(1)
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await expect(page.locator('.delight-layer')).toHaveCount(0)
  await expect(page.locator('.cover-photo-front')).toHaveCSS('animation-name', 'none')
})

test('celebrates persisted favorites, including inside native dialogs, but not rejected favorites', async ({
  page,
}, testInfo) => {
  await open(page)
  await navigate(page, 'memories')
  await page
    .getByRole('button', { name: 'Favorite Two cups, one happy place', exact: true })
    .click()
  await expect(
    page.getByRole('button', { name: 'Unfavorite Two cups, one happy place', exact: true }),
  ).toHaveAttribute('aria-pressed', 'true')
  await expect(page.locator('.delight-layer .delight-petal')).toHaveCount(8)
  await expect(page.locator('.delight-layer')).toHaveCount(0)
  await page
    .getByRole('button', { name: 'Open memory: Two cups, one happy place', exact: true })
    .click()
  const dialog = page.getByRole('dialog', { name: 'Two cups, one happy place', exact: true })
  await dialog.getByRole('button', { name: 'Remove from favorites', exact: true }).click()
  await dialog.getByRole('button', { name: 'Add to favorites', exact: true }).click()
  await expect(dialog.locator('.delight-layer .delight-petal')).toHaveCount(8)
  await page.screenshot({ path: testInfo.outputPath('dialog-hearts.png') })
  await page.keyboard.press('Escape')
  await expect(dialog).not.toBeVisible()
  await expect(page.locator('.delight-layer')).toHaveCount(0)
  const before = (await trace(page)).bursts
  await failStateWrites(page)
  await page
    .getByRole('button', { name: 'Favorite The little things in motion', exact: true })
    .click()
  await expect(page.getByRole('alert')).toContainText(WRITE_ERROR)
  await expect(
    page.getByRole('button', { name: 'Favorite The little things in motion', exact: true }),
  ).toHaveAttribute('aria-pressed', 'false')
  expect((await trace(page)).bursts).toBe(before)
})

test('only successful memory and diary saves get confetti and happy chimes', async ({ page }) => {
  await open(page)
  await page.getByRole('button', { name: 'Sound effects', exact: true }).click()
  await navigate(page, 'add')
  await page.locator('#memory-upload').setInputFiles('public/images/coffee.jpg')
  await expect
    .poll(() =>
      page
        .getByAltText('Your memory preview')
        .evaluate((img) => (img as HTMLImageElement).naturalWidth),
    )
    .toBeGreaterThan(0)
  await expect.poll(async () => (await trace(page)).rustles).toBeGreaterThanOrEqual(2)
  await page.getByLabel(/Name this moment/).fill('A happy new page')
  await failStateWrites(page, true)
  const before = (await trace(page)).bursts
  await page.getByRole('button', { name: 'Add to our scrapbook', exact: true }).click()
  await expect(page.getByRole('alert')).toContainText(WRITE_ERROR)
  expect((await trace(page)).bursts).toBe(before)
  await expect(page.getByLabel(/Name this moment/)).toHaveValue('A happy new page')
  const tones = (await trace(page)).tones
  await page.getByRole('button', { name: 'Add to our scrapbook', exact: true }).click()
  await expect(
    page.getByRole('heading', { name: 'Our memories, all here.', exact: true }),
  ).toBeVisible()
  await expect(page.locator('.delight-layer .delight-petal')).toHaveCount(12)
  expect((await trace(page)).tones).toBeGreaterThanOrEqual(tones + 4)
  await expect(page.locator('.delight-layer')).toHaveCount(0)
  await navigate(page, 'story')
  await page
    .getByLabel('Dear little diary…')
    .fill('Today we made our scrapbook a little more magical.')
  await page.getByRole('button', { name: 'Save today’s story', exact: true }).click()
  await expect(page.getByRole('button', { name: 'Edit this story', exact: true })).toBeVisible()
  await expect(page.locator('.delight-layer .delight-petal')).toHaveCount(12)
})

test('does not interrupt video playback and suspends when the page is hidden', async ({ page }) => {
  await open(page)
  await page.getByRole('button', { name: 'Sound effects', exact: true }).click()
  await navigate(page, 'add')
  await page.locator('#memory-upload').setInputFiles('public/examples/flower.mp4')
  const video = page.getByLabel('Video preview', { exact: true })
  await expect
    .poll(() => video.evaluate((node) => (node as HTMLVideoElement).readyState))
    .toBeGreaterThan(0)
  await video.evaluate(async (node) => {
    const media = node as HTMLVideoElement
    media.muted = true
    await media.play()
    media.muted = false
  })
  const before = await trace(page)
  // Controls still work, but changing a field must not compete with the film.
  await page.getByText('Make it extra personal', { exact: true }).click()
  await page.getByLabel('Added by', { exact: true }).selectOption('Ayan')
  expect((await trace(page)).tones).toBe(before.tones)
  await expect
    .poll(() => video.evaluate((node) => (node as HTMLVideoElement).currentTime))
    .toBeGreaterThan(0)
  await video.evaluate((node) => (node as HTMLVideoElement).pause())
  await page.getByText('Make it extra personal', { exact: true }).click()
  await expect.poll(async () => (await trace(page)).tones).toBeGreaterThan(before.tones)
  const suspends = (await trace(page)).suspends
  await page.evaluate(() => {
    Object.defineProperty(document, 'visibilityState', { configurable: true, value: 'hidden' })
    document.dispatchEvent(new Event('visibilitychange'))
  })
  await expect.poll(async () => (await trace(page)).suspends).toBeGreaterThan(suspends)
  await expect(page.locator('html')).toHaveAttribute('data-page-visible', 'false')
  expect(await page.locator('.animate-spin').count()).toBe(0)
  await page.evaluate(() => {
    Object.defineProperty(document, 'visibilityState', { configurable: true, value: 'visible' })
    document.dispatchEvent(new Event('visibilitychange'))
  })
})

test('unsupported audio and blocked preference storage never prevent using the scrapbook', async ({
  page,
}) => {
  await page.addInitScript(() => {
    Object.defineProperty(window, 'AudioContext', { configurable: true, value: undefined })
    Object.defineProperty(window, 'webkitAudioContext', { configurable: true, value: undefined })
    const get = Storage.prototype.getItem
    Storage.prototype.getItem = function (key) {
      if (key === 'gelo-ayan-delight-v1')
        throw new DOMException('Preferences blocked', 'SecurityError')
      return get.call(this, key)
    }
    const original = Storage.prototype.setItem
    Storage.prototype.setItem = function (key, value) {
      if (key === 'gelo-ayan-delight-v1')
        throw new DOMException('Preferences blocked', 'SecurityError')
      original.call(this, key, value)
    }
  })
  await open(page)
  const toggle = page.getByRole('button', { name: 'Sound effects', exact: true })
  await toggle.click()
  await expect(toggle).toHaveAttribute('aria-pressed', 'false')
  await expect(toggle).toBeEnabled()
  await expect(page.getByRole('status')).toContainText('Sounds aren’t available')
  await navigate(page, 'story')
  await page
    .getByLabel('Dear little diary…')
    .fill('All our little moments still work without audio.')
  await page.getByRole('button', { name: 'Save today’s story', exact: true }).click()
  await expect(page.getByRole('button', { name: 'Edit this story', exact: true })).toBeVisible()
})

test('a browser that never resolves audio activation cannot strand the sound toggle', async ({
  page,
}) => {
  await page.addInitScript(() => {
    // Simulate a restricted mobile/webview AudioContext rather than a missing API.
    Object.defineProperty(window.AudioContext.prototype, 'state', {
      configurable: true,
      get: () => 'suspended',
    })
    window.AudioContext.prototype.resume = () => new Promise(() => {})
  })
  await open(page)
  const toggle = page.getByRole('button', { name: 'Sound effects', exact: true })
  await toggle.click()
  await expect(page.getByRole('status')).toContainText('Sounds aren’t available')
  await expect(toggle).toBeEnabled()
  await expect(toggle).toHaveAttribute('aria-pressed', 'false')
  await page.getByRole('button', { name: 'Playful animations', exact: true }).click()
  await expect(page.locator('.cover-photo-front')).toHaveCSS('animation-name', 'none')
})

test('the keeps seal reveals little notes, and new paper animations share the same pause control', async ({
  page,
}) => {
  await open(page)
  const stamp = page.getByRole('button', { name: 'Open a little love note', exact: true })
  await stamp.focus()
  await stamp.press('Enter')
  await expect(stamp).toBeFocused()
  await expect(stamp).toHaveAttribute('aria-expanded', 'true')
  await expect(page.locator('.cover-letter')).toBeVisible()
  await expect(page.locator('.cover-letter')).toHaveCSS('animation-name', 'letter-unfold')
  const first = await page.locator('.cover-letter-message').textContent()
  await page.getByRole('button', { name: 'Send a little love', exact: true }).click()
  await expect(page.locator('.cover-letter-message')).not.toHaveText(first!)
  await page.getByRole('button', { name: 'Playful animations', exact: true }).click()
  await expect(page.locator('.cover-letter')).toHaveCSS('animation-name', 'none')
  await expect(page.locator('.delight-layer')).toHaveCount(0)
  await page.getByRole('button', { name: 'Fold up the little note', exact: true }).click()
  await expect(page.locator('.cover-letter')).toBeHidden()
  await expect(page.getByRole('button', { name: 'Send a little love', exact: true })).toBeFocused()
  await page.getByRole('button', { name: 'Open our daily stories', exact: true }).click()
  await page
    .getByRole('button', { name: 'Read story: The ordinary kind of wonderful', exact: true })
    .click()
  await expect(page.locator('.story-reader')).toHaveCSS('animation-name', 'none')
  await page.getByRole('button', { name: 'Playful animations', exact: true }).click()
  await expect(page.locator('.story-reader')).toHaveCSS('animation-name', 'chapter-open')
  await expect(page.locator('.story-reader-ribbon')).toHaveCSS('animation-name', 'ribbon-sway')
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await expect(page.locator('.story-reader')).toHaveCSS('animation-name', 'none')
  await expect(page.locator('.story-reader-ribbon')).toHaveCSS('animation-name', 'none')
})

test('cute chimes have an explicit preview and reading cue without autoplay', async ({ page }) => {
  await open(page)
  await expect(page.getByRole('button', { name: 'Preview cute sound', exact: true })).toHaveCount(0)
  expect((await trace(page)).contexts).toBe(0)
  await page.getByRole('button', { name: 'Sound effects', exact: true }).click()
  const before = await trace(page)
  await page.waitForTimeout(120)
  await page.getByRole('button', { name: 'Preview cute sound', exact: true }).click()
  await expect.poll(async () => (await trace(page)).tones).toBeGreaterThanOrEqual(before.tones + 6)
  await page.getByRole('button', { name: 'Open our daily stories', exact: true }).click()
  const reading = await trace(page)
  await page.waitForTimeout(120)
  await page
    .getByRole('button', { name: 'Read story: The ordinary kind of wonderful', exact: true })
    .click()
  await expect.poll(async () => (await trace(page)).tones).toBeGreaterThanOrEqual(reading.tones + 4)
  await expect.poll(async () => (await trace(page)).rustles).toBeGreaterThan(reading.rustles)
  await page.getByRole('button', { name: 'Sound effects', exact: true }).click()
  await expect(page.getByRole('button', { name: 'Preview cute sound', exact: true })).toHaveCount(0)
})
