import { PGlite } from '@electric-sql/pglite'
import { expect } from '@playwright/test'
import type { BrowserContext, Page } from '@playwright/test'
import { readFile } from 'node:fs/promises'
import { handleApi } from '../../server/app'
import type { Database, Env } from '../../server/db'
import type { ScrapbookData } from '../../src/types'

// Test-only credentials and SQL transport. The app itself always uses /api.
// We exercise real auth, validation, uploads, and persistence handlers without
// connecting to or modifying any development/production Neon database.
export const TEST_ENV: Env = {
  DATABASE_URL: 'postgresql://test@local.invalid/scrapbook',
  SCRAPBOOK_PASSWORD: 'browser-test-password-only',
  SESSION_SECRET: 'browser-test-signing-secret-only-1234567890',
}
export interface TestCloud {
  db: Database
  reset: (data?: ScrapbookData) => Promise<void>
  attach: (context: BrowserContext) => Promise<void>
  close: () => Promise<void>
}
export async function createTestCloud(): Promise<TestCloud> {
  const pg = new PGlite()
  await pg.exec(
    await readFile(new URL('../../migrations/001_initial.sql', import.meta.url), 'utf8'),
  )
  const db: Database = {
    query: async <T extends Record<string, unknown>>(text: string, params: unknown[] = []) =>
      (await pg.query<T>(text, params)).rows,
  }
  return {
    db,
    reset: async (data = { version: 2, memories: [], stories: [] }) => {
      await pg.exec('TRUNCATE scrapbook_media CASCADE; TRUNCATE scrapbook_login_attempts;')
      await db.query('UPDATE scrapbook_state SET revision = 0, document = $1::jsonb WHERE id = 1', [
        JSON.stringify(data),
      ])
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

export async function unlock(page: Page): Promise<void> {
  await page.getByLabel('Our scrapbook password', { exact: true }).fill(TEST_ENV.SCRAPBOOK_PASSWORD)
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
