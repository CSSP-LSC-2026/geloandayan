import {
  Plus,
  ArrowLeft,
  ArrowRight,
  BookOpen,
  CalendarDays,
  Feather,
  Heart,
  Type,
} from 'lucide-react'
import { useState } from 'react'
import { useDelight } from '../lib/delight'
import { formatDate } from '../lib/prompts'
import { storyTime } from '../lib/story-threads'
import { storyWordCount } from '../lib/story-kinds'
import type { DayStory } from '../types'
import StoryKindBadge from './StoryKindBadge'

interface Props {
  story: DayStory
  position: number
  total: number
  onEdit: () => void
  onWrite: () => void
  onPrevious?: () => void
  onNext?: () => void
  titleId?: string
  hideNavigation?: boolean
  hideWrite?: boolean
  justSaved?: boolean
}

export default function StoryReader({
  story,
  position,
  total,
  onEdit,
  onWrite,
  onPrevious,
  onNext,
  justSaved = false,
  titleId = 'reader-title',
  hideNavigation = false,
  hideWrite = false,
}: Props) {
  const { play } = useDelight()
  const [largeText, setLargeText] = useState(false)
  const words = storyWordCount(story.content)
  const minutes = Math.max(1, Math.ceil(words / 180))
  return (
    <article className="story-reader paper-card relative" aria-labelledby={titleId}>
      <span className="tape tape-pink -top-3 left-9 rotate-[-4deg]" aria-hidden="true" />
      <div className="story-reader-ribbon" aria-hidden="true">
        <Heart size={15} fill="currentColor" />
      </div>
      <header className="story-reader-header">
        <p className="eyebrow flex items-center gap-2">
          <BookOpen size={14} aria-hidden="true" />a page from our little book
        </p>
        <div className="mt-4 flex flex-wrap items-center gap-2">
          <StoryKindBadge category={story.category} />
          {story.example && <span className="example-label">Example story</span>}
        </div>
        <h2
          id={titleId}
          tabIndex={-1}
          className="mt-4 break-words font-hand text-[38px] leading-tight outline-none sm:text-5xl"
        >
          {story.title}
        </h2>
        <div className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-2 text-xs font-semibold text-ink-soft">
          <span className="flex items-center gap-1.5">
            <CalendarDays size={14} aria-hidden="true" />
            {formatDate(story.date)}
          </span>
          <span>By {story.author === 'Both' ? 'Gelo & Ayan' : story.author}</span>
          <span>{story.mood}</span>
          {storyTime(story) && <time dateTime={story.createdAt}>{storyTime(story)}</time>}
        </div>
      </header>
      <div className="story-reader-toolbar">
        <span>
          {words} {words === 1 ? 'word' : 'words'} · {minutes} min read
        </span>
        <button
          type="button"
          aria-label="Larger story text"
          aria-pressed={largeText}
          data-sound="handled"
          onClick={() => {
            setLargeText((value) => !value)
            play('tap')
          }}
          className="reader-type-toggle"
        >
          <Type size={15} aria-hidden="true" />
          {largeText ? 'Cozy text' : 'Larger text'}
        </button>
      </div>
      <div className="story-reader-content" data-large-text={largeText}>
        {story.content.split(/\n\s*\n/).map((paragraph, index) => (
          <p key={index} className="whitespace-pre-wrap break-words">
            {paragraph}
          </p>
        ))}
        <Heart className="reader-end-heart" size={19} aria-hidden="true" />
      </div>
      <footer className="story-reader-footer">
        {justSaved && (
          <output className="reader-saved">
            <Heart size={13} aria-hidden="true" />
            Safely saved to Neon. A little chapter, for keeps.
          </output>
        )}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="font-note text-lg text-ink-soft">
            a little piece of {story.author === 'Both' ? 'us' : story.author.toLowerCase()}
          </p>
          <div className="flex flex-wrap gap-3">
            <button type="button" data-sound="handled" className="btn-secondary" onClick={onEdit}>
              <Feather size={15} aria-hidden="true" />
              Edit this story
            </button>
            {!hideWrite && (
              <button type="button" data-sound="handled" className="btn-primary" onClick={onWrite}>
                <Plus size={16} aria-hidden="true" />
                Write another story
              </button>
            )}
          </div>
        </div>
        {!hideNavigation && (
          <nav className="reader-pagination" aria-label="Read saved stories">
            <button
              type="button"
              data-sound="handled"
              disabled={!onPrevious}
              onClick={onPrevious}
              aria-label="Read previous story"
            >
              <ArrowLeft size={16} aria-hidden="true" />
              <span>Previous page</span>
            </button>
            <span>
              Page {position} of {total}
            </span>
            <button
              type="button"
              data-sound="handled"
              disabled={!onNext}
              onClick={onNext}
              aria-label="Read next story"
            >
              <span>Next page</span>
              <ArrowRight size={16} aria-hidden="true" />
            </button>
          </nav>
        )}
      </footer>
    </article>
  )
}
