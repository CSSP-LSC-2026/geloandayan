import { AnimatePresence, MotionConfig, motion } from 'framer-motion'
import {
  BookHeart,
  Check,
  Download,
  Heart,
  Home,
  Images,
  LoaderCircle,
  LockKeyhole,
  Plus,
  Users,
  X,
} from 'lucide-react'
import { lazy, Suspense, useCallback, useEffect, useRef, useState } from 'react'
import AddMemory from './components/AddMemory'
import DelightControls from './components/DelightControls'
import type { FeedbackPoint } from './lib/delight'
import { feedbackPoint, useDelight } from './lib/delight'
import BackupModal from './components/BackupModal'
import HomePage from './components/HomePage'
import MemoriesPage from './components/MemoriesPage'
import MemoryModal from './components/MemoryModal'
import StoryPage from './components/StoryPage'
import PersonChooser from './components/PersonChooser'
import { emptyProfile } from './lib/profiles'
import Modal from './components/Modal'
import UnlockScrapbook from './components/UnlockScrapbook'
import { ApiError, lockScrapbook } from './lib/api'
import { readScrapbook, storageError, updateScrapbook, uploadMedia } from './lib/storage'
import type { DayStory, Memory, Person, PersonProfile, ScrapbookData, Tab } from './types'

const ProfilesPage = lazy(() => import('./components/ProfilesPage'))

const NAV = [
  { id: 'home', label: 'Home', mobile: 'Home', icon: Home },
  { id: 'memories', label: 'Our memories', mobile: 'Memories', icon: Images },
  { id: 'story', label: 'Daily stories', mobile: 'Stories', icon: BookHeart },
  { id: 'profiles', label: 'Our profiles', mobile: 'Profiles', icon: Users },
  { id: 'add', label: 'Add a memory', mobile: 'Add', icon: Plus },
] as const

