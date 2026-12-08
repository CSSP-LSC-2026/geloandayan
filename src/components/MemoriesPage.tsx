import {
  ArrowDownWideNarrow,
  Film,
  Heart,
  Images,
  LayoutGrid,
  Plus,
  Search,
  Sparkles,
  X,
} from 'lucide-react'
import { useMemo, useState } from 'react'
import type { FeedbackPoint } from '../lib/delight'
import type { Memory } from '../types'
import PolaroidCard from './PolaroidCard'

interface Props {
  memories: Memory[]
  onOpen: (memory: Memory) => void
  onToggleFav: (id: string, origin: FeedbackPoint) => void
  onAdd: () => void
  onManageExamples: () => void
}

type Filter = 'all' | 'photo' | 'video' | 'favorites'

export default function MemoriesPage({
  memories,
  onOpen,
  onToggleFav,
  onAdd,
  onManageExamples,
}: Props) {
  const [filter, setFilter] = useState<Filter>('all')
  const [query, setQuery] = useState('')
  const [sort, setSort] = useState('new')
  const filtered = useMemo(() => {
    const search = query.trim().toLowerCase()
    return memories
      .filter((m) => {
        const matchesType =
          filter === 'all' || (filter === 'favorites' ? m.favorite : m.type === filter)
        return (
          matchesType &&
          (!search ||
            [m.title, m.caption, m.story, m.location, m.author, ...m.tags].some((text) =>
              text.toLowerCase().includes(search),
            ))
        )
      })
      .sort((a, b) =>
        sort === 'new'
          ? b.date.localeCompare(a.date) || b.createdAt.localeCompare(a.createdAt)
          : a.date.localeCompare(b.date) || a.createdAt.localeCompare(b.createdAt),
      )
  }, [memories, filter, query, sort])
  const tabs = [
    { id: 'all', label: 'All memories', icon: LayoutGrid, count: memories.length },
    {
      id: 'photo',
      label: 'Photos',
      icon: Images,
      count: memories.filter((m) => m.type === 'photo').length,
    },
    {
      id: 'video',
      label: 'Videos',
      icon: Film,
      count: memories.filter((m) => m.type === 'video').length,
    },
    {
      id: 'favorites',
      label: 'Favorites',
      icon: Heart,
      count: memories.filter((m) => m.favorite).length,
    },
  ] as const
  const isFiltering = Boolean(query || filter !== 'all')
  const hasExamples = memories.some((m) => m.example)

  return (
    <div>
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="eyebrow">a collection of our kind of happy</p>
          <h1 className="mt-1 font-hand text-5xl sm:text-6xl">Our memories, all here.</h1>
          <p className="mt-2 text-sm text-ink-soft">
            The places, the laughter, the little things we love.
          </p>
        </div>
        <button type="button" onClick={onAdd} className="btn-primary">
          <Plus size={17} aria-hidden="true" />
          Add a memory
        </button>
      </div>
      {hasExamples && (
        <div className="mt-6 flex items-start gap-2 rounded-xl border border-[#e8dfc9] bg-[#fff8e9] px-4 py-3 text-xs leading-relaxed text-[#786342]">
          <Sparkles size={16} className="mt-0.5 shrink-0" aria-hidden="true" />
          <p>
            These are example pages to get you inspired. Add your own memories, then{' '}
            <button
              type="button"
              onClick={onManageExamples}
              className="font-bold underline underline-offset-2"
            >
              remove the examples
            </button>{' '}
            whenever you’re ready.
          </p>
        </div>
      )}
      <div className="mt-6 flex flex-col gap-3 sm:flex-row">
        <div className="relative flex-1">
          <Search
            size={17}
            className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-ink-soft"
            aria-hidden="true"
          />
          <label htmlFor="memory-search" className="sr-only">
            Search memories
          </label>
          <input
            id="memory-search"
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Find a moment, a place, a little feeling…"
            className="field rounded-full pl-11 pr-11"
          />
          {query && (
            <button
              type="button"
              aria-label="Clear search"
              onClick={() => setQuery('')}
              className="absolute right-1 top-1 flex h-9 w-9 items-center justify-center rounded-full text-ink-soft"
            >
              <X size={16} aria-hidden="true" />
            </button>
          )}
        </div>
        <div className="relative">
          <ArrowDownWideNarrow
            size={16}
            className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-ink-soft"
            aria-hidden="true"
          />
          <label htmlFor="memory-sort" className="sr-only">
            Sort memories
          </label>
          <select
            id="memory-sort"
            value={sort}
            onChange={(e) => setSort(e.target.value)}
            className="field rounded-full pl-11 pr-8 text-xs font-semibold"
          >
            <option value="new">Newest first</option>
            <option value="old">Oldest first</option>
          </select>
        </div>
      </div>
      <div
        className="no-scrollbar mt-4 flex gap-2 overflow-x-auto pb-2"
        aria-label="Filter memories"
      >
        {tabs.map((t) => (
          <button
            type="button"
            key={t.id}
            onClick={() => setFilter(t.id)}
            aria-pressed={filter === t.id}
            aria-label={`${t.label}, ${t.count} ${t.count === 1 ? 'memory' : 'memories'}`}
            className={`filter-button ${filter === t.id ? 'is-active' : ''}`}
          >
            <t.icon size={14} aria-hidden="true" />
            {t.label}
            <span className="ml-0.5 text-[10px]">{t.count}</span>
          </button>
        ))}
      </div>
      <output className="block mt-2 text-[11px] font-semibold text-ink-soft">
        {filtered.length} {filtered.length === 1 ? 'moment' : 'moments'}{' '}
        {isFiltering ? 'found' : 'tucked away with love'}
      </output>
      {filtered.length ? (
        <div className="mt-6 grid gap-7 sm:grid-cols-2 lg:grid-cols-3">
          {filtered.map((m, i) => (
            <PolaroidCard
              key={m.id}
              memory={m}
              index={i}
              onClick={() => onOpen(m)}
              onToggleFav={(origin) => onToggleFav(m.id, origin)}
            />
          ))}
        </div>
      ) : (
        <div className="empty-state mt-6">
          <Search className="mx-auto text-rose" size={34} strokeWidth={1.5} aria-hidden="true" />
          <h2 className="mt-3 font-hand text-4xl">
            {isFiltering ? 'That little moment is hiding.' : 'Room for our first memory.'}
          </h2>
          <p className="mt-2 text-sm text-ink-soft">
            {isFiltering
              ? 'Try another word, or turn back to all the pages.'
              : 'A photo, a video, a story. Let’s start collecting the good stuff.'}
          </p>
          <button
            type="button"
            onClick={
              isFiltering
                ? () => {
                    setQuery('')
                    setFilter('all')
                  }
                : onAdd
            }
            className="btn-primary mt-5"
          >
            {isFiltering ? 'Show all memories' : 'Add our first memory'}
          </button>
        </div>
      )}
    </div>
  )
}
