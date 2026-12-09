import {
  ArrowLeft,
  Cake,
  Check,
  Clapperboard,
  Feather,
  Heart,
  LoaderCircle,
  MapPin,
  Music2,
  Palette,
  Shuffle,
  Sparkles,
  Sprout,
  Utensils,
} from 'lucide-react'
import { useCallback, useEffect, useState } from 'react'
import type { FormEvent, ReactNode } from 'react'
import { useDelight } from '../lib/delight'
import {
  emptyProfile,
  PEOPLE,
  profileAge,
  profileList,
  PROFILE_STICKERS,
  PROFILE_THEMES,
} from '../lib/profiles'
import { formatDate } from '../lib/prompts'
import { storageError } from '../lib/storage'
import { useToday } from '../lib/useToday'
import { validProfile } from '../lib/validation'
import type { Person, PersonProfile, Profiles } from '../types'

interface Props {
  person: Person
  profiles?: Profiles
  onSave: (person: Person, profile: PersonProfile, expected?: PersonProfile) => Promise<void>
  onDirtyChange: (dirty: boolean) => void
}

function FavoriteShelf({
  title,
  icon,
  items,
}: {
  title: string
  icon: ReactNode
  items: string[]
}) {
  return (
    <section className="rounded-2xl border border-[#eadfd6] bg-paper p-5">
      <h3 className="flex items-center gap-2 text-sm font-bold">
        {icon}
        {title}
      </h3>
      {items.length ? (
        <ul className="mt-3 flex flex-wrap gap-2">
          {items.map((item) => (
            <li key={item} className="favorite-chip">
              {item}
            </li>
          ))}
        </ul>
      ) : (
        <p className="mt-3 font-note text-lg text-ink-soft">A few favorites still to discover…</p>
      )}
    </section>
  )
}

