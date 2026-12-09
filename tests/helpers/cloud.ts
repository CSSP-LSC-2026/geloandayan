import { PGlite } from '@electric-sql/pglite'
import { expect } from '@playwright/test'
import type { BrowserContext, Page } from '@playwright/test'
import { readFile, readdir } from 'node:fs/promises'
import { handleApi } from '../../server/app'
import { STARTER_PASSWORD } from '../../server/auth'
import type { Database, Env } from '../../server/db'
import type { Person, ScrapbookData } from '../../src/types'

// Test-only password and SQL transport. The app itself always uses /api.
// We exercise real auth, validation, uploads, and persistence handlers without
// connecting to or modifying any development/production Neon database.
export const TEST_ENV: Env = {
  DATABASE_URL: 'postgresql://test@local.invalid/scrapbook',
}
export const TEST_PASSWORD = 'browser-test-password-only'
export interface TestCloud {
  db: Database
  reset: (data?: ScrapbookData, options?: { firstLogin?: boolean }) => Promise<void>
  attach: (context: BrowserContext) => Promise<void>
  close: () => Promise<void>
}
export async function createTestCloud(): Promise<TestCloud> {
  const pg = new PGlite()
  const migrations = new URL('../../migrations/', import.meta.url)
  for (const name of (await readdir(migrations)).filter((name) => name.endsWith('.sql')).sort())
    await pg.exec(await readFile(new URL(name, migrations), 'utf8'))
  const db: Database = {
    query: async <T extends Record<string, unknown>>(text: string, params: unknown[] = []) =>
      (await pg.query<T>(text, params)).rows,
  }
  return {
    db,
    reset: async (data = { version: 2, memories: [], stories: [] }, options = {}) => {
      await pg.exec(
        'TRUNCATE scrapbook_media CASCADE; TRUNCATE scrapbook_login_attempts; TRUNCATE scrapbook_auth;',
      )
      await db.query('UPDATE scrapbook_state SET revision = 0, document = $1::jsonb WHERE id = 1', [
        JSON.stringify(data),
      ])
      if (!options.firstLogin) {
        // Most suites begin after first-run setup. The dedicated login suite
        // exercises the starter and mandatory password change in the browser.
        const url = 'https://test-setup.invalid'
        const login = await handleApi(
          new Request(`${url}/api/session`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', 'X-Scrapbook-Request': '1' },
            body: JSON.stringify({ password: STARTER_PASSWORD }),
          }),
          TEST_ENV,
          () => db,
        )
        if (login.status !== 200) throw new Error('Test login setup failed')
        const changed = await handleApi(
          new Request(`${url}/api/password`, {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              'X-Scrapbook-Request': '1',
              Cookie: login.headers.get('set-cookie')!.split(';')[0],
            },
            body: JSON.stringify({ newPassword: TEST_PASSWORD }),
          }),
          TEST_ENV,
          () => db,
        )
        if (changed.status !== 200) throw new Error('Test password setup failed')
      }
    },
    attach: async (context) => {
      await context.route('**/api/**', async (route) => {
        const incoming = route.request()
        const response = await handleApi(
          new Request(incoming.url(), {
            method: incoming.method(),
            headers: await incoming.allHeaders(),
            ...(!['GET', 'HEAD'].includes(incoming.method())
              ? { body: incoming.postDataBuffer() }
              : {}),
          }),
          TEST_ENV,
          () => db,
        )
        await route.fulfill({
          status: response.status,
          headers: Object.fromEntries(response.headers),
          body: Buffer.from(await response.arrayBuffer()),
        })
      })
    },
    close: () => pg.close(),
  }
}

// Existing feature suites can accept the new per-opening identity choice.
// Identity-specific tests deliberately do not install this UI-only handler.
const automaticPeople = new WeakSet<Page>()
export async function choosePersonOnOpen(page: Page, person: Person = 'Gelo'): Promise<void> {
  if (automaticPeople.has(page)) return
  automaticPeople.add(page)
  await page.addLocatorHandler(
    page.getByRole('heading', { name: 'Who’s here today?', exact: true }),
    async () => {
      await page.getByRole('button', { name: `Continue as ${person}`, exact: true }).click()
    },
  )
}

export async function unlock(page: Page, password = TEST_PASSWORD): Promise<void> {
  await choosePersonOnOpen(page)
  await page.getByLabel('Our scrapbook password', { exact: true }).fill(password)
  await page.getByRole('button', { name: 'Unlock our scrapbook', exact: true }).click()
  await expect(page.getByRole('heading', { name: 'Gelo & Ayan', exact: true })).toBeVisible()
}

export const WRITE_ERROR =
  'Neon is temporarily unavailable. Your draft is still here. Please try again.'
export async function failStateWrites(page: Page, once = false): Promise<void> {
  let failed = false
  await page.route('**/api/scrapbook', (route) => {
    if (route.request().method() === 'PUT' && (!once || !failed)) {
      failed = true
      return route.fulfill({
        status: 503,
        contentType: 'application/json',
        body: JSON.stringify({ error: WRITE_ERROR }),
      })
    }
    return route.fallback()
  })
}
