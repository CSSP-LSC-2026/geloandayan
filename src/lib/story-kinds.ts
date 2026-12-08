import type { StoryCategory } from '../types'

export const STORY_KINDS = [
  {
    id: 'everyday',
    label: 'Everyday',
    icon: '🌿',
    hint: 'The beautifully ordinary days count, too.',
  },
  {
    id: 'date',
    label: 'Date day',
    icon: '🍓',
    hint: 'A little time set aside for just the two of you.',
  },
  {
    id: 'official',
    label: 'We became official',
    icon: '💌',
    hint: 'The day your little story became an us.',
  },
  {
    id: 'wedding',
    label: 'Wedding day',
    icon: '💍',
    hint: 'A big yes, and a whole new chapter together.',
  },
  {
    id: 'anniversary',
    label: 'Anniversary',
    icon: '🎂',
    hint: 'Another lovely chapter worth celebrating.',
  },
  {
    id: 'celebration',
    label: 'Celebration',
    icon: '🎉',
    hint: 'A birthday, a first, or any day worth a little confetti.',
  },
] as const satisfies ReadonlyArray<{ id: StoryCategory; label: string; icon: string; hint: string }>

export function isStoryCategory(value: unknown): value is StoryCategory {
  return STORY_KINDS.some((kind) => kind.id === value)
}

export function storyKind(category?: StoryCategory) {
  return STORY_KINDS.find((kind) => kind.id === category) ?? STORY_KINDS[0]
}

export function storyWordCount(content: string): number {
  return content.trim() ? content.trim().split(/\s+/).length : 0
}
