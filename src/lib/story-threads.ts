import type { DayStory } from '../types'

// Stable chronological ordering, including entries made on different devices.
export function compareStories(a: DayStory, b: DayStory): number {
  return (
    a.date.localeCompare(b.date) ||
    (Date.parse(a.createdAt) || 0) - (Date.parse(b.createdAt) || 0) ||
    a.id.localeCompare(b.id)
  )
}

export function storyThreads(stories: DayStory[]): Map<string, DayStory[]> {
  const days = new Map<string, DayStory[]>()
  for (const story of [...stories].sort(compareStories)) {
    const entries = days.get(story.date) ?? []
    entries.push(story)
    days.set(story.date, entries)
  }
  return days
}

export function storyTime(story: DayStory): string {
  const date = new Date(story.createdAt)
  return Number.isNaN(date.getTime())
    ? ''
    : date.toLocaleTimeString('en-PH', { hour: 'numeric', minute: '2-digit' })
}
