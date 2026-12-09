import AxeBuilder from '@axe-core/playwright'
import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { readFile } from 'node:fs/promises'
import type { Person, ScrapbookData } from '../src/types'
import { createTestCloud, failStateWrites, TEST_PASSWORD, WRITE_ERROR } from './helpers/cloud'
import type { TestCloud } from './helpers/cloud'

let backend: TestCloud
async function choose(page: Page, person: Person) {
  await expect(page.getByRole('heading', { name: 'Who’s here today?', exact: true })).toBeVisible()
  await page.getByRole('button', { name: `Continue as ${person}`, exact: true }).click()
  await expect(page.getByRole('heading', { name: 'Gelo & Ayan', exact: true })).toBeVisible()
}
async function enter(page: Page, person: Person) {
  await page.goto('/')
  await page.getByLabel('Our scrapbook password', { exact: true }).fill(TEST_PASSWORD)
  await page.getByRole('button', { name: 'Unlock our scrapbook', exact: true }).click()
  await choose(page, person)
}
async function navigate(page: Page, destination: 'story' | 'add' | 'profiles') {
  const desktop = page.getByRole('navigation', { name: 'Main navigation', exact: true })
  const wide = await desktop.isVisible()
  const nav = wide ? desktop : page.getByRole('navigation', { name: 'Mobile navigation' })
  const labels = {
    story: wide ? 'Daily stories' : 'Stories',
    add: wide ? 'Add a memory' : 'Add',
    profiles: wide ? 'Our profiles' : 'Profiles',
  }
  await nav.getByRole('button', { name: labels[destination], exact: true }).click()
}
const readers = (page: Page) => page.locator('.story-reader')
async function draft(page: Page, title: string, content: string) {
  await page.getByLabel(/Name this day/).fill(title)
  await page.getByLabel('Dear little diary…').fill(content)
}
const saveStory = (page: Page) =>
  page.getByRole('button', { name: /Save (today|this day)’s story/, exact: true }).click()
const stored = async () =>
  (
    await backend.db.query<{ document: ScrapbookData }>(
      'SELECT document FROM scrapbook_state WHERE id = 1',
    )
  )[0].document

test.beforeAll(async () => {
  backend = await createTestCloud()
})
test.afterAll(async () => {
  await backend.close()
})
test.beforeEach(async ({ context }) => {
  await backend.reset()
  await backend.attach(context)
})

