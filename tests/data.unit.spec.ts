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
  expect(() => validateBackup(duplicateDay)).toThrow('valid')
  const invalidDate = backup()
  invalidDate.memories[0].date = '2026-02-31'
  expect(() => validateBackup(invalidDate)).toThrow('valid')
  const unsafeUrl = backup()
  unsafeUrl.memories[0].mediaUrl = 'javascript:alert(1)'
  expect(() => validateBackup(unsafeUrl)).toThrow('valid')
})
