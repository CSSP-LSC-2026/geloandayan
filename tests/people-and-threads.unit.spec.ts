import { expect, test } from '@playwright/test'
import { emptyProfile, profileAge } from '../src/lib/profiles'
import { storyThreads } from '../src/lib/story-threads'
import { validateBackup } from '../src/lib/validation'
import { updateScrapbook } from '../src/lib/storage'
import { SEED_STORIES } from './fixtures/scrapbook'
import type { ScrapbookData } from '../src/types'

const entry = (id: string, time: string) => ({
  ...SEED_STORIES[0],
  id,
  date: '2026-12-08',
  createdAt: time,
})

test('legacy backups, multiple same-day entries, optional profiles, and birthday ages remain valid', () => {
  const first = entry('first', '2026-12-08T08:00:00Z')
  const second = entry('second', '2026-12-08T09:00:00Z')
  const legacy = { version: 2, memories: [], stories: [second, first] }
  expect(validateBackup(legacy).profiles).toBeUndefined()
  expect(
    storyThreads(validateBackup(legacy).stories)
      .get(first.date)
      ?.map((story) => story.id),
  ).toEqual(['first', 'second'])
  expect(() => validateBackup({ ...legacy, stories: [first, first] })).toThrow('valid')
  const profile = { ...emptyProfile('Ayan'), favoriteMovies: ['A test movie'], age: 24 }
  expect(validateBackup({ ...legacy, profiles: { Ayan: profile } }).profiles?.Ayan).toEqual(profile)
  for (const invalid of [
    { ...profile, age: -1 },
    { ...profile, age: 24.5 },
    { ...profile, favoriteSongs: ['x'.repeat(161)] },
    { ...profile, birthday: '2000-02-30' },
    { ...profile, theme: 'unknown' },
  ]) {
    expect(() => validateBackup({ ...legacy, profiles: { Ayan: invalid } })).toThrow('valid')
  }
  expect(() => validateBackup({ ...legacy, profiles: { Stranger: profile } })).toThrow('valid')
  expect(profileAge({ birthday: '2000-12-09', age: null }, '2026-12-08')).toBe(25)
  expect(profileAge({ birthday: '2000-12-09', age: null }, '2026-12-09')).toBe(26)
  expect(profileAge({ birthday: '', age: 24 }, '2026-12-09')).toBe(24)
  expect(profileAge({ birthday: '', age: null }, '2026-12-09')).toBeNull()
})

test('revision retries merge independent entries on the same day and different people’s profiles', async () => {
  const originalFetch = globalThis.fetch
  const first = entry('first', '2026-12-08T08:00:00Z')
  const second = entry('second', '2026-12-08T09:00:00Z')
  const concurrent = entry('third', '2026-12-08T10:00:00Z')
  let state: ScrapbookData = { version: 2, memories: [], stories: [first] }
  let writes = 0
  globalThis.fetch = async (input, init) => {
    if (String(input) === '/api/session')
      return Response.json({ storage: 'neon', authenticated: true, passwordChangeRequired: false })
    if (init?.method === 'PUT') {
      writes++
      if (writes === 1) {
        state = {
          ...state,
          stories: [...state.stories, concurrent],
          profiles: { Ayan: { ...emptyProfile('Ayan'), nickname: 'A test nickname' } },
        }
        return Response.json({ error: 'Revision changed' }, { status: 409 })
      }
      state = JSON.parse(String(init.body)).data as ScrapbookData
    }
    return Response.json({ revision: String(writes), data: state })
  }
  try {
    const result = await updateScrapbook((current) => ({
      ...current,
      stories: [...current.stories, second],
      profiles: { ...current.profiles, Gelo: emptyProfile('Gelo') },
    }))
    expect(result.stories.map((story) => story.id).sort()).toEqual(['first', 'second', 'third'])
    expect(result.profiles?.Ayan?.nickname).toBe('A test nickname')
    expect(result.profiles?.Gelo).toEqual(emptyProfile('Gelo'))
    expect(writes).toBe(2)
  } finally {
    globalThis.fetch = originalFetch
  }
})
