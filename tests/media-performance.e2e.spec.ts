import { expect, test } from '@playwright/test'
import type { Locator, Page } from '@playwright/test'
import type { ScrapbookData } from '../src/types'
import { exampleScrapbook } from './fixtures/scrapbook'
import { createTestCloud, failStateWrites, unlock, WRITE_ERROR } from './helpers/cloud'
import type { TestCloud } from './helpers/cloud'

let backend: TestCloud
async function navigate(page: Page, destination: 'add' | 'story') {
  const desktop = page.getByRole('navigation', { name: 'Main navigation', exact: true })
  const wide = await desktop.isVisible()
  const nav = wide ? desktop : page.getByRole('navigation', { name: 'Mobile navigation' })
  await nav
    .getByRole('button', {
      name:
        destination === 'add'
          ? wide
            ? 'Add a memory'
            : 'Add'
          : wide
            ? 'Daily stories'
            : 'Stories',
      exact: true,
    })
    .click()
}
async function contained(field: Locator) {
  const bounds = await field.evaluate((node) => {
    const rect = node.getBoundingClientRect()
    const parent = node.parentElement!.getBoundingClientRect()
    return {
      left: rect.left,
      right: rect.right,
      parentLeft: parent.left,
      parentRight: parent.right,
      width: node.clientWidth,
      content: node.scrollWidth,
    }
  })
  expect(bounds.left).toBeGreaterThanOrEqual(bounds.parentLeft)
  expect(bounds.right).toBeLessThanOrEqual(bounds.parentRight + 1)
  expect(bounds.content).toBeLessThanOrEqual(bounds.width + 1)
}

test.beforeAll(async () => {
  backend = await createTestCloud()
})
test.afterAll(async () => {
  await backend.close()
})
test.beforeEach(async ({ context }) => {
  const data = exampleScrapbook()
  data.stories[0].date = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Manila',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date())
  await backend.reset(data)
  await backend.attach(context)
})

