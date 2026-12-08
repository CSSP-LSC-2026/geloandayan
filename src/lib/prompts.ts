export const STORY_PROMPTS = [
  'What made you smile today?',
  'Describe today in three little moments.',
  'What did the other person do that made you feel loved?',
  'What was the best bite you ate today?',
  'What song reminds you of today?',
  'What tiny thing are you grateful for today?',
  'What made today different from yesterday?',
  'What would you tell tomorrow-you about today?',
  'What was the funniest moment today?',
  'What did you learn today?',
  'What place felt like home today?',
  'What are you looking forward to tomorrow?',
  'What small kindness did you notice today?',
  'What would today look like as a movie scene?',
  'What did you dream about last night?',
  'What made your heart feel full today?',
  'What would you happily do all over again?',
  'What did today teach you about us?',
  'What is one thing you want to remember from today?',
  'What made today worth keeping?',
]

export function isDateString(value: unknown): value is string {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false
  const d = new Date(`${value}T12:00:00Z`)
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === value
}

function localDate(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

export function todayStr(): string {
  return localDate(new Date())
}

export function dateOffset(date: string, offset: number): string {
  const d = new Date(`${date}T12:00:00`)
  d.setDate(d.getDate() + offset)
  return localDate(d)
}

export function promptForDate(date: string): string {
  const epochDay = Math.floor(new Date(`${date}T12:00:00Z`).getTime() / 86400000)
  return STORY_PROMPTS[
    ((epochDay % STORY_PROMPTS.length) + STORY_PROMPTS.length) % STORY_PROMPTS.length
  ]
}

export function formatDate(date: string): string {
  if (!isDateString(date)) return 'Undated'
  return new Date(`${date}T12:00:00`).toLocaleDateString('en-PH', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  })
}

export const MOODS = [
  '🥰 Loved',
  '😄 Happy',
  '🌸 Cozy',
  '✨ Excited',
  '😌 Calm',
  '🤪 Silly',
  '🥺 Sweet',
  '💪 Proud',
  '🌙 Sleepy',
  '🎉 Celebrating',
]
export const TAPE_COLORS = ['tape-pink', 'tape-mint', 'tape-lav', 'tape-butter'] as const
