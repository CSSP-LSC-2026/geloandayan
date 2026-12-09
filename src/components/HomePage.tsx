import {
  ArrowRight,
  BookHeart,
  Flower2,
  Feather,
  Heart,
  ImagePlus,
  Shuffle,
  X,
  Images,
  Sparkles,
  Video,
} from 'lucide-react'
import { useId, useRef, useState } from 'react'
import { feedbackPoint, useDelight } from '../lib/delight'
import { formatDate, promptForDate } from '../lib/prompts'
import { monthlyEdition } from '../lib/edition'
import { useToday } from '../lib/useToday'
import { compareStories } from '../lib/story-threads'
import type { DayStory, Memory, Tab } from '../types'
import PolaroidCard from './PolaroidCard'
import StoryKindBadge from './StoryKindBadge'

interface Props {
  memories: Memory[]
  stories: DayStory[]
  onNavigate: (tab: Tab) => void
  onWriteStory: () => void
  onOpenMemory: (memory: Memory) => void
}

const LITTLE_NOTES = [
  'The ordinary days with your favorite person are a kind of magic, too.',
  'A tiny reminder: you don’t need a big occasion to make a beautiful memory.',
  'One photo. One little story. A whole lot of us.',
  'Here’s to all the chapters you haven’t lived yet.',
  'Keep the blurry photos, the silly stories, and the beautifully imperfect days.',
]

function CoverPhoto({
  memory,
  front,
  onOpen,
}: {
  memory?: Memory
  front?: boolean
  onOpen: (memory: Memory) => void
}) {
  const fallback = front ? '/images/sunset.jpg' : '/images/coffee.jpg'
  const content = (
    <>
      <span
        className={`tape ${front ? 'tape-pink -top-3 left-1/2 -translate-x-1/2 rotate-[-7deg]' : 'tape-mint -top-3 left-8 rotate-[6deg]'}`}
        aria-hidden="true"
      />
      <img
        src={memory?.mediaUrl || fallback}
        onError={(event) => {
          if (!event.currentTarget.src.endsWith(fallback)) event.currentTarget.src = fallback
        }}
        alt=""
        className={`${front ? 'aspect-[5/4]' : 'aspect-square'} w-full object-cover`}
      />
      <p className="cover-caption font-hand">
        {front ? 'a moment worth keeping' : 'the sweetest little things'}
      </p>
      {memory && (
        <span className="cover-photo-hint">
          <BookHeart size={12} aria-hidden="true" />
          tap to revisit
        </span>
      )}
    </>
  )
  const className = `cover-photo ${front ? 'cover-photo-front' : 'cover-photo-back'} ${memory ? 'cover-photo-button' : ''}`
  return memory ? (
    <button
      type="button"
      data-sound="handled"
      className={className}
      onClick={() => onOpen(memory)}
      aria-label={`Revisit a memory: ${memory.title}`}
    >
      {content}
    </button>
  ) : (
    <div className={className} aria-hidden="true">
      {content}
    </div>
  )
}