export default function App() {
  const { motionEnabled, play, celebrate } = useDelight()
  const reducedMotion = !motionEnabled
  // Intentionally not persisted: every site opening/reload asks who is here.
  const [person, setPerson] = useState<Person | null>(null)
  const [tab, setTab] = useState<Tab>('home')
  const [storyIntent, setStoryIntent] = useState<'read' | 'write'>('read')
  const [data, setData] = useState<ScrapbookData | null>(null)
  const [loadError, setLoadError] = useState('')
  const [locked, setLocked] = useState<'login' | 'change-password' | null>(null)
  const [saving, setSaving] = useState(false)
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [backupOpen, setBackupOpen] = useState(false)
  const [dirty, setDirty] = useState(false)
  const [notice, setNotice] = useState<{ text: string; error?: boolean } | null>(null)
  const queue = useRef<Promise<unknown>>(Promise.resolve())

  useEffect(() => {
    let active = true
    const lock = (event: Event) => {
      const detail = (event as CustomEvent<{ passwordChangeRequired?: boolean }>).detail
      setLocked(detail?.passwordChangeRequired ? 'change-password' : 'login')
    }
    window.addEventListener('scrapbook:locked', lock)
    readScrapbook()
      .then((d) => {
        if (active) setData(d)
      })
      .catch((e) => {
        if (active) {
          if (e instanceof ApiError && e.status === 401) setLocked('login')
          else if (e instanceof ApiError && e.code === 'PASSWORD_CHANGE_REQUIRED')
            setLocked('change-password')
          else setLoadError(storageError(e))
        }
      })
    return () => {
      active = false
      window.removeEventListener('scrapbook:locked', lock)
    }
  }, [])

  useEffect(() => {
    if (!dirty) return
    const warn = (e: BeforeUnloadEvent) => {
      e.preventDefault()
      e.returnValue = ''
    }
    window.addEventListener('beforeunload', warn)
    return () => window.removeEventListener('beforeunload', warn)
  }, [dirty])

  useEffect(() => {
    if (!notice || notice.error) return
    const timer = window.setTimeout(() => setNotice(null), 5000)
    return () => window.clearTimeout(timer)
  }, [notice])

  const unlock = () => {
    play('page')
    setLocked(null)
    window.dispatchEvent(new Event('scrapbook:unlocked'))
    if (!data) {
      setLoadError('')
      readScrapbook()
        .then(setData)
        .catch((error) => {
          if (error instanceof ApiError && error.status === 401) setLocked('login')
          else if (error instanceof ApiError && error.code === 'PASSWORD_CHANGE_REQUIRED')
            setLocked('change-password')
          else setLoadError(storageError(error))
        })
    }
  }

  const hasData = Boolean(data)

  // Refresh other-device saves only while the editor is clean. Never replace a draft.
  useEffect(() => {
    if (!hasData || dirty || saving || locked || backupOpen || selectedId) return
    let active = true
    let inFlight = false
    const refresh = async () => {
      if (document.visibilityState !== 'visible' || inFlight) return
      inFlight = true
      try {
        const next = await readScrapbook()
        if (active) setData(next)
      } catch (error) {
        if (
          active &&
          !(
            error instanceof ApiError &&
            (error.status === 401 || error.code === 'PASSWORD_CHANGE_REQUIRED')
          )
        )
          setNotice({ text: storageError(error), error: true })
      } finally {
        inFlight = false
      }
    }
    const timer = window.setInterval(() => void refresh(), 30000)
    const onVisible = () => {
      void refresh()
    }
    window.addEventListener('focus', onVisible)
    document.addEventListener('visibilitychange', onVisible)
    return () => {
      active = false
      window.clearInterval(timer)
      window.removeEventListener('focus', onVisible)
      document.removeEventListener('visibilitychange', onVisible)
    }
  }, [hasData, dirty, saving, locked, backupOpen, selectedId])

  const commit = useCallback(
    (
      transform: (current: ScrapbookData) => ScrapbookData | Promise<ScrapbookData>,
      options: { replace?: boolean } = {},
    ): Promise<void> => {
      const operation = queue.current
        .catch(() => undefined)
        .then(async () => {
          setSaving(true)
          try {
            setData(await updateScrapbook(transform, options))
          } finally {
            setSaving(false)
          }
        })
      queue.current = operation
      return operation
    },
    [],
  )

  const go = (next: Tab, force = false, storyAction: 'read' | 'write' = 'read') => {
    if (next === tab || (saving && !force)) return
    if (!force && dirty && !window.confirm('You have an unsaved page. Leave without saving it?'))
      return
    if (!force) play('page')
    setDirty(false)
    setStoryIntent(storyAction)
    setTab(next)
    window.scrollTo({ top: 0, behavior: motionEnabled ? 'smooth' : 'auto' })
  }

  const openMemory = (id: string) => {
    play('page')
    setSelectedId(id)
  }
  const toggleFavorite = async (id: string, origin: FeedbackPoint) => {
    let loved = false
    await commit((d) => {
      const memory = d.memories.find((entry) => entry.id === id)
      loved = Boolean(memory && !memory.favorite)
      return {
        ...d,
        memories: d.memories.map((m) => (m.id === id ? { ...m, favorite: !m.favorite } : m)),
      }
    })
    if (loved) celebrate('love', origin)
    else play('soften')
  }
  const saveMemory = async (
    memory: Memory,
    file?: Blob,
    onProgress?: (fraction: number) => void,
  ) => {
    const origin = feedbackPoint()
    let uploaded: Promise<string> | undefined
    await commit(async (d) => {
      // File previews are temporary object URLs. Upload the Blob directly and
      // replace its preview URL before validating/publishing any shared metadata.
      const mediaUrl = file ? await (uploaded ??= uploadMedia(file, onProgress)) : memory.mediaUrl
      return {
        ...d,
        memories: [
          { ...memory, mediaUrl },
          ...d.memories.filter((entry) => entry.id !== memory.id),
        ],
      }
    })
    setDirty(false)
    go('memories', true)
    celebrate('save', origin)
    setNotice({ text: 'A little moment, safely tucked away.' })
  }
  const assertStoryUnchanged = (current: ScrapbookData, id: string) => {
    const known = data?.stories.find((story) => story.id === id)
    const latest = current.stories.find((story) => story.id === id)
    if (JSON.stringify(known) !== JSON.stringify(latest)) {
      throw new Error(
        'This story entry changed on another device. Your draft is still here — copy it before refreshing to read the newer page.',
      )
    }
  }
  const saveStory = async (story: DayStory) => {
    const origin = feedbackPoint()
    await commit((d) => {
      assertStoryUnchanged(d, story.id)
      return { ...d, stories: [...d.stories.filter((s) => s.id !== story.id), story] }
    })
    celebrate('save', origin)
  }
  const deleteStory = async (id: string) => {
    await commit((d) => {
      const known = data?.stories.find((story) => story.id === id)
      if (known) assertStoryUnchanged(d, id)
      return { ...d, stories: d.stories.filter((story) => story.id !== id) }
    })
    play('soften')
  }

  const saveProfile = async (name: Person, profile: PersonProfile, expected?: PersonProfile) => {
    await commit((current) => {
      if (JSON.stringify(expected) !== JSON.stringify(current.profiles?.[name]))
        throw new Error(
          'This profile changed on another device. Your draft is still here — copy it before reopening the newer profile.',
        )
      return { ...current, profiles: { ...current.profiles, [name]: profile } }
    })
  }

  if (!data && locked)
    return (
      <div className="flex min-h-screen items-center justify-center p-5">
        <div className="paper-card w-full max-w-md">
          <UnlockScrapbook
            key={locked}
            onUnlock={unlock}
            requirePasswordChange={locked === 'change-password'}
            onRequirePasswordChange={() => setLocked('change-password')}
          />
        </div>
      </div>
    )

  if (!data)
    return (
      <div className="flex min-h-screen items-center justify-center p-6 text-center">
        <div className="max-w-md rounded-3xl border border-[#f1d9d7] bg-paper p-8 shadow-sm">
          <Heart className="mx-auto mb-4 text-rose" size={34} aria-hidden="true" />
          <h1 className="font-hand text-4xl">Gelo & Ayan’s scrapbook</h1>
          {loadError ? (
            <>
              <p role="alert" className="mt-4 text-sm text-ink-soft">
                We couldn’t open the scrapbook. {loadError}
              </p>
              <p className="mt-3 text-sm text-ink-soft">
                Your saved pages have not been changed. Check the connection or deployment setup,
                then try again.
              </p>
              <button
                type="button"
                onClick={() => window.location.reload()}
                className="btn-primary mt-5"
              >
                Try again
              </button>
            </>
          ) : (
            <output className="block mt-4 flex items-center justify-center gap-2 text-sm text-ink-soft">
              <LoaderCircle className="animate-spin" size={18} aria-hidden="true" />
              Opening our little world…
            </output>
          )}
        </div>
      </div>
    )

  if (!person) return <PersonChooser profiles={data.profiles} onChoose={setPerson} />

  const activeProfile = data.profiles?.[person] ?? emptyProfile(person)
  const selected = data.memories.find((m) => m.id === selectedId) ?? null
  return (
    <MotionConfig reducedMotion={motionEnabled ? 'never' : 'always'}>
      <div className="min-h-screen pb-24 lg:pb-0">
        <a href="#main" className="skip-link">
          Skip to the scrapbook
        </a>
        <header className="sticky top-0 z-30 border-b border-[#eee0d6] bg-cream/95 backdrop-blur-md">
          <div className="mx-auto flex max-w-6xl items-center justify-between gap-3 px-5 py-3.5 sm:px-8">
            <button
              type="button"
              data-sound="handled"
              onClick={() => go('home')}
              className="flex shrink-0 items-center gap-2.5 text-left"
              aria-label="Gelo & Ayan scrapbook home"
            >
              <span className="logo-mark">
                <Heart size={24} strokeWidth={1.8} fill="currentColor" aria-hidden="true" />
                <span className="logo-spark">✦</span>
              </span>
              <span>
                <span className="block font-hand text-[28px] leading-none">Gelo & Ayan</span>
                <span className="mt-1 block text-[9px] font-bold uppercase tracking-[.22em] text-ink-soft">
                  a little book of us
                </span>
              </span>
            </button>
            <nav aria-label="Main navigation" className="hidden items-center gap-1 lg:flex">
              {NAV.map((n) => (
                <button
                  type="button"
                  key={n.id}
                  data-sound="handled"
                  onClick={() => go(n.id)}
                  aria-current={tab === n.id ? 'page' : undefined}
                  className={`nav-link ${n.id === 'add' ? 'nav-add' : ''} ${tab === n.id ? 'is-active' : ''}`}
                >
                  <n.icon size={16} aria-hidden="true" />
                  {n.label}
                </button>
              ))}
            </nav>
            <div className="flex items-center gap-2">
              <button
                type="button"
                aria-label="Lock scrapbook"
                title="Lock scrapbook"
                disabled={saving}
                onClick={() => {
                  if (
                    dirty &&
                    !window.confirm('Lock the scrapbook without saving your current page?')
                  )
                    return
                  void lockScrapbook()
                    .then(() => window.location.reload())
                    .catch((error) => setNotice({ text: storageError(error), error: true }))
                }}
                className="flex h-10 w-10 items-center justify-center rounded-full border border-[#e8d8cd] bg-paper text-ink-soft hover:text-rose"
              >
                <LockKeyhole size={16} aria-hidden="true" />
              </button>
              <button
                type="button"
                data-sound="page"
                onClick={() => setBackupOpen(true)}
                className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-[#e8d8cd] bg-paper text-ink-soft transition hover:bg-[#fce8ed] hover:text-rose"
                aria-label="Backups and storage"
                title="Backups & storage"
              >
                <Download size={17} aria-hidden="true" />
              </button>
            </div>
          </div>
          <div className="delight-header-row identity-header-row">
            <button
              type="button"
              className="identity-switch"
              disabled={saving}
              aria-label={`Here as ${person}. Switch person`}
              onClick={() => {
                if (
                  dirty &&
                  !window.confirm(
                    'Switch people and leave your unsaved page? Your saved pages will stay unchanged.',
                  )
                )
                  return
                setDirty(false)
                setSelectedId(null)
                setBackupOpen(false)
                setTab('home')
                setPerson(null)
              }}
            >
              <span aria-hidden="true">{activeProfile.avatar}</span>
              <span>
                Here as <strong>{person}</strong>
              </span>
              <span className="text-[10px] underline underline-offset-4">switch</span>
            </button>
            <DelightControls />
          </div>
        </header>

        <main
          id="main"
          tabIndex={-1}
          className="mx-auto max-w-6xl px-5 pb-10 pt-7 outline-none sm:px-8 sm:pt-10"
        >
          <AnimatePresence mode="wait">
            <motion.div
              key={tab}
              initial={{ opacity: reducedMotion ? 1 : 0, y: reducedMotion ? 0 : 14 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: reducedMotion ? 1 : 0, y: reducedMotion ? 0 : -6 }}
              transition={{ duration: reducedMotion ? 0 : 0.28, ease: [0.22, 1, 0.36, 1] }}
            >
              {tab === 'home' && (
                <HomePage
                  memories={data.memories}
                  stories={data.stories}
                  onNavigate={go}
                  onWriteStory={() => go('story', false, 'write')}
                  onOpenMemory={(m) => openMemory(m.id)}
                />
              )}
              {tab === 'memories' && (
                <MemoriesPage
                  memories={data.memories}
                  onOpen={(m) => openMemory(m.id)}
                  onToggleFav={(id, origin) => {
                    void toggleFavorite(id, origin).catch((e) =>
                      setNotice({ text: storageError(e), error: true }),
                    )
                  }}
                  onAdd={() => go('add')}
                  onManageExamples={() => setBackupOpen(true)}
                />
              )}
              {tab === 'story' && (
                <StoryPage
                  stories={data.stories}
                  defaultAuthor={person}
                  startWriting={storyIntent === 'write'}
                  onSave={saveStory}
                  onDelete={deleteStory}
                  onDirtyChange={setDirty}
                />
              )}
              {tab === 'profiles' && (
                <Suspense
                  fallback={
                    <output className="block p-8 text-center font-note text-xl text-ink-soft">
                      Opening our little profiles…
                    </output>
                  }
                >
                  <ProfilesPage
                    person={person}
                    profiles={data.profiles}
                    onSave={saveProfile}
                    onDirtyChange={setDirty}
                  />
                </Suspense>
              )}
              {tab === 'add' && (
                <AddMemory
                  defaultAuthor={person}
                  onSave={saveMemory}
                  onCancel={() => go('memories')}
                  onDirtyChange={setDirty}
                />
              )}
            </motion.div>
          </AnimatePresence>
        </main>

        <footer className="mx-auto flex max-w-6xl flex-col items-center justify-between gap-3 border-t border-[#eee0d6] px-5 py-6 text-center sm:flex-row sm:px-8 sm:text-left">
          <p className="font-note text-lg text-ink-soft">
            every day is a page worth keeping{' '}
            <Heart size={13} className="ml-1 inline text-rose" aria-hidden="true" />
          </p>
          <button
            type="button"
            data-sound="page"
            onClick={() => setBackupOpen(true)}
            className="flex min-h-10 items-center gap-1.5 text-xs font-semibold text-ink-soft hover:text-rose"
          >
            {saving ? (
              <LoaderCircle size={13} className="animate-spin" aria-hidden="true" />
            ) : (
              <Check size={13} className="text-[#4d7556]" aria-hidden="true" />
            )}
            <span>{saving ? 'Saving…' : 'Saved to Neon'}</span>
            <span aria-hidden="true">·</span>
            <span className="underline underline-offset-4">Back up your memories</span>
          </button>
        </footer>

        <nav aria-label="Mobile navigation" className="mobile-nav lg:hidden">
          {NAV.map((n) => (
            <button
              type="button"
              key={n.id}
              data-sound="handled"
              onClick={() => go(n.id)}
              aria-current={tab === n.id ? 'page' : undefined}
              className={`flex flex-1 flex-col items-center gap-1 rounded-xl py-2 text-[11px] font-bold ${tab === n.id ? 'bg-[#fce8ed] text-rose' : 'text-ink-soft'}`}
            >
              <n.icon size={21} strokeWidth={tab === n.id ? 2.4 : 1.8} aria-hidden="true" />
              {n.mobile}
            </button>
          ))}
        </nav>

        {notice && (
          <div
            role={notice.error ? 'alert' : 'status'}
            className={`toast delight-toast ${notice.error ? 'toast-error' : ''}`}
          >
            <Heart size={16} aria-hidden="true" />
            <p>{notice.text}</p>
            <button type="button" aria-label="Dismiss notification" onClick={() => setNotice(null)}>
              <X size={16} aria-hidden="true" />
            </button>
          </div>
        )}
        <MemoryModal
          key={selectedId ?? 'closed'}
          memory={selected}
          onClose={() => setSelectedId(null)}
          onToggleFav={toggleFavorite}
          onDelete={async (id) => {
            await commit((d) => ({ ...d, memories: d.memories.filter((m) => m.id !== id) }))
            play('soften')
          }}
        />
        {locked && (
          <Modal open dismissible={false} titleId="unlock-title" onClose={() => {}}>
            <UnlockScrapbook
              key={locked}
              expired
              onUnlock={unlock}
              requirePasswordChange={locked === 'change-password'}
              onRequirePasswordChange={() => setLocked('change-password')}
            />
          </Modal>
        )}
        {backupOpen && (
          <BackupModal
            data={data}
            hasDraft={dirty}
            onClose={() => setBackupOpen(false)}
            onRestore={async (next) => {
              await commit(
                (current) => ({
                  ...next,
                  ...(next.profiles === undefined && current.profiles
                    ? { profiles: current.profiles }
                    : {}),
                }),
                { replace: true },
              )
              setDirty(false)
              setTab('home')
              celebrate('save')
            }}
            onClearExamples={async () => {
              await commit((d) => ({
                ...d,
                memories: d.memories.filter((m) => !m.example),
                stories: d.stories.filter((s) => !s.example),
              }))
              setTab('home')
              play('page')
            }}
          />
        )}
      </div>
    </MotionConfig>
  )
}
