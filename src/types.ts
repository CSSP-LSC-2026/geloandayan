export type MemoryType = 'photo' | 'video'
export type Person = 'Gelo' | 'Ayan'
export type Author = Person | 'Both'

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

export interface PersonProfile {
  nickname: string
  pronouns: string
  birthday: string
  // Share only an age if you prefer not to save a full birthday.
  age: number | null
  location: string
  about: string
  favoriteMovies: string[]
  favoriteSongs: string[]
  favoriteFoods: string[]
  hobbies: string[]
  favoriteColor: string
  loveLanguage: string
  funFacts: string
  littleWish: string
  avatar: string
  theme: 'rose' | 'sage' | 'lavender' | 'sky'
  updatedAt: string
}
export type Profiles = Partial<Record<Person, PersonProfile>>

export interface ScrapbookData {
  version: 2
  memories: Memory[]
  stories: DayStory[]
  // Optional so older cloud documents and version-2 backups remain compatible.
  profiles?: Profiles
}

export type Tab = 'home' | 'memories' | 'story' | 'add' | 'profiles'
