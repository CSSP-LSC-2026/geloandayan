import {
  ArrowRight,
  BookHeart,
  Flower2,
  Heart,
  ImagePlus,
  Images,
  Sparkles,
  Video,
} from 'lucide-react'
import { feedbackPoint, useDelight } from '../lib/delight'
import { formatDate, promptForDate, todayStr } from '../lib/prompts'
import type { DayStory, Memory, Tab } from '../types'
import PolaroidCard from './PolaroidCard'

interface Props {
  memories: Memory[]
  stories: DayStory[]
  onNavigate: (tab: Tab) => void
  onOpenMemory: (memory: Memory) => void
}

export default function HomePage({ memories, stories, onNavigate, onOpenMemory }: Props) {
  const { celebrate } = useDelight()
  const today = todayStr()
  const todayStory = stories.find((s) => s.date === today)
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
              onClick={() => onNavigate('add')}
              className="btn-primary"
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
              Write our daily story
              <ArrowRight size={15} aria-hidden="true" />
            </button>
          </div>
          <button
            type="button"
            data-sound="handled"
            aria-label="Send a little love"
            className="cover-note love-note font-note"
            onClick={(event) => celebrate('love', feedbackPoint(event.currentTarget))}
          >
            <Heart size={15} aria-hidden="true" />
            send a little love
            <Sparkles size={12} aria-hidden="true" />
          </button>
        </div>
        <div className="cover-art" aria-hidden="true">
          <div className="cover-grid" />
          <div className="cover-photo cover-photo-back">
            <span className="tape tape-mint -top-3 left-8 rotate-[6deg]" />
            <img
              src={ownPhotos[1]?.mediaUrl || '/images/coffee.jpg'}
              onError={(e) => {
                e.currentTarget.src = '/images/coffee.jpg'
              }}
              alt=""
              className="aspect-square w-full object-cover"
            />
            <p className="cover-caption font-hand">the sweetest little things</p>
          </div>
          <div className="cover-photo cover-photo-front">
            <span className="tape tape-pink -top-3 left-1/2 -translate-x-1/2 rotate-[-7deg]" />
            <img
              src={ownPhotos[0]?.mediaUrl || '/images/sunset.jpg'}
              onError={(e) => {
                e.currentTarget.src = '/images/sunset.jpg'
              }}
              alt=""
              className="aspect-[5/4] w-full object-cover"
            />
            <p className="cover-caption font-hand">a moment worth keeping</p>
          </div>
          <Flower2 className="cover-flower" size={66} strokeWidth={1.4} />
          <div className="love-stamp">
            <Heart size={24} strokeWidth={1.5} />
            <span className="font-hand text-xl">for keeps</span>
          </div>
          <Sparkles
            className="cover-twinkle absolute right-2 top-8 text-[#ba8b60]"
            size={31}
            strokeWidth={1.3}
          />
          <svg className="cover-arrow" viewBox="0 0 150 65" fill="none">
            <path
              d="M5 44C27 66 77 63 94 41 110 21 96 8 83 18 72 28 99 55 140 13m-15 2 17-5-3 17"
              stroke="currentColor"
              strokeWidth="1.6"
              strokeLinecap="round"
              strokeDasharray="4 5"
            />
          </svg>
        </div>
        <div className="cover-footer" aria-hidden="true">
          <span>THE GELO & AYAN CHRONICLES</span>
          <span>VOL. 01 · STILL WRITING OUR STORY</span>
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
            onClick={() => onNavigate('story')}
            className="mt-4 flex min-h-10 items-center gap-2 text-xs font-bold text-rose"
          >
            {todayStory ? 'Read or edit today’s story' : 'Write today’s little story'}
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
              <div key={stat.label}>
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