test('date fields stay within their boxes and optimized photos survive a failed save without reuploading', async ({
  page,
}, testInfo) => {
  await page.goto('/')
  await unlock(page)
  await page.evaluate(() => document.fonts.ready)
  const widths = testInfo.project.name === 'mobile' ? [320, 390] : [640, 768, 1440]
  await navigate(page, 'story')
  for (const width of widths) {
    await page.setViewportSize({ width, height: 1000 })
    await contained(page.getByLabel('Story date', { exact: true }))
    const boxes = await page.locator('.story-date-bar').evaluate((bar) =>
      Array.from(bar.children).map((node) => {
        const rect = node.getBoundingClientRect()
        return { left: rect.left, right: rect.right, top: rect.top, bottom: rect.bottom }
      }),
    )
    for (const [index, box] of boxes.entries()) {
      if (!index) continue
      const before = boxes[index - 1]
      expect(box.left >= before.right || box.top >= before.bottom).toBe(true)
    }
  }
  await page.getByRole('button', { name: 'Write a story', exact: true }).click()
  await expect(page.getByLabel('Dear little diary…')).toBeVisible()
  await contained(page.getByLabel('Story date', { exact: true }))
  await page.getByRole('button', { name: 'Back to reading', exact: true }).click()
  await navigate(page, 'add')
  for (const width of widths) {
    await page.setViewportSize({ width, height: 1000 })
    await contained(page.getByLabel(/When was it/))
    await expect
      .poll(() => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth))
      .toBe(true)
    const title = (await page.getByLabel(/Name this moment/).boundingBox())!
    const date = (await page.getByLabel(/When was it/).boundingBox())!
    expect(date.x >= title.x + title.width || date.y >= title.y + title.height).toBe(true)
  }
  await page
    .locator('.memory-name-date-grid')
    .screenshot({ path: testInfo.outputPath('date-fields.png') })
  // Generate a detailed phone-sized PNG in memory; no large fixture is committed.
  const originalSize = await page.evaluate(async () => {
    const canvas = document.createElement('canvas')
    canvas.width = 3000
    canvas.height = 1800
    const context = canvas.getContext('2d')!
    const image = context.createImageData(canvas.width, canvas.height)
    let seed = 12345
    for (let pixel = 0; pixel < image.data.length / 4; pixel++) {
      seed = (Math.imul(seed, 1664525) + 1013904223) | 0
      const shade = (seed >>> 24) & 15
      image.data[pixel * 4] = 90 + (pixel % 128) + shade
      image.data[pixel * 4 + 1] = 100 + shade
      image.data[pixel * 4 + 2] = 160 + shade
      image.data[pixel * 4 + 3] = 255
    }
    context.putImageData(image, 0, 0)
    const blob = await new Promise<Blob>((resolve) =>
      canvas.toBlob((file) => resolve(file!), 'image/png'),
    )
    const transfer = new DataTransfer()
    transfer.items.add(new File([blob], 'large-photo.png', { type: 'image/png' }))
    const input = document.querySelector<HTMLInputElement>('#memory-upload')!
    input.files = transfer.files
    input.dispatchEvent(new Event('change', { bubbles: true }))
    return blob.size
  })
  const preview = page.getByAltText('Your memory preview')
  await expect(preview).toHaveAttribute('src', /^blob:/)
  await expect
    .poll(() => preview.evaluate((node) => (node as HTMLImageElement).naturalWidth))
    .toBe(2560)
  await expect(
    page.locator('output').filter({ hasText: 'smaller upload, faster viewing' }),
  ).toBeVisible()
  // Original quality remains an explicit, reversible option.
  await page.getByLabel('Optimize photo for faster upload', { exact: true }).uncheck()
  await expect
    .poll(() => preview.evaluate((node) => (node as HTMLImageElement).naturalWidth))
    .toBe(3000)
  await page.getByLabel('Optimize photo for faster upload', { exact: true }).check()
  await expect
    .poll(() => preview.evaluate((node) => (node as HTMLImageElement).naturalWidth))
    .toBe(2560)
  await page.getByLabel(/Name this moment/).fill('A faster little photo')
  let uploads = 0
  page.on('request', (request) => {
    if (request.method() === 'POST' && new URL(request.url()).pathname === '/api/media') uploads++
  })
  await failStateWrites(page, true)
  await page.getByRole('button', { name: 'Add to our scrapbook', exact: true }).click()
  await expect(page.getByRole('alert')).toContainText(WRITE_ERROR)
  await expect(page.getByLabel(/Name this moment/)).toHaveValue('A faster little photo')
  await expect(preview).toBeVisible()
  await page.getByRole('button', { name: 'Add to our scrapbook', exact: true }).click()
  await expect(
    page.getByRole('button', { name: 'Open memory: A faster little photo', exact: true }),
  ).toBeVisible()
  expect(uploads).toBe(1)
  const [media] = await backend.db.query<{ byte_length: number; mime: string }>(
    'SELECT byte_length, mime FROM scrapbook_media',
  )
  expect(media.byte_length).toBeLessThan(originalSize * 0.5)
  expect(media.mime).toBe('image/webp')
  const [stored] = await backend.db.query<{ document: ScrapbookData }>(
    'SELECT document FROM scrapbook_state WHERE id = 1',
  )
  expect(stored.document.memories[0].mediaUrl).toMatch(/^\/api\/media\//)
  expect(JSON.stringify(stored.document)).not.toContain('blob:')
  await testInfo.attach('photo-size', {
    body: `${originalSize} original bytes → ${media.byte_length} uploaded bytes`,
    contentType: 'text/plain',
  })
  await page.reload()
  await expect(page.getByRole('heading', { name: 'Gelo & Ayan', exact: true })).toBeVisible()
  await page
    .getByRole('button', { name: 'Open memory: A faster little photo', exact: true })
    .click()
  await expect
    .poll(() =>
      page
        .getByRole('dialog', { name: 'A faster little photo' })
        .locator('img')
        .evaluate((node) => (node as HTMLImageElement).naturalWidth),
    )
    .toBe(2560)
})
