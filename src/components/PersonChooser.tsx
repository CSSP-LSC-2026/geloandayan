import { ArrowRight, Heart, LockKeyhole, Sparkles } from 'lucide-react'
import { useDelight } from '../lib/delight'
import { emptyProfile, PEOPLE } from '../lib/profiles'
import type { Person, Profiles } from '../types'

export default function PersonChooser({
  profiles,
  onChoose,
}: {
  profiles?: Profiles
  onChoose: (person: Person) => void
}) {
  const { play } = useDelight()
  return (
    <div className="person-welcome flex min-h-screen items-center justify-center px-5 py-10">
      <section aria-labelledby="person-title" className="relative w-full max-w-2xl text-center">
        <span className="mb-4 inline-flex items-center gap-2 rounded-full border border-[#ead4c8] bg-paper px-4 py-2 text-xs font-bold text-rose">
          <Heart size={14} fill="currentColor" aria-hidden="true" /> Gelo & Ayan · a little book of
          us
        </span>
        <p className="eyebrow mt-4">two favorite people, one little world</p>
        <h1 id="person-title" className="mt-2 font-hand text-5xl sm:text-6xl">
          Who’s here today?
        </h1>
        <p className="mx-auto mt-3 max-w-md text-sm leading-6 text-ink-soft">
          Pick your little corner. We’ll sign new memories and stories as you — and you can always
          change the author.
        </p>
        <div className="mt-9 grid gap-5 sm:grid-cols-2">
          {PEOPLE.map((person) => {
            const profile = profiles?.[person] ?? emptyProfile(person)
            return (
              <button
                key={person}
                type="button"
                className="person-choice profile-surface paper-card relative px-6 py-8"
                data-theme={profile.theme}
                onClick={() => {
                  play('page')
                  onChoose(person)
                }}
                aria-label={`Continue as ${person}`}
              >
                <span
                  className={`tape ${person === 'Gelo' ? 'tape-mint' : 'tape-pink'} -top-3 left-1/2 -translate-x-1/2 rotate-[-5deg]`}
                  aria-hidden="true"
                />
                <span className="profile-avatar mx-auto" aria-hidden="true">
                  {profile.avatar}
                </span>
                <span className="mt-4 block font-hand text-4xl">{person}</span>
                <span className="mt-1 block text-xs text-ink-soft">
                  {profile.nickname || 'a very important half of us'}
                </span>
                <span className="mt-5 inline-flex min-h-11 items-center gap-2 rounded-full bg-paper/90 px-5 text-xs font-bold text-rose">
                  It’s me <ArrowRight size={15} aria-hidden="true" />
                </span>
                <Sparkles
                  size={19}
                  className="absolute right-6 top-6 text-rose"
                  aria-hidden="true"
                />
              </button>
            )
          })}
        </div>
        <p className="mx-auto mt-7 flex max-w-md items-start justify-center gap-2 text-xs leading-6 text-ink-soft">
          <LockKeyhole size={14} className="mt-1 shrink-0" aria-hidden="true" />
          <span>
            Your shared password still protects the scrapbook. This chooses who’s writing, not a
            separate account. We ask again each time you open or reload the site.
          </span>
        </p>
      </section>
    </div>
  )
}
