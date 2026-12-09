import { expect, test } from '@playwright/test'
import { dateOffset, formatDate, isDateString, promptForDate } from '../src/lib/prompts'
import { SEED_MEMORIES, SEED_STORIES } from './fixtures/scrapbook'
import { isMediaUrl, validateBackup } from '../src/lib/storage'

const backup = () => structuredClone({ version: 2, memories: SEED_MEMORIES, stories: SEED_STORIES })

test('dates are validated strictly, including leap years and month boundaries', () => {
  expect(isDateString('2026-02-29')).toBeFalsy()
  expect(isDateString('2024-02-29')).toBeTruthy()
  expect(isDateString('2026-13-01')).toBeFalsy()
  expect(isDateString('2026-04-31')).toBeFalsy()
  expect(isDateString('not-a-date')).toBeFalsy()
  expect(isDateString('2026-1-02')).toBeFalsy()
  expect(dateOffset('2026-03-01', -1)).toBe('2026-02-28')
  expect(dateOffset('2024-03-01', -1)).toBe('2024-02-29')
  expect(dateOffset('2026-01-01', -1)).toBe('2025-12-31')
  expect(formatDate('broken')).toBe('Undated')
  expect(promptForDate('2026-12-08')).toBe(promptForDate('2026-12-08'))
})

test('media URLs permit direct media and block executable or transient schemes', () => {
  expect(isMediaUrl('https://example.com/photo.jpg', 'photo')).toBeTruthy()
  expect(isMediaUrl('data:image/png;base64,aGVsbG8=', 'photo')).toBeTruthy()
  expect(isMediaUrl('data:video/mp4;base64,aGVsbG8=', 'video')).toBeTruthy()
  expect(isMediaUrl('/images/sunset.jpg', 'photo')).toBeTruthy()
  for (const url of [
    'javascript:alert(1)',
    'data:text/html;base64,aGVsbG8=',
    'data:image/svg+xml;base64,aGVsbG8=',
    'file:///etc/passwd',
    'blob:temporary',
    '//example.com/photo.jpg',
    '/images/../private',
    'https://username:password@example.com/x.jpg',
  ]) {
    expect(isMediaUrl(url, 'photo'), url).toBeFalsy()
  }
  expect(isMediaUrl('data:image/png;base64,aGVsbG8=', 'video')).toBeFalsy()
})

test('backup validator accepts real pages and rejects malformed, duplicate, or unsafe data', () => {
  expect(validateBackup(backup()).memories).toHaveLength(3)
  expect(validateBackup({ version: 2, memories: [], stories: [] })).toEqual({
    version: 2,
    memories: [],
    stories: [],
  })
  expect(() => validateBackup(null)).toThrow('valid')
  const duplicate = backup()
  duplicate.memories.push(duplicate.memories[0])
  expect(() => validateBackup(duplicate)).toThrow('valid')
  const duplicateDay = backup()
  duplicateDay.stories.push({ ...duplicateDay.stories[0], id: 'another-story' })
  expect(validateBackup(duplicateDay).stories).toHaveLength(2)
  duplicateDay.stories.push(duplicateDay.stories[0])
  expect(() => validateBackup(duplicateDay)).toThrow('valid')
  const invalidDate = backup()
  invalidDate.memories[0].date = '2026-02-31'
  expect(() => validateBackup(invalidDate)).toThrow('valid')
  const unsafeUrl = backup()
  unsafeUrl.memories[0].mediaUrl = 'javascript:alert(1)'
  expect(() => validateBackup(unsafeUrl)).toThrow('valid')
})

test('monthly cover editions advance across years without resetting or depending on saved pages', async () => {
  const { monthlyEdition } = await import('../src/lib/edition')
  expect(monthlyEdition('2026-12-08')).toEqual({ number: 1, volume: '01', month: 'December 2026' })
  expect(monthlyEdition('2026-12-31').volume).toBe('01')
  expect(monthlyEdition('2027-01-01')).toEqual({ number: 2, volume: '02', month: 'January 2027' })
  expect(monthlyEdition('2027-12-01').volume).toBe('13')
  expect(monthlyEdition('2028-02-29').volume).toBe('15')
  expect(monthlyEdition('2026-11-30').volume).toBe('01')
  expect(() => monthlyEdition('2027-02-29')).toThrow('valid calendar date')
})

test('story categories are optional for old backups, preserved for new stories, and strictly validated', async () => {
  const { STORY_KINDS, isStoryCategory, storyKind } = await import('../src/lib/story-kinds')
  const legacy = backup()
  expect(validateBackup(legacy).stories[0].category).toBeUndefined()
  expect(storyKind().id).toBe('everyday')
  for (const kind of STORY_KINDS) {
    const data = backup()
    data.stories[0].category = kind.id
    expect(validateBackup(data).stories[0].category).toBe(kind.id)
    expect(isStoryCategory(kind.id)).toBe(true)
  }
  for (const category of [null, 12, {}, 'unknown-category', '<script>oops</script>']) {
    const data = { ...backup(), stories: [{ ...SEED_STORIES[0], category }] }
    expect(() => validateBackup(data)).toThrow('valid')
    expect(isStoryCategory(category)).toBe(false)
  }
})

test('story reading word counts handle blank space, paragraphs, and a single little sentence', async () => {
  const { storyWordCount } = await import('../src/lib/story-kinds')
  expect(storyWordCount(' \n\t ')).toBe(0)
  expect(storyWordCount('One')).toBe(1)
  expect(storyWordCount('  A tiny chapter.\n\nJust for us.  ')).toBe(6)
})
