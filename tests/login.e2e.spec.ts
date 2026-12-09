import AxeBuilder from '@axe-core/playwright'
import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { STARTER_PASSWORD } from '../server/auth'
import { choosePersonOnOpen, createTestCloud, TEST_PASSWORD, unlock } from './helpers/cloud'
import type { TestCloud } from './helpers/cloud'

let backend: TestCloud
async function starterLogin(page: Page): Promise<void> {
  await page.getByLabel('Our scrapbook password', { exact: true }).fill(STARTER_PASSWORD)
  await page.getByRole('button', { name: 'Unlock our scrapbook', exact: true }).click()
  await expect(
    page.getByRole('heading', { name: 'Choose our password', exact: true }),
  ).toBeVisible()
}
async function choosePassword(page: Page, password = TEST_PASSWORD): Promise<void> {
  await page.getByLabel('New scrapbook password', { exact: true }).fill(password)
  await page.getByLabel('Confirm new password', { exact: true }).fill(password)
  await page.getByRole('button', { name: 'Save password & open scrapbook', exact: true }).click()
  await expect(page.getByRole('heading', { name: 'Gelo & Ayan', exact: true })).toBeVisible()
}

test.beforeAll(async () => {
  backend = await createTestCloud()
})
test.afterAll(async () => {
  await backend.close()
})
test.beforeEach(async ({ context, page }) => {
  await choosePersonOnOpen(page)
  await backend.reset(undefined, { firstLogin: true })
  await backend.attach(context)
})

test('the starter login requires a confirmed private password before opening the scrapbook', async ({
  page,
}) => {
  await page.goto('/')
  await starterLogin(page)
  await expect(page.locator('main')).toHaveCount(0)
  const beforeSetup = await page.evaluate(async () => (await fetch('/api/scrapbook')).status)
  expect(beforeSetup).toBe(403)
  await page.getByLabel('New scrapbook password', { exact: true }).fill(TEST_PASSWORD)
  await page.getByLabel('Confirm new password', { exact: true }).fill('a-different-confirmation')
  await page.getByRole('button', { name: 'Save password & open scrapbook', exact: true }).click()
  await expect(page.getByRole('alert')).toContainText('don’t match')
  await expect(page.locator('main')).toHaveCount(0)
  await choosePassword(page)
  await expect(page.getByText('Saved to Neon', { exact: true })).toBeVisible()
  expect(await page.evaluate(() => JSON.stringify({ ...localStorage }))).not.toContain(
    TEST_PASSWORD,
  )
  const [settings] = await backend.db.query<{
    password_hash: string
    password_change_required: boolean
  }>('SELECT password_hash, password_change_required FROM scrapbook_auth')
  expect(settings.password_hash).toMatch(/^pbkdf2-sha256\$100000\$/)
  expect(settings.password_hash).not.toContain(TEST_PASSWORD)
  expect(settings.password_change_required).toBe(false)

  await page.getByRole('button', { name: 'Lock scrapbook', exact: true }).click()
  await expect(page.getByLabel('Our scrapbook password', { exact: true })).toBeVisible()
  await page.getByLabel('Our scrapbook password', { exact: true }).fill(STARTER_PASSWORD)
  await page.getByRole('button', { name: 'Unlock our scrapbook', exact: true }).click()
  await expect(page.getByRole('alert')).toContainText('doesn’t look right')
  await unlock(page)
})

test('reloading during first login resumes the required password change, not an unlocked book', async ({
  page,
}) => {
  await page.goto('/')
  await starterLogin(page)
  await page.getByLabel('New scrapbook password', { exact: true }).fill('an-unsaved-new-password')
  await page.reload()
  await expect(
    page.getByRole('heading', { name: 'Choose our password', exact: true }),
  ).toBeVisible()
  await expect(page.locator('main')).toHaveCount(0)
  await expect(page.getByLabel('New scrapbook password', { exact: true })).toHaveValue('')
  const uploadStatus = await page.evaluate(
    async () =>
      (
        await fetch('/api/media', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'X-Scrapbook-Request': '1' },
          body: JSON.stringify({ size: 3, mime: 'image/png' }),
        })
      ).status,
  )
  expect(uploadStatus).toBe(403)
  await choosePassword(page)
})

