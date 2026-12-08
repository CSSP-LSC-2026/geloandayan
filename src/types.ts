export type MemoryType = 'photo' | 'video'
export type Author = 'Gelo' | 'Ayan' | 'Both'

export interface Memory {
  id: string
  title: string
  date: string
  type: MemoryType
  mediaUrl: string
  mediaMime?: string
  caption: string
  story: string
  location: string
  mood: string
  tags: string[]
  favorite: boolean
  author: Author
  createdAt: string
  example?: boolean
}

export type StoryCategory =
  'everyday' | 'date' | 'official' | 'wedding' | 'anniversary' | 'celebration'

export interface DayStory {
  id: string
  date: string
  title: string
  content: string
  // Optional for backups/pages written before story kinds were introduced.
  category?: StoryCategory
  mood: string
  author: Author
  prompt: string
  createdAt: string
  updatedAt: string
  example?: boolean
}

export interface ScrapbookData {
  version: 2
  memories: Memory[]
  stories: DayStory[]
}

export type Tab = 'home' | 'memories' | 'story' | 'add'