export default function HomePage({
  memories,
  stories,
  onNavigate,
  onWriteStory,
  onOpenMemory,
}: Props) {
  const { celebrate, play } = useDelight()
  const today = useToday()
  const edition = monthlyEdition(today)
  const [noteIndex, setNoteIndex] = useState(-1)
  const [lastSurprise, setLastSurprise] = useState('')
  const letterId = useId()
  const noteOrigin = useRef<HTMLElement | null>(null)
  const sendLove = (element: HTMLElement) => {
    noteOrigin.current = element
    setNoteIndex((index) => (index + 1) % LITTLE_NOTES.length)
    celebrate('love', feedbackPoint(element))
  }
  const todayStories = stories.filter((s) => s.date === today).sort(compareStories)
  const todayStory = todayStories.at(-1)
  const photos = memories.filter((m) => m.type === 'photo')
  const ownPhotos = photos.filter((m) => !m.example).sort((a, b) => b.date.localeCompare(a.date))
  const featured = [...memories].sort((a, b) => b.date.localeCompare(a.date)).slice(0, 3)
  const examples = memories.some((m) => m.example)

  return (
    <div>
      <section className="home-cover relative" aria-labelledby="cover-title">
        <div className="cover-copy">
          <span className="inline-flex items-center gap-2 rounded-full border border-[#e8c8c6] bg-paper/70 px-3 py-1.5 text-[10px] font-bold uppercase tracking-[.16em] text-rose">
            <Heart size={11} fill="currentColor" aria-hidden="true" />
            Our happy little place
          </span>
          <p className="cover-greeting font-note">hello, favorite person.</p>
          <div className="cover-heading">
            <h1 id="cover-title" className="cover-title font-hand">
              <span>Gelo</span> <span className="cover-ampersand text-rose">&</span>{' '}
              <span>Ayan</span>
            </h1>
            <p className="cover-subtitle font-hand text-rose">a little book of us.</p>
          </div>
          <p className="cover-description">
            For the big adventures and the beautifully ordinary days. A place for all the little
            things that make us, <span className="font-bold text-ink">us.</span>
          </p>
          <div className="cover-actions">
            <button
              type="button"
              data-sound="handled"
              onClick={onWriteStory}
              className="btn-primary"
            >
              <Feather size={17} aria-hidden="true" />
              Write a story
            </button>
            <button
              type="button"
              data-sound="handled"
              onClick={() => onNavigate('add')}
              className="btn-secondary"
            >
              <ImagePlus size={17} aria-hidden="true" />
              Add a memory
            </button>
            <button
              type="button"
              data-sound="handled"
              onClick={() => onNavigate('story')}
              className="flex min-h-11 items-center gap-2 px-1 text-xs font-bold text-rose"
            >
              Open our daily stories
              <ArrowRight size={15} aria-hidden="true" />
            </button>
          </div>
          <button
            type="button"
            data-sound="handled"
            aria-label="Send a little love"
            className="cover-note love-note font-note"
            onClick={(event) => sendLove(event.currentTarget)}
            aria-expanded={noteIndex >= 0}
            aria-controls={letterId}
          >
            <Heart size={15} aria-hidden="true" />
            send a little love
            <Sparkles size={12} aria-hidden="true" />
          </button>
          <div id={letterId} hidden={noteIndex < 0} className="cover-letter">
            <span className="cover-letter-fold" aria-hidden="true" />
            <div className="flex items-center justify-between gap-3">
              <p className="eyebrow">a tiny reminder, just for you</p>
              <button
                type="button"
                data-sound="handled"
                aria-label="Fold up the little note"
                onClick={() => {
                  setNoteIndex(-1)
                  play('soften')
                  noteOrigin.current?.focus({ preventScroll: true })
                }}
                className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full hover:bg-[#fce8ed]"
              >
                <X size={14} aria-hidden="true" />
              </button>
            </div>
            <p className="cover-letter-message font-note" aria-live="polite" aria-atomic="true">
              <span key={noteIndex}>{LITTLE_NOTES[noteIndex] ?? ''}</span>
            </p>
            <span className="mt-3 block font-hand text-lg text-rose" aria-hidden="true">
              a little love, for keeps ♡
            </span>
          </div>
        </div>
        <div className="cover-art">
          <div className="cover-grid" aria-hidden="true" />
          <CoverPhoto memory={ownPhotos[1]} onOpen={onOpenMemory} />
          <CoverPhoto front memory={ownPhotos[0]} onOpen={onOpenMemory} />
          <Flower2 className="cover-flower" size={66} strokeWidth={1.4} aria-hidden="true" />
          <button
            type="button"
            className="love-stamp"
            data-sound="handled"
            aria-label="Open a little love note"
            aria-expanded={noteIndex >= 0}
            aria-controls={letterId}
            onClick={(event) => sendLove(event.currentTarget)}
          >
            <Heart size={24} strokeWidth={1.5} aria-hidden="true" />
            <span className="love-stamp-label font-hand">for keeps</span>
          </button>
          <Sparkles
            className="cover-twinkle absolute right-2 top-8 text-[#ba8b60]"
            size={31}
            strokeWidth={1.3}
            aria-hidden="true"
          />
          <svg className="cover-arrow" viewBox="0 0 150 65" fill="none" aria-hidden="true">
            <path
              d="M5 44C27 66 77 63 94 41 110 21 96 8 83 18 72 28 99 55 140 13m-15 2 17-5-3 17"
              stroke="currentColor"
              strokeWidth="1.6"
              strokeLinecap="round"
              strokeDasharray="4 5"
            />
          </svg>
        </div>
        <div className="cover-footer">
          <span>THE GELO & AYAN CHRONICLES</span>
          <span className="cover-edition" aria-label={`Volume ${edition.number}, ${edition.month}`}>
            <span key={edition.volume} className="cover-volume">
              VOL. {edition.volume}
            </span>{' '}
            · {edition.month.toUpperCase()}
          </span>
        </div>
      </section>

      <div className="mt-7 grid items-stretch gap-5 lg:grid-cols-[1fr_330px]">
        <section
          className="paper-card scrapbook-enter relative p-5 sm:p-6"
          aria-labelledby="daily-prompt-title"
        >
          <span className="tape tape-butter -top-3 right-10 rotate-[5deg]" />
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="eyebrow flex items-center gap-1.5">
              <BookHeart size={14} aria-hidden="true" />A page for today
            </p>
            <p className="text-[11px] font-semibold text-ink-soft">{formatDate(today)}</p>
          </div>
          <h2 id="daily-prompt-title" className="mt-3 max-w-xl font-hand text-[32px] leading-tight">
            {todayStory ? todayStory.title : `“${promptForDate(today)}”`}
          </h2>
          {todayStory && (
            <div className="mt-3">
              <StoryKindBadge category={todayStory.category} />
            </div>
          )}
          {todayStory ? (
            <p className="mt-2 line-clamp-2 font-note text-lg leading-6 text-ink-soft">
              {todayStory.content}
            </p>
          ) : (
            <p className="mt-2 text-xs leading-relaxed text-ink-soft">
              A sentence or a whole page. Save a little piece of today.
            </p>
          )}
          <button
            type="button"
            data-sound="handled"
            onClick={() => (todayStory ? onNavigate('story') : onWriteStory())}
            className="mt-4 flex min-h-10 items-center gap-2 text-xs font-bold text-rose"
          >
            {todayStories.length > 1
              ? `Read today’s thread · ${todayStories.length} entries`
              : todayStory
                ? 'Read today’s story'
                : 'Write today’s little story'}
            <ArrowRight size={15} aria-hidden="true" />
          </button>
        </section>
        <section
          className="scrapbook-enter rounded-[20px] border border-[#dbe4d8] bg-[#eff3e9] p-6"
          style={{ animationDelay: '80ms' }}
          aria-labelledby="collection-title"
        >
          <h2 id="collection-title" className="font-hand text-[28px]">
            Our little collection
          </h2>
          <div className="mt-4 grid grid-cols-3 gap-3">
            {[
              {
                icon: Images,
                value: photos.length,
                label: photos.length === 1 ? 'photo' : 'photos',
              },
              {
                icon: Video,
                value: memories.length - photos.length,
                label: memories.length - photos.length === 1 ? 'little film' : 'little films',
              },
              {
                icon: BookHeart,
                value: stories.length,
                label: stories.length === 1 ? 'story' : 'stories',
              },
            ].map((stat) => (
              <div key={stat.label} className="collection-stat">
                <stat.icon
                  size={16}
                  className="text-[#56745c]"
                  strokeWidth={1.6}
                  aria-hidden="true"
                />
                <p className="mt-1 font-hand text-4xl leading-none">{stat.value}</p>
                <p className="mt-1 text-[10px] font-semibold text-[#536456]">{stat.label}</p>
              </div>
            ))}
          </div>
          <button
            type="button"
            data-sound="handled"
            onClick={() => onNavigate('memories')}
            className="mt-5 flex min-h-9 items-center gap-2 text-xs font-bold text-[#416248]"
          >
            Turn the pages
            <ArrowRight size={14} aria-hidden="true" />
          </button>
          <button
            type="button"
            data-sound="handled"
            aria-label="Surprise me with a memory"
            disabled={!memories.length}
            className="surprise-memory"
            onClick={() => {
              const choices = memories.filter((memory) => memory.id !== lastSurprise)
              const memory = choices[Math.floor(Math.random() * choices.length)] ?? memories[0]
              if (!memory) return
              setLastSurprise(memory.id)
              play('reveal')
              onOpenMemory(memory)
            }}
          >
            <Shuffle size={15} aria-hidden="true" />
            Surprise me<span className="font-note text-sm font-normal">a page to revisit</span>
          </button>
        </section>
      </div>

      <section className="mt-10" aria-labelledby="recent-title">
        <div className="flex items-end justify-between gap-4">
          <div>
            <p className="eyebrow">the good stuff, for keeps</p>
            <h2 id="recent-title" className="mt-1 font-hand text-4xl">
              Recently tucked away
            </h2>
          </div>
          <button
            type="button"
            data-sound="handled"
            onClick={() => onNavigate('memories')}
            className="flex min-h-10 shrink-0 items-center gap-1.5 text-xs font-bold text-rose"
          >
            View all
            <ArrowRight size={14} aria-hidden="true" />
          </button>
        </div>
        {examples && (
          <p className="mt-2 text-xs leading-relaxed text-ink-soft">
            A few example pages to inspire you. Your own story starts with{' '}
            <button
              type="button"
              data-sound="handled"
              onClick={() => onNavigate('add')}
              className="font-bold text-rose underline underline-offset-2"
            >
              Add a memory
            </button>
            .
          </p>
        )}
        {featured.length ? (
          <div className="mt-7 grid gap-7 sm:grid-cols-2 lg:grid-cols-3">
            {featured.map((m, i) => (
              <PolaroidCard key={m.id} memory={m} index={i} onClick={() => onOpenMemory(m)} />
            ))}
          </div>
        ) : (
          <div className="empty-state mt-5">
            <ImagePlus
              size={34}
              className="mx-auto text-rose"
              strokeWidth={1.5}
              aria-hidden="true"
            />
            <h3 className="mt-3 font-hand text-3xl">The best pages are still unwritten.</h3>
            <p className="mt-2 text-sm text-ink-soft">
              Add your first photo or video. Let’s make this little book yours.
            </p>
            <button
              type="button"
              data-sound="handled"
              onClick={() => onNavigate('add')}
              className="btn-primary mt-5"
            >
              Add our first memory
            </button>
          </div>
        )}
      </section>
    </div>
  )
}