test('opening identity defaults authors while same-day stories form an independently editable thread', async ({
  page,
}, testInfo) => {
  await enter(page, 'Gelo')
  await page.getByRole('button', { name: 'Write a story', exact: true }).click()
  await expect(page.getByLabel('Written by', { exact: true })).toHaveValue('Gelo')
  await draft(page, 'Our morning chapter', 'A test-only morning, shared by both of us.')
  await page.getByLabel('Written by', { exact: true }).selectOption('Both')
  await saveStory(page)
  await expect(readers(page)).toHaveCount(1)
  await page.getByRole('button', { name: 'Write another story', exact: true }).click()
  await expect(page.getByLabel('Written by', { exact: true })).toHaveValue('Gelo')
  await draft(page, 'Our evening chapter', 'A second test-only entry on the very same day.')
  await failStateWrites(page, true)
  await saveStory(page)
  await expect(page.getByRole('alert')).toContainText(WRITE_ERROR)
  await expect(page.getByLabel('Dear little diary…')).toHaveValue(
    'A second test-only entry on the very same day.',
  )
  await saveStory(page)
  await expect(readers(page)).toHaveCount(2)
  await expect(page.locator('.story-thread-heading')).toContainText('2 entries')
  await expect(readers(page).first()).toContainText('Our morning chapter')
  await expect(readers(page).last()).toContainText('Our evening chapter')
  let data = await stored()
  expect(data.stories).toHaveLength(2)
  expect(new Set(data.stories.map((story) => story.date)).size).toBe(1)
  expect(data.stories.map((story) => story.author)).toEqual(['Both', 'Gelo'])
  await readers(page).first().getByRole('button', { name: 'Edit this story', exact: true }).click()
  await expect(page.getByLabel('Written by', { exact: true })).toHaveValue('Both')
  await page.getByLabel('Dear little diary…').fill('Only this morning entry has been updated.')
  await page.getByRole('button', { name: 'Update this story', exact: true }).click()
  await expect(readers(page).first()).toContainText('Only this morning entry has been updated.')
  await expect(readers(page).last()).toContainText('A second test-only entry')
  await page.screenshot({ path: testInfo.outputPath('story-thread.png'), fullPage: true })
  await page.getByRole('button', { name: 'Here as Gelo. Switch person', exact: true }).click()
  await choose(page, 'Ayan')
  await navigate(page, 'add')
  await page.getByText('Make it extra personal', { exact: true }).click()
  await expect(page.getByLabel('Added by', { exact: true })).toHaveValue('Ayan')
  await page.getByLabel('Added by', { exact: true }).selectOption('Both')
  await expect(page.getByLabel('Added by', { exact: true })).toHaveValue('Both')
  await page.getByLabel('Added by', { exact: true }).selectOption('Ayan')
  await page.locator('#memory-upload').setInputFiles('public/images/coffee.jpg')
  await expect
    .poll(() =>
      page
        .getByAltText('Your memory preview')
        .evaluate((node) => (node as HTMLImageElement).naturalWidth),
    )
    .toBeGreaterThan(0)
  await page.getByLabel(/Name this moment/).fill('Ayan’s test photo')
  await page.getByRole('button', { name: 'Add to our scrapbook', exact: true }).click()
  await expect(
    page.getByRole('button', { name: 'Open memory: Ayan’s test photo', exact: true }),
  ).toBeVisible()
  expect((await stored()).memories[0].author).toBe('Ayan')
  await page.reload()
  await choose(page, 'Gelo')
  await navigate(page, 'story')
  await expect(readers(page)).toHaveCount(2)
  await expect(page.getByLabel('Dear little diary…')).toHaveCount(0)
  await readers(page).first().getByRole('button', { name: 'Edit this story', exact: true }).click()
  page.once('dialog', (dialog) => dialog.accept())
  await page.getByRole('button', { name: 'Delete story', exact: true }).click()
  await expect(readers(page)).toHaveCount(1)
  await expect(readers(page)).toContainText('Our evening chapter')
  data = await stored()
  expect(data.stories).toHaveLength(1)
  expect(data.stories[0].title).toBe('Our evening chapter')
})

