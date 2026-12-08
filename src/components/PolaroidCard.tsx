import { Heart, MapPin, Video } from 'lucide-react'
import { feedbackPoint } from '../lib/delight'
import type { FeedbackPoint } from '../lib/delight'
import { formatDate, TAPE_COLORS } from '../lib/prompts'
import type { Memory } from '../types'
import MemoryMedia from './MemoryMedia'

interface Props {
  memory: Memory
  index: number
  onClick: () => void
  onToggleFav?: (origin: FeedbackPoint) => void
}

export default function PolaroidCard({ memory, index, onClick, onToggleFav }: Props) {
  return (
    <article
      className="polaroid scrapbook-enter relative min-w-0"
      style={{
        rotate: `${[-1.4, 1.1, -0.7, 0.9][index % 4]}deg`,
        animationDelay: `${Math.min(index, 6) * 55}ms`,
      }}
    >
      <span
        className={`tape ${TAPE_COLORS[index % TAPE_COLORS.length]} -top-3 left-1/2 z-10 -translate-x-1/2 rotate-[-4deg]`}
      />
      <button
        type="button"
        data-sound="handled"
        onClick={onClick}
        className="block w-full text-left"
        aria-label={`Open memory: ${memory.title}`}
      >
        <div className="polaroid-photo relative aspect-[4/3] overflow-hidden rounded-sm bg-[#f3eee7]">
          <MemoryMedia memory={memory} />
          <span className="absolute bottom-2 left-2 flex items-center gap-1.5">
            {memory.example && <span className="example-label bg-paper/95">Example</span>}
            {memory.type === 'video' && (
              <span className="flex items-center gap-1 rounded-full bg-paper/95 px-2 py-1 text-[9px] font-bold uppercase tracking-wider text-ink">
                <Video size={11} aria-hidden="true" />
                Little film
              </span>
            )}
          </span>
        </div>
        <div className="px-1 pb-1 pt-3">
          <h3 className="line-clamp-1 break-words font-hand text-[28px] leading-tight">
            {memory.title}
          </h3>
          {memory.caption && (
            <p className="mt-0.5 line-clamp-1 font-note text-base text-ink-soft">
              {memory.caption}
            </p>
          )}
          <div className="mt-3 flex flex-wrap items-center justify-between gap-1 text-[10px] font-semibold text-ink-soft">
            <span>{formatDate(memory.date)}</span>
            {memory.location && (
              <span className="flex max-w-[55%] items-center gap-1">
                <MapPin size={11} className="shrink-0" aria-hidden="true" />
                <span className="truncate">{memory.location}</span>
              </span>
            )}
          </div>
          <div className="mt-3 flex items-center justify-between border-t border-[#f0e9e2] pt-2.5">
            <span className="text-[11px] font-semibold text-ink-soft">{memory.mood}</span>
            <span className="font-note text-sm text-[#856a79]">
              {memory.author === 'Both' ? 'gelo & ayan' : memory.author.toLowerCase()}
            </span>
          </div>
        </div>
      </button>
      {onToggleFav ? (
        <button
          type="button"
          data-sound="handled"
          onClick={(event) => onToggleFav(feedbackPoint(event.currentTarget))}
          aria-label={`${memory.favorite ? 'Unfavorite' : 'Favorite'} ${memory.title}`}
          aria-pressed={memory.favorite}
          className="favorite-button absolute right-4 top-4 flex h-9 w-9 items-center justify-center rounded-full bg-paper/95 text-rose shadow-sm"
        >
          <Heart size={17} fill={memory.favorite ? 'currentColor' : 'none'} aria-hidden="true" />
        </button>
      ) : memory.favorite ? (
        <span className="pointer-events-none absolute right-4 top-4 flex h-8 w-8 items-center justify-center rounded-full bg-paper/95 text-rose">
          <Heart size={16} fill="currentColor" aria-hidden="true" />
          <span className="sr-only">Favorite</span>
        </span>
      ) : null}
    </article>
  )
}