function ProfileEditor({
  person,
  original,
  expected,
  onSave,
  onCancel,
  onDirtyChange,
  onBusyChange,
}: {
  person: Person
  original: PersonProfile
  expected?: PersonProfile
  onSave: Props['onSave']
  onCancel: () => void
  onDirtyChange: Props['onDirtyChange']
  onBusyChange: (busy: boolean) => void
}) {
  const [draft, setDraft] = useState(() => structuredClone(original))
  const [lists, setLists] = useState(() => ({
    favoriteMovies: original.favoriteMovies.join('\n'),
    favoriteSongs: original.favoriteSongs.join('\n'),
    favoriteFoods: original.favoriteFoods.join('\n'),
    hobbies: original.hobbies.join('\n'),
  }))
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const today = useToday()
  const listDirty = Object.entries(lists).some(
    ([key, text]) => text !== original[key as keyof typeof lists].join('\n'),
  )
  const dirty = JSON.stringify(draft) !== JSON.stringify(original) || listDirty
  useEffect(() => {
    onDirtyChange(dirty)
  }, [dirty, onDirtyChange])
  useEffect(() => () => onDirtyChange(false), [onDirtyChange])
  useEffect(() => {
    onBusyChange(busy)
    return () => onBusyChange(false)
  }, [busy, onBusyChange])
  const change = <K extends keyof PersonProfile>(key: K, value: PersonProfile[K]) =>
    setDraft((current) => ({ ...current, [key]: value }))
  const save = async (event: FormEvent) => {
    event.preventDefault()
    if (busy) return
    const next: PersonProfile = {
      ...draft,
      ...Object.fromEntries(Object.entries(lists).map(([key, text]) => [key, profileList(text)])),
      age: draft.birthday ? null : draft.age,
      updatedAt: new Date().toISOString(),
    }
    if (!validProfile(next)) {
      setError(
        'Keep each favorites list to 20 items, with up to 160 characters per item. Check your age and other fields, too.',
      )
      return
    }
    setBusy(true)
    setError('')
    try {
      await onSave(person, next, expected)
    } catch (error) {
      setError(storageError(error))
    } finally {
      setBusy(false)
    }
  }
  return (
    <form
      onSubmit={(event) => void save(event)}
      className="paper-card relative p-5 sm:p-8"
      aria-label={`Edit ${person}’s profile`}
    >
      <span className="tape tape-butter -top-3 left-10 rotate-[-5deg]" aria-hidden="true" />
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="eyebrow">all the little things that make you, you</p>
          <h2 className="mt-1 font-hand text-4xl">{person}’s little details</h2>
        </div>
        <span
          className="profile-avatar profile-surface"
          data-theme={draft.theme}
          aria-hidden="true"
        >
          {draft.avatar}
        </span>
      </div>
      <p className="mt-3 text-xs leading-6 text-ink-soft">
        Everything is optional and shared only inside your password-protected scrapbook. Both of you
        can view and edit these profiles. Leave anything private blank.
      </p>
      <fieldset disabled={busy} className="mt-6 min-w-0 space-y-6 border-0 p-0">
        <legend className="sr-only">About {person}</legend>
        <div>
          <p id="sticker-label" className="field-label">
            Your little sticker
          </p>
          <fieldset className="flex flex-wrap gap-2 border-0 p-0" aria-labelledby="sticker-label">
            {PROFILE_STICKERS.map((sticker) => (
              <button
                type="button"
                key={sticker}
                aria-label={`Choose ${sticker} sticker`}
                aria-pressed={draft.avatar === sticker}
                onClick={() => change('avatar', sticker)}
                className="profile-sticker"
              >
                {sticker}
              </button>
            ))}
          </fieldset>
        </div>
        <div>
          <p id="theme-label" className="field-label">
            Your page color
          </p>
          <fieldset className="flex flex-wrap gap-2 border-0 p-0" aria-labelledby="theme-label">
            {PROFILE_THEMES.map((theme) => (
              <button
                type="button"
                key={theme}
                aria-pressed={draft.theme === theme}
                className="profile-theme profile-surface"
                data-theme={theme}
                onClick={() => change('theme', theme)}
              >
                {draft.theme === theme && <Check size={13} aria-hidden="true" />}
                {theme}
              </button>
            ))}
          </fieldset>
        </div>
        <div className="grid min-w-0 gap-4 sm:grid-cols-2">
          <div>
            <label htmlFor="profile-nickname" className="field-label">
              Nickname
            </label>
            <input
              id="profile-nickname"
              className="field"
              maxLength={80}
              value={draft.nickname}
              onChange={(e) => change('nickname', e.target.value)}
              placeholder="What do you love being called?"
            />
          </div>
          <div>
            <label htmlFor="profile-pronouns" className="field-label">
              Pronouns
            </label>
            <input
              id="profile-pronouns"
              className="field"
              maxLength={60}
              value={draft.pronouns}
              onChange={(e) => change('pronouns', e.target.value)}
              placeholder="If you’d like to share"
            />
          </div>
          <div className="min-w-0">
            <label htmlFor="profile-birthday" className="field-label">
              Birthday
            </label>
            <input
              id="profile-birthday"
              type="date"
              className="field"
              min="1900-01-01"
              max={today}
              value={draft.birthday}
              onChange={(e) => change('birthday', e.target.value)}
            />
            <p className="mt-2 text-xs leading-5 text-ink-soft">
              Optional. Your age updates automatically with a birthday.
            </p>
          </div>
          <div>
            <label htmlFor="profile-age" className="field-label">
              Age
            </label>
            <input
              id="profile-age"
              type="number"
              min={0}
              max={150}
              step={1}
              className="field"
              disabled={Boolean(draft.birthday)}
              value={profileAge(draft, today) ?? ''}
              onChange={(e) => change('age', e.target.value === '' ? null : Number(e.target.value))}
              placeholder="Or share only your age"
            />
          </div>
          <div>
            <label htmlFor="profile-location" className="field-label">
              My little corner of the world
            </label>
            <input
              id="profile-location"
              className="field"
              maxLength={160}
              value={draft.location}
              onChange={(e) => change('location', e.target.value)}
              placeholder="A city, a favorite place, anywhere"
            />
          </div>
          <div>
            <label htmlFor="profile-color" className="field-label">
              Favorite color
            </label>
            <input
              id="profile-color"
              className="field"
              maxLength={80}
              value={draft.favoriteColor}
              onChange={(e) => change('favoriteColor', e.target.value)}
              placeholder="Every shade counts"
            />
          </div>
        </div>
        <div>
          <label htmlFor="profile-about" className="field-label">
            A little about me
          </label>
          <textarea
            id="profile-about"
            className="field lined-paper font-note text-lg"
            maxLength={2000}
            rows={4}
            value={draft.about}
            onChange={(e) => change('about', e.target.value)}
            placeholder="My tiny introduction to this big little world…"
          />
        </div>
        <div className="grid min-w-0 gap-4 sm:grid-cols-2">
          {(
            [
              ['favoriteMovies', 'Favorite movies', 'The comfort rewatches'],
              ['favoriteSongs', 'Favorite songs', 'Song title — artist'],
              ['favoriteFoods', 'Favorite food', 'The way to my heart'],
              ['hobbies', 'Hobbies & little joys', 'What makes me lose track of time'],
            ] as const
          ).map(([key, label, placeholder]) => (
            <div key={key}>
              <label htmlFor={`profile-${key}`} className="field-label">
                {label}
              </label>
              <textarea
                id={`profile-${key}`}
                className="field"
                rows={4}
                maxLength={3220}
                value={lists[key]}
                onChange={(e) => setLists((current) => ({ ...current, [key]: e.target.value }))}
                placeholder={placeholder}
              />
              <p className="mt-1 text-xs text-ink-soft">One per line · up to 20 favorites</p>
            </div>
          ))}
        </div>
        <div>
          <label htmlFor="profile-love" className="field-label">
            I feel loved when…
          </label>
          <input
            id="profile-love"
            className="field"
            maxLength={160}
            value={draft.loveLanguage}
            onChange={(e) => change('loveLanguage', e.target.value)}
            placeholder="The little things mean everything"
          />
        </div>
        <div>
          <label htmlFor="profile-facts" className="field-label">
            Tiny facts about me
          </label>
          <textarea
            id="profile-facts"
            className="field font-note text-lg"
            maxLength={1500}
            rows={3}
            value={draft.funFacts}
            onChange={(e) => change('funFacts', e.target.value)}
            placeholder="My quirks, my secret talents, my very specific opinions…"
          />
        </div>
        <div>
          <label htmlFor="profile-wish" className="field-label">
            A little wish for us
          </label>
          <textarea
            id="profile-wish"
            className="field font-note text-lg"
            maxLength={500}
            rows={2}
            value={draft.littleWish}
            onChange={(e) => change('littleWish', e.target.value)}
            placeholder="Someday, you and me…"
          />
        </div>
        {error && (
          <p role="alert" className="form-error">
            {error}
          </p>
        )}
        <div className="flex flex-wrap gap-3 border-t border-[#eadfd6] pt-5">
          <button type="submit" className="btn-primary">
            {busy ? (
              <LoaderCircle size={16} className="animate-spin" aria-hidden="true" />
            ) : (
              <Heart size={16} aria-hidden="true" />
            )}
            {busy ? 'Keeping your details safe…' : 'Save profile'}
          </button>
          <button type="button" onClick={onCancel} className="btn-secondary">
            <ArrowLeft size={15} aria-hidden="true" />
            Back to profile
          </button>
        </div>
      </fieldset>
    </form>
  )
}