test('cute profiles persist privately, keep failed/conflicting drafts, and survive older backup restores', async ({
  page,
}, testInfo) => {
  await enter(page, 'Ayan')
  await navigate(page, 'profiles')
  await page.getByRole('button', { name: 'Edit Ayan’s profile', exact: true }).click()
  await page.getByLabel('Nickname', { exact: true }).fill('A test nickname')
  await page.getByLabel('Age', { exact: true }).fill('24')
  await page
    .getByLabel('A little about me', { exact: true })
    .fill('Fictional test details, not real personal information.')
  await page
    .getByLabel('Favorite movies', { exact: true })
    .fill('A test movie\nAnother comfort movie')
  await page.getByLabel('Favorite songs', { exact: true }).fill('A test song — A test artist')
  await page
    .getByLabel('Tiny facts about me', { exact: true })
    .fill('I collect little test moments.')
  await page.getByRole('button', { name: 'Choose 🦋 sticker', exact: true }).click()
  await page.getByRole('button', { name: 'lavender', exact: true }).click()
  const widths = testInfo.project.name === 'mobile' ? [320, 390] : [768, 1024, 1440]
  for (const width of widths) {
    await page.setViewportSize({ width, height: 1000 })
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
  }
  await failStateWrites(page, true)
  await page.getByRole('button', { name: 'Save profile', exact: true }).click()
  await expect(page.getByRole('alert')).toContainText(WRITE_ERROR)
  await expect(page.getByLabel('Favorite movies', { exact: true })).toHaveValue(
    'A test movie\nAnother comfort movie',
  )
  await page.getByRole('button', { name: 'Save profile', exact: true }).click()
  await expect(page.getByRole('button', { name: 'Edit Ayan’s profile', exact: true })).toBeVisible()
  await page.getByRole('button', { name: 'Open my tiny note', exact: true }).click()
  await expect(page.locator('#profile-tiny-note')).toContainText('I collect little test moments.')
  await page.getByRole('button', { name: 'Shuffle a favorite', exact: true }).click()
  await expect(page.getByText('A movie I love: A test movie', { exact: true })).toBeVisible()
  await page.locator('.profile-tab').filter({ hasText: 'Gelo' }).click()
  await page.getByRole('button', { name: 'Edit Gelo’s profile', exact: true }).click()
  await page.getByLabel('Nickname', { exact: true }).fill('Another test nickname')
  const concurrent = await stored()
  concurrent.profiles!.Ayan!.funFacts = 'A newer tiny note from the other device.'
  await backend.db.query(
    'UPDATE scrapbook_state SET document = $1::jsonb, revision = revision + 1 WHERE id = 1',
    [JSON.stringify(concurrent)],
  )
  await page.getByRole('button', { name: 'Save profile', exact: true }).click()
  await expect(page.getByRole('button', { name: 'Edit Gelo’s profile', exact: true })).toBeVisible()
  expect((await stored()).profiles?.Ayan?.funFacts).toBe('A newer tiny note from the other device.')
  await page.locator('.profile-tab').filter({ hasText: 'Ayan' }).click()
  await page.screenshot({ path: testInfo.outputPath('profiles.png'), fullPage: true })
  const accessibility = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21aa'])
    .analyze()
  expect(accessibility.violations).toEqual([])
  await page.getByRole('button', { name: 'Edit Ayan’s profile', exact: true }).click()
  await page.getByLabel('Nickname', { exact: true }).fill('My unsaved test nickname')
  const changed = await stored()
  changed.profiles!.Ayan!.nickname = 'A nickname from another device'
  await backend.db.query(
    'UPDATE scrapbook_state SET document = $1::jsonb, revision = revision + 1 WHERE id = 1',
    [JSON.stringify(changed)],
  )
  await page.getByRole('button', { name: 'Save profile', exact: true }).click()
  await expect(page.getByRole('alert')).toContainText('profile changed on another device')
  await expect(page.getByLabel('Nickname', { exact: true })).toHaveValue('My unsaved test nickname')
  page.once('dialog', (dialog) => dialog.accept())
  await page.getByRole('button', { name: 'Back to profile', exact: true }).click()
  await page.reload()
  await choose(page, 'Ayan')
  await navigate(page, 'profiles')
  await expect(page.getByText('“A nickname from another device”', { exact: true })).toBeVisible()
  await page.getByRole('button', { name: 'Backups and storage', exact: true }).click()
  const [download] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('button', { name: 'Download a backup', exact: true }).click(),
  ])
  const backup = JSON.parse(await readFile((await download.path())!, 'utf8')) as ScrapbookData
  expect(backup.profiles?.Ayan?.favoriteMovies).toEqual(['A test movie', 'Another comfort movie'])
  expect(backup.profiles?.Gelo?.nickname).toBe('Another test nickname')
  page.once('dialog', (dialog) => dialog.accept())
  await page.getByLabel('Choose a scrapbook backup').setInputFiles({
    name: 'legacy.json',
    mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify({ version: 2, memories: [], stories: [] })),
  })
  await expect(page.getByRole('status').filter({ hasText: 'has been restored' })).toBeVisible()
  expect((await stored()).profiles).toEqual(backup.profiles)
})
