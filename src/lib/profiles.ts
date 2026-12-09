import type { Person, PersonProfile } from '../types'
import { isDateString } from './prompts'

export const PEOPLE: Person[] = ['Gelo', 'Ayan']
export const PROFILE_STICKERS = ['🐻', '🌷', '🐱', '🦋', '🌻', '🍓', '🐰', '🌙'] as const
export const PROFILE_THEMES = ['rose', 'sage', 'lavender', 'sky'] as const

export function emptyProfile(person: Person): PersonProfile {
  return {
    nickname: '',
    pronouns: '',
    birthday: '',
    age: null,
    location: '',
    about: '',
    favoriteMovies: [],
    favoriteSongs: [],
    favoriteFoods: [],
    hobbies: [],
    favoriteColor: '',
    loveLanguage: '',
    funFacts: '',
    littleWish: '',
    avatar: person === 'Gelo' ? '🐻' : '🌷',
    theme: person === 'Gelo' ? 'sage' : 'rose',
    updatedAt: '',
  }
}

export function profileAge(
  profile: Pick<PersonProfile, 'birthday' | 'age'>,
  today: string,
): number | null {
  if (!profile.birthday) return profile.age
  if (!isDateString(profile.birthday) || !isDateString(today) || profile.birthday > today)
    return null
  const years = Number(today.slice(0, 4)) - Number(profile.birthday.slice(0, 4))
  return years - (today.slice(5) < profile.birthday.slice(5) ? 1 : 0)
}

export function profileList(text: string): string[] {
  return [
    ...new Set(
      text
        .split('\n')
        .map((item) => item.trim())
        .filter(Boolean),
    ),
  ]
}