export default function ProfilesPage({ person, profiles, onSave, onDirtyChange }: Props) {
  const { play, celebrate } = useDelight()
  const today = useToday()
  const [selected, setSelected] = useState(person)
  const [editing, setEditing] = useState(false)
  const [expected, setExpected] = useState<PersonProfile | undefined>()
  const [dirty, setDirty] = useState(false)
  const [busy, setBusy] = useState(false)
  const [flipped, setFlipped] = useState(false)
  const [surprise, setSurprise] = useState(-1)
  const [saved, setSaved] = useState(false)
  const profile = profiles?.[selected] ?? emptyProfile(selected)
  const age = profileAge(profile, today)
  const report = useCallback(
    (value: boolean) => {
      setDirty(value)
      onDirtyChange(value)
    },
    [onDirtyChange],
  )
  const canLeave = () =>
    !busy &&
    (!dirty ||
      window.confirm(
        'Leave these unsaved profile details? Your saved profile will stay unchanged.',
      ))
  const favorites = [
    ...profile.favoriteMovies.map((text) => `A movie I love: ${text}`),
    ...profile.favoriteSongs.map((text) => `A song on repeat: ${text}`),
    ...profile.favoriteFoods.map((text) => `A little comfort: ${text}`),
    ...profile.hobbies.map((text) => `A little joy: ${text}`),
  ]
  return (
    <div className="mx-auto max-w-5xl">
      <div className="text-center">
        <p className="eyebrow">a field guide to our favorite humans</p>
        <h1 className="mt-2 font-hand text-5xl sm:text-6xl">Two little worlds. One us.</h1>
        <p className="mx-auto mt-3 max-w-xl text-sm leading-6 text-ink-soft">
          The comfort movies, the songs on repeat, and all the beautifully specific things that make
          you, you.
        </p>
      </div>
      <div className="mx-auto my-7 grid max-w-md grid-cols-2 gap-3" aria-label="Choose a profile">
        {PEOPLE.map((name) => (
          <button
            key={name}
            type="button"
            className="profile-tab profile-surface"
            data-theme={(profiles?.[name] ?? emptyProfile(name)).theme}
            aria-pressed={selected === name}
            disabled={busy}
            onClick={() => {
              if (name === selected || !canLeave()) return
              play('page')
              setSelected(name)
              setEditing(false)
              report(false)
              setFlipped(false)
              setSurprise(-1)
              setSaved(false)
            }}
          >
            <span aria-hidden="true">{(profiles?.[name] ?? emptyProfile(name)).avatar}</span>
            {name}
            {name === person && (
              <span className="text-[10px] font-bold uppercase tracking-wider">you</span>
            )}
          </button>
        ))}
      </div>
      {editing ? (
        <ProfileEditor
          key={selected}
          person={selected}
          original={expected ?? emptyProfile(selected)}
          expected={expected}
          onDirtyChange={report}
          onBusyChange={setBusy}
          onCancel={() => {
            if (canLeave()) {
              setEditing(false)
              report(false)
            }
          }}
          onSave={async (name, next, base) => {
            await onSave(name, next, base)
            setEditing(false)
            report(false)
            setSaved(true)
            celebrate('save')
          }}
        />
      ) : (
        <div className="grid items-start gap-6 lg:grid-cols-[310px_minmax(0,1fr)]">
          <aside
            className="profile-surface paper-card relative p-6 text-center"
            data-theme={profile.theme}
            aria-label={`${selected}’s profile card`}
          >
            <span
              className="tape tape-butter -top-3 left-1/2 -translate-x-1/2 rotate-[-5deg]"
              aria-hidden="true"
            />
            <span className="profile-avatar profile-avatar-large mx-auto" aria-hidden="true">
              {profile.avatar}
            </span>
            <p className="eyebrow mt-5">one very lovable human</p>
            <h2 className="mt-1 break-words font-hand text-5xl">{selected}</h2>
            {profile.nickname && (
              <p className="mt-1 break-words font-note text-xl">“{profile.nickname}”</p>
            )}
            {profile.pronouns && <p className="mt-2 text-xs text-ink-soft">{profile.pronouns}</p>}
            <div className="mt-5 space-y-3 text-xs text-ink-soft">
              {age !== null && (
                <p className="flex items-center justify-center gap-2">
                  <Cake size={15} aria-hidden="true" />
                  {age} years of being {selected}
                </p>
              )}
              {profile.birthday && <p>Birthday · {formatDate(profile.birthday)}</p>}
              {profile.location && (
                <p className="flex items-center justify-center gap-2 break-words">
                  <MapPin size={15} className="shrink-0" aria-hidden="true" />
                  {profile.location}
                </p>
              )}
              {profile.favoriteColor && (
                <p className="flex items-center justify-center gap-2">
                  <Palette size={15} aria-hidden="true" />
                  {profile.favoriteColor}
                </p>
              )}
            </div>
            <button
              type="button"
              className="btn-secondary mt-6 w-full"
              onClick={() => {
                play('page')
                setExpected(profiles?.[selected] ? structuredClone(profiles[selected]) : undefined)
                setEditing(true)
                setSaved(false)
              }}
            >
              <Feather size={15} aria-hidden="true" />
              Edit {selected}’s profile
            </button>
            <p className="mt-4 text-[11px] leading-5 text-ink-soft">
              A private page for the two of you.
              <br />
              No detail is required.
            </p>
          </aside>
          <div className="min-w-0 space-y-5">
            {saved && (
              <output className="flex items-center gap-2 rounded-2xl bg-[#edf4ec] p-4 text-xs font-bold text-[#356346]">
                <Check size={16} aria-hidden="true" />
                Profile saved to Neon, with a little love.
              </output>
            )}
            <section className="paper-card p-5 sm:p-6">
              <p className="eyebrow">hello, it’s me</p>
              <h2 className="mt-1 font-hand text-3xl">A little about {selected}</h2>
              <p className="mt-3 whitespace-pre-wrap break-words font-note text-xl leading-8 text-ink-soft">
                {profile.about ||
                  `This little page is waiting for ${selected}’s story. Add a few favorites, a tiny introduction, or just a sticker that feels like you.`}
              </p>
              {profile.loveLanguage && (
                <div className="mt-5 border-t border-dashed border-[#e5d5c9] pt-4">
                  <p className="flex items-center gap-2 text-xs font-bold text-rose">
                    <Heart size={14} aria-hidden="true" />I feel loved when…
                  </p>
                  <p className="mt-2 break-words font-note text-lg text-ink-soft">
                    {profile.loveLanguage}
                  </p>
                </div>
              )}
            </section>
            <div className="grid min-w-0 gap-4 sm:grid-cols-2">
              <FavoriteShelf
                title="Comfort movies"
                icon={<Clapperboard size={17} className="text-rose" aria-hidden="true" />}
                items={profile.favoriteMovies}
              />
              <FavoriteShelf
                title="Songs on repeat"
                icon={<Music2 size={17} className="text-rose" aria-hidden="true" />}
                items={profile.favoriteSongs}
              />
              <FavoriteShelf
                title="Favorite bites"
                icon={<Utensils size={17} className="text-rose" aria-hidden="true" />}
                items={profile.favoriteFoods}
              />
              <FavoriteShelf
                title="Little joys"
                icon={<Sprout size={17} className="text-rose" aria-hidden="true" />}
                items={profile.hobbies}
              />
            </div>
            <div
              className="profile-surface rounded-2xl border border-[#e7d7cd] p-5"
              data-theme={profile.theme}
            >
              <button
                type="button"
                aria-expanded={flipped}
                aria-controls="profile-tiny-note"
                className="flex min-h-11 w-full items-center justify-between gap-3 text-left text-sm font-bold"
                onClick={() => {
                  setFlipped((value) => !value)
                  play('tap')
                }}
              >
                <span className="flex items-center gap-2">
                  <Sparkles size={17} aria-hidden="true" />
                  {flipped ? 'A little peek into my world' : 'Open my tiny note'}
                </span>
                <span aria-hidden="true">{flipped ? '−' : '+'}</span>
              </button>
              <div
                id="profile-tiny-note"
                hidden={!flipped}
                className="mt-3 space-y-4 border-t border-[#ddcfc5] pt-4 font-note text-xl text-ink-soft"
              >
                <p className="whitespace-pre-wrap break-words">
                  {profile.funFacts || 'A few tiny facts are waiting to be written.'}
                </p>
                <p className="whitespace-pre-wrap break-words">
                  <span className="block font-body text-xs font-bold text-rose">
                    A LITTLE WISH FOR US
                  </span>
                  {profile.littleWish || 'A little wish is waiting to be written.'}
                </p>
              </div>
            </div>
            {favorites.length > 0 && (
              <section className="rounded-2xl border border-dashed border-[#ddc8bb] bg-[#fff8e9] p-5 text-center">
                <button
                  type="button"
                  className="btn-secondary"
                  onClick={() => {
                    setSurprise((value) => (value + 1) % favorites.length)
                    play('tap')
                  }}
                >
                  <Shuffle size={15} aria-hidden="true" />
                  Shuffle a favorite
                </button>
                <output className="mt-3 block break-words font-note text-xl text-ink-soft">
                  {surprise >= 0
                    ? favorites[surprise % favorites.length]
                    : 'A tiny lucky dip into my favorite things.'}
                </output>
              </section>
            )}
          </div>
        </div>
      )}
    </div>
  )
}
