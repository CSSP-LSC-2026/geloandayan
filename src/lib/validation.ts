import type { DayStory, Memory, PersonProfile, ScrapbookData } from '../types'
import { isDateString } from './prompts'
import { isStoryCategory } from './story-kinds'
import { PEOPLE, PROFILE_STICKERS, PROFILE_THEMES } from './profiles'

export const MAX_FILE_SIZE = 50 * 1024 * 1024
export const LARGE_BACKUP_SIZE = 250 * 1024 * 1024
export const UPLOAD_CHUNK_SIZE = 1024 * 1024
export const MEDIA_TYPES = [
  'image/png',
  'image/jpeg',
  'image/jpg',
  'image/gif',
  'image/webp',
  'image/avif',
  'image/bmp',
  'image/heic',
  'image/heif',
  'video/mp4',
  'video/webm',
  'video/ogg',
  'video/quicktime',
  'video/x-m4v',
] as const

export function isMediaUrl(value: string, type: 'photo' | 'video'): boolean {
  if (
    /^\/api\/media\/[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
      value,
    )
  )
    return true
  if (value.startsWith('/images/') || value.startsWith('/examples/'))
    return !value.includes('..') && !value.startsWith('//')
  if (value.startsWith('data:')) {
    return type === 'photo'
      ? /^data:image\/(png|jpe?g|gif|webp|avif|bmp|heic|heif);base64,[A-Za-z0-9+/=\r\n]+$/i.test(
          value,
        )
      : /^data:video\/(mp4|webm|ogg|quicktime|x-m4v);base64,[A-Za-z0-9+/=\r\n]+$/i.test(value)
  }
  try {
    const url = new URL(value)
    return (
      ['https:', 'http:'].includes(url.protocol) &&
      Boolean(url.hostname) &&
      !url.username &&
      !url.password
    )
  } catch {
    return false
  }
}

type Entry = Record<string, unknown>
const isObject = (v: unknown): v is Entry =>
  typeof v === 'object' && v !== null && !Array.isArray(v)
const isAuthor = (v: unknown) => v === 'Gelo' || v === 'Ayan' || v === 'Both'
const isText = (v: unknown, max = 100000): v is string => typeof v === 'string' && v.length <= max

export function validMemory(v: unknown): v is Memory {
  return (
    isObject(v) &&
    isText(v.id, 100) &&
    isText(v.title, 160) &&
    Boolean(v.title.trim()) &&
    isDateString(v.date) &&
    (v.type === 'photo' || v.type === 'video') &&
    isText(v.mediaUrl, MAX_FILE_SIZE * 1.4) &&
    isMediaUrl(v.mediaUrl, v.type) &&
    isText(v.caption, 500) &&
    isText(v.story, 10000) &&
    isText(v.location, 160) &&
    isText(v.mood, 100) &&
    Array.isArray(v.tags) &&
    v.tags.length <= 20 &&
    v.tags.every((t) => isText(t, 60)) &&
    typeof v.favorite === 'boolean' &&
    isAuthor(v.author) &&
    isText(v.createdAt, 100) &&
    (v.example === undefined || typeof v.example === 'boolean')
  )
}

export function validStory(v: unknown): v is DayStory {
  return (
    isObject(v) &&
    isText(v.id, 100) &&
    isDateString(v.date) &&
    isText(v.title, 160) &&
    isText(v.content, 20000) &&
    (v.category === undefined || isStoryCategory(v.category)) &&
    isText(v.mood, 100) &&
    isAuthor(v.author) &&
    isText(v.prompt, 500) &&
    isText(v.createdAt, 100) &&
    isText(v.updatedAt, 100) &&
    (v.example === undefined || typeof v.example === 'boolean')
  )
}

export function validProfile(v: unknown): v is PersonProfile {
  if (!isObject(v)) return false
  const list = (value: unknown, count: number) =>
    Array.isArray(value) &&
    value.length <= count &&
    value.every((item) => isText(item, 160) && Boolean(item.trim()))
  return (
    isText(v.nickname, 80) &&
    isText(v.pronouns, 60) &&
    (v.birthday === '' || isDateString(v.birthday)) &&
    (v.age === null ||
      (typeof v.age === 'number' && Number.isInteger(v.age) && v.age >= 0 && v.age <= 150)) &&
    isText(v.location, 160) &&
    isText(v.about, 2000) &&
    list(v.favoriteMovies, 20) &&
    list(v.favoriteSongs, 20) &&
    list(v.favoriteFoods, 20) &&
    list(v.hobbies, 20) &&
    isText(v.favoriteColor, 80) &&
    isText(v.loveLanguage, 160) &&
    isText(v.funFacts, 1500) &&
    isText(v.littleWish, 500) &&
    PROFILE_STICKERS.some((sticker) => sticker === v.avatar) &&
    PROFILE_THEMES.some((theme) => theme === v.theme) &&
    isText(v.updatedAt, 100)
  )
}

function validProfiles(value: unknown): boolean {
  return (
    isObject(value) &&
    Object.entries(value).every(
      ([person, profile]) => PEOPLE.some((name) => name === person) && validProfile(profile),
    )
  )
}

export function validateBackup(value: unknown): ScrapbookData {
  if (
    !isObject(value) ||
    value.version !== 2 ||
    !Array.isArray(value.memories) ||
    !Array.isArray(value.stories) ||
    !value.memories.every(validMemory) ||
    !value.stories.every(validStory) ||
    new Set(value.memories.map((m) => m.id)).size !== value.memories.length ||
    new Set(value.stories.map((s) => s.id)).size !== value.stories.length ||
    (value.profiles !== undefined && !validProfiles(value.profiles))
  ) {
    throw new Error(
      'That isn’t a valid Gelo & Ayan scrapbook backup. Please choose an unedited .json backup from this website.',
    )
  }
  return {
    version: 2,
    memories: value.memories,
    stories: value.stories,
    ...(value.profiles === undefined
      ? {}
      : { profiles: value.profiles as ScrapbookData['profiles'] }),
  }
}