test('a failed first-password save keeps both fields and never opens the scrapbook', async ({
  page,
}) => {
  await page.goto('/')
  await starterLogin(page)
  let fail = true
  await page.route('**/api/password', (route) => {
    if (!fail) return route.fallback()
    fail = false
    return route.fulfill({
      status: 503,
      contentType: 'application/json',
      body: JSON.stringify({
        error: 'Neon is temporarily unavailable. Your password was not changed.',
      }),
    })
  })
  await page.getByLabel('New scrapbook password', { exact: true }).fill(TEST_PASSWORD)
  await page.getByLabel('Confirm new password', { exact: true }).fill(TEST_PASSWORD)
  await page.getByRole('button', { name: 'Save password & open scrapbook', exact: true }).click()
  await expect(page.getByRole('alert')).toContainText('password was not changed')
  await expect(page.getByLabel('New scrapbook password', { exact: true })).toHaveValue(
    TEST_PASSWORD,
  )
  await expect(page.getByLabel('Confirm new password', { exact: true })).toHaveValue(TEST_PASSWORD)
  await expect(page.locator('main')).toHaveCount(0)
  const [settings] = await backend.db.query<{ password_change_required: boolean }>(
    'SELECT password_change_required FROM scrapbook_auth',
  )
  expect(settings.password_change_required).toBe(true)
  await page.getByRole('button', { name: 'Save password & open scrapbook', exact: true }).click()
  await expect(page.getByRole('heading', { name: 'Gelo & Ayan', exact: true })).toBeVisible()
})

test('password changes inside the website preserve drafts and require the new login on other devices', async ({
  page,
  browser,
}) => {
  test.setTimeout(90000)
  await page.goto('/')
  await starterLogin(page)
  await choosePassword(page)
  const other = await browser.newContext({ baseURL: 'http://127.0.0.1:5173' })
  try {
    await backend.attach(other)
    const second = await other.newPage()
    await second.goto('/')
    await unlock(second)
    const desktop = page.getByRole('navigation', { name: 'Main navigation', exact: true })
    const wide = await desktop.isVisible()
    const nav = wide ? desktop : page.getByRole('navigation', { name: 'Mobile navigation' })
    await nav.getByRole('button', { name: wide ? 'Daily stories' : 'Stories', exact: true }).click()
    const draft = 'Keep this unsaved little chapter while we change our shared key.'
    await page.getByLabel('Dear little diary…').fill(draft)
    await page.getByRole('button', { name: 'Backups and storage', exact: true }).click()
    await page.getByRole('button', { name: 'Change password', exact: true }).click()
    const form = page.getByRole('dialog', { name: 'Change our password', exact: true })
    await expect(form).toBeVisible()
    await form.getByRole('button', { name: 'Back to backups & storage', exact: true }).click()
    await page.getByRole('button', { name: 'Change password', exact: true }).click()
    await form.getByLabel('Current password', { exact: true }).fill('not-our-current-password')
    await form
      .getByLabel('New scrapbook password', { exact: true })
      .fill('our-next-browser-password')
    await form.getByLabel('Confirm new password', { exact: true }).fill('our-next-browser-password')
    await form.getByRole('button', { name: 'Save new password', exact: true }).click()
    await expect(form.getByRole('alert')).toContainText('current password doesn’t look right')
    await form.getByLabel('Current password', { exact: true }).fill(TEST_PASSWORD)
    await form.getByRole('button', { name: 'Save new password', exact: true }).click()
    const settings = page.getByRole('dialog', { name: 'Keep our little world safe', exact: true })
    await expect(settings.getByRole('status')).toContainText('Password changed')
    await settings.getByRole('button', { name: 'Close dialog', exact: true }).click()
    await expect(page.getByLabel('Dear little diary…')).toHaveValue(draft)
    await page.getByRole('button', { name: 'Save today’s story', exact: true }).click()
    await expect(page.getByRole('button', { name: 'Edit this story', exact: true })).toBeVisible()

    await second.reload()
    await expect(second.getByLabel('Our scrapbook password', { exact: true })).toBeVisible()
    await second.getByLabel('Our scrapbook password', { exact: true }).fill(TEST_PASSWORD)
    await second.getByRole('button', { name: 'Unlock our scrapbook', exact: true }).click()
    await expect(second.getByRole('alert')).toContainText('doesn’t look right')
    await unlock(second, 'our-next-browser-password')
  } finally {
    await other.close()
  }
})

test('first-login password setup and later password settings remain accessible at mobile widths', async ({
  page,
}) => {
  await page.goto('/')
  await starterLogin(page)
  await page.evaluate(() => document.fonts.ready)
  for (const width of [320, 390, 768, 1440]) {
    await page.setViewportSize({ width, height: 1000 })
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
  }
  const setup = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa']).analyze()
  expect(setup.violations).toEqual([])
  await choosePassword(page)
  await page.setViewportSize({ width: 320, height: 844 })
  await page.getByRole('button', { name: 'Backups and storage', exact: true }).click()
  await page.getByRole('button', { name: 'Change password', exact: true }).click()
  const settings = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21aa'])
    .analyze()
  expect(settings.violations).toEqual([])
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
})
