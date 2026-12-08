import type { DayStory, Memory, ScrapbookData } from '../../src/types'
import { dateOffset } from '../../src/lib/prompts'

// Test-only example fixtures. Never imported or inserted by the application.
// Match Playwright's Asia/Manila browser date, not the test runner's UTC date:
// otherwise yesterday's calendar story disappears from tests after 16:00 UTC.
const today = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Asia/Manila',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
}).format(new Date())
export const SEED_MEMORIES: Memory[] = [
  {
    id: 'example-sunset',
    title: 'Chasing the sunset',
    date: dateOffset(today, -2),
    type: 'photo',
    mediaUrl: '/images/sunset.jpg',
    caption: 'Some days deserve a little extra golden hour.',
    story:
      'An example page for a beach day. Add your own photo and tell the story behind it — the little detours, the inside jokes, and everything you never want to forget.',
    location: 'By the sea',
    mood: '🥰 Loved',
    tags: ['sunset', 'little-adventures'],
    favorite: true,
    author: 'Both',
    createdAt: new Date().toISOString(),
    example: true,
  },
  {
    id: 'example-coffee',
    title: 'Two cups, one happy place',
    date: dateOffset(today, -4),
    type: 'photo',
    mediaUrl: '/images/coffee.jpg',
    caption: 'A little coffee. A lot of us.',
    story:
      'An example coffee-date page. Your favorite table, your usual orders, and a conversation you wish could last all afternoon. This is where your own memories will go.',
    location: 'Our favorite café',
    mood: '🌸 Cozy',
    tags: ['coffee', 'date-days'],
    favorite: false,
    author: 'Both',
    createdAt: new Date().toISOString(),
    example: true,
  },
  {
    id: 'example-video',
    title: 'The little things in motion',
    date: dateOffset(today, -6),
    type: 'video',
    mediaUrl: '/examples/flower.mp4',
    mediaMime: 'video/mp4',
    caption: 'Not every memory needs to stand still.',
    story:
      'A short, public-domain flower clip to show how video memories work. Yours could be a silly dance, a birthday wish, or just a tiny moment that made you smile. Upload a video to make this scrapbook yours.',
    location: '',
    mood: '😌 Calm',
    tags: ['video', 'little-things'],
    favorite: false,
    author: 'Both',
    createdAt: new Date().toISOString(),
    example: true,
  },
]

export const SEED_STORIES: DayStory[] = [
  {
    id: 'example-story',
    date: dateOffset(today, -1),
    title: 'The ordinary kind of wonderful',
    content:
      'An example of a daily page:\n\nNothing big happened today. Just a long conversation, our favorite snacks, and a song we both sang a little too loudly. Sometimes the quiet, ordinary days are the ones worth keeping.\n\nYour story can be a single sentence or a whole page. There’s no right way — just your way.',
    mood: '🌸 Cozy',
    author: 'Both',
    prompt: 'What made today worth keeping?',
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
    example: true,
  },
]

export function exampleScrapbook(): ScrapbookData {
  return structuredClone({ version: 2, memories: SEED_MEMORIES, stories: SEED_STORIES })
}
