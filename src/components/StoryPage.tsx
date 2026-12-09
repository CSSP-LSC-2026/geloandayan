import {
  BookHeart,
  BookOpen,
  ArrowLeft,
  ArrowRight,
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  Feather,
  Flame,
  LoaderCircle,
  Plus,
  Trash2,
} from 'lucide-react'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { FormEvent } from 'react'
import { useDelight } from '../lib/delight'
import {
  dateOffset,
  formatDate,
  isDateString,
  MOODS,
  promptForDate,
  todayStr,
} from '../lib/prompts'
import { storageError } from '../lib/storage'
import { STORY_KINDS, storyKind } from '../lib/story-kinds'
import { useToday } from '../lib/useToday'
import type { Author, DayStory, StoryCategory } from '../types'
import StoryKindBadge from './StoryKindBadge'
import StoryReader from './StoryReader'
import { compareStories, storyThreads } from '../lib/story-threads'

interface Props {
  stories: DayStory[]
  defaultAuthor?: Author
  startWriting?: boolean
  onSave: (story: DayStory) => Promise<void>
  onDelete: (id: string) => Promise<void>
  onDirtyChange: (dirty: boolean) => void
}

function StoryEditor({
  date,
  existing,
  defaultAuthor = 'Both',
  onSave,
  onDelete,
  onDirtyChange,
  onBusyChange,
  onCancel,
}: Omit<Props, 'stories'> & {
  date: string
  existing?: DayStory
  onBusyChange: (busy: boolean) => void
  onCancel?: () => void
}) {
  const [title, setTitle] = useState(existing?.title ?? '')
  const [content, setContent] = useState(existing?.content ?? '')
  const [mood, setMood] = useState(existing?.mood ?? MOODS[0])
  const [author, setAuthor] = useState<Author>(existing?.author ?? defaultAuthor)
  const [category, setCategory] = useState<StoryCategory>(existing?.category ?? 'everyday')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [saved, setSaved] = useState(Boolean(existing && !existing.example))
  const dirty =
    title !== (existing?.title ?? '') ||
    content !== (existing?.content ?? '') ||
    mood !== (existing?.mood ?? MOODS[0]) ||
    author !== (existing?.author ?? defaultAuthor) ||
    category !== (existing?.category ?? 'everyday')
  const entryId = useRef(existing?.id ?? `story-${crypto.randomUUID()}`)
  const prompt = existing?.prompt || promptForDate(date)

  useEffect(() => {
    onDirtyChange(dirty)
  }, [dirty, onDirtyChange])
  useEffect(() => () => onDirtyChange(false), [onDirtyChange])
  useEffect(() => {
    onBusyChange(busy)
    return () => onBusyChange(false)
  }, [busy, onBusyChange])

  const submit = async (event: FormEvent) => {
    event.preventDefault()
    if (busy) return
    if (!content.trim()) {
      setError('Even a single sentence is worth keeping. Write a little something first.')
      return
    }
    setBusy(true)
    setError('')
    const now = new Date().toISOString()
    const next: DayStory = {
      id: entryId.current,
      date,
      title: title.trim() || 'A little day to remember',
      content: content.trim(),
      category,
      mood,
      author,
      prompt,
      createdAt: existing?.createdAt ?? now,
      updatedAt: now,
    }
    try {
      await onSave(next)
      setTitle(next.title)
      setContent(next.content)
      setSaved(true)
    } catch (e) {
      setError(storageError(e))
    } finally {
      setBusy(false)
    }
  }

  const remove = async () => {
    if (
      !existing ||
      busy ||
      !window.confirm(
        `Delete this entry for ${formatDate(date)}? Other entries will stay. This cannot be undone.`,
      )
    )
      return
    setBusy(true)
    setError('')
    try {
      await onDelete(existing.id)
      setTitle('')
      setContent('')
      setMood(MOODS[0])
      setAuthor(defaultAuthor)
      setCategory('everyday')
      setSaved(false)
    } catch (e) {
      setError(storageError(e))
    } finally {
      setBusy(false)
    }
  }

  return (
    <form onSubmit={(event) => void submit(event)} className="paper-card relative p-5 sm:p-7">
      <div className="tape tape-butter -top-3 left-10 rotate-[-5deg]" />
      <p className="flex items-center gap-2 text-xs font-bold text-ink-soft">
        <CalendarDays size={15} aria-hidden="true" />
        {formatDate(date)}
        {date === todayStr() && (
          <span className="rounded-full bg-[#fce8ed] px-2 py-1 text-[10px] text-rose">TODAY</span>
        )}
        {existing?.example && <span className="example-label">Example</span>}
      </p>
      <div className="mt-5 rounded-2xl border border-dashed border-[#e8c6bf] bg-[#fff7ed] p-4">
        <p className="eyebrow">a little nudge, if you need one</p>
        <p className="mt-1 font-hand text-[28px] leading-tight">“{prompt}”</p>
      </div>
      <fieldset disabled={busy} className="mt-5 min-w-0 space-y-4 border-0 p-0">
        <legend className="sr-only">Story for {formatDate(date)}</legend>
        <div>
          <label htmlFor="story-category" className="field-label">
            Kind of day
          </label>
          <select
            id="story-category"
            className="field"
            value={category}
            onChange={(event) => setCategory(event.target.value as StoryCategory)}
            aria-describedby="story-category-hint"
          >
            {STORY_KINDS.map((kind) => (
              <option key={kind.id} value={kind.id}>
                {kind.icon} {kind.label}
              </option>
            ))}
          </select>
          <p id="story-category-hint" className="mt-2 text-xs leading-5 text-ink-soft">
            {storyKind(category).hint}
          </p>
        </div>
        <div>
          <label htmlFor="story-title" className="field-label">
            Name this day <span className="optional">optional</span>
          </label>
          <input
            id="story-title"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            maxLength={160}
            placeholder="e.g. The ordinary kind of wonderful"
            className="field font-hand text-2xl"
          />
        </div>
        <div>
          <label htmlFor="story-content" className="field-label">
            Dear little diary…
          </label>
          <textarea
            id="story-content"
            value={content}
            onChange={(e) => setContent(e.target.value)}
            required
            maxLength={20000}
            rows={8}
            placeholder="Today was…"
            className="field lined-paper min-h-56 font-note text-lg leading-7"
          />
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label htmlFor="story-mood" className="field-label">
              The feeling
            </label>
            <select
              id="story-mood"
              value={mood}
              onChange={(e) => setMood(e.target.value)}
              className="field"
            >
              {MOODS.map((m) => (
                <option key={m}>{m}</option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor="story-author" className="field-label">
              Written by
            </label>
            <select
              id="story-author"
              value={author}
              onChange={(e) => setAuthor(e.target.value as Author)}
              className="field"
            >
              <option value="Both">Both of us</option>
              <option>Gelo</option>
              <option>Ayan</option>
            </select>
          </div>
        </div>
        {error && (
          <p role="alert" className="form-error">
            {error}
          </p>
        )}
        <div className="flex flex-wrap items-center gap-3 border-t border-[#f0e2d7] pt-5">
          <button type="submit" className="btn-primary">
            {busy ? (
              <LoaderCircle size={16} className="animate-spin" aria-hidden="true" />
            ) : (
              <Feather size={16} aria-hidden="true" />
            )}
            {busy
              ? 'Keeping it safe…'
              : existing
                ? 'Update this story'
                : date === todayStr()
                  ? 'Save today’s story'
                  : 'Save this day’s story'}
          </button>
          {onCancel && (
            <button type="button" data-sound="page" onClick={onCancel} className="btn-secondary">
              <ArrowLeft size={15} aria-hidden="true" />
              Back to reading
            </button>
          )}
          {existing && (
            <button
              type="button"
              onClick={() => void remove()}
              className="flex min-h-11 items-center gap-1.5 px-2 text-xs font-semibold text-ink-soft hover:text-rose"
            >
              <Trash2 size={15} aria-hidden="true" />
              Delete story
            </button>
          )}
        </div>
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-ink-soft">
          <p>{content.trim() ? content.trim().split(/\s+/).length : 0} words of us</p>
          <output className="save-confirmation" data-saved={saved && !dirty && !busy}>
            {busy
              ? 'Saving…'
              : dirty
                ? 'A few thoughts still to save'
                : saved
                  ? 'Safely saved to Neon'
                  : 'Every little detail belongs here'}
          </output>
        </div>
      </fieldset>
    </form>
  )
}

export default function StoryPage({
  stories,
  defaultAuthor = 'Both',
  startWriting = false,
  onSave,
  onDelete,
  onDirtyChange,
}: Props) {
  const { motionEnabled, play } = useDelight()
  const today = useToday()
  const [selectedDate, setSelectedDate] = useState(today)
  const [dirty, setDirty] = useState(false)
  const [editingId, setEditingId] = useState<string | null>(startWriting ? 'new' : null)
  const [draftKey, setDraftKey] = useState(0)
  const [busy, setBusy] = useState(false)
  const [savedId, setSavedId] = useState<string | null>(null)
  const [categoryFilter, setCategoryFilter] = useState<StoryCategory | 'all'>('all')
  const [calMonth, setCalMonth] = useState(() => new Date(`${today.slice(0, 7)}-01T12:00:00`))
  const pageRef = useRef<HTMLDivElement>(null)
  const byDate = useMemo(() => storyThreads(stories), [stories])
  const dayStories = byDate.get(selectedDate) ?? []
  const existing =
    editingId && editingId !== 'new'
      ? dayStories.find((entry) => entry.id === editingId)
      : undefined
  const reading = dayStories.length > 0 && editingId === null
  const year = calMonth.getFullYear()
  const month = calMonth.getMonth()
  const cells: (string | null)[] = Array(new Date(year, month, 1).getDay()).fill(null)
  for (let day = 1; day <= new Date(year, month + 1, 0).getDate(); day++)
    cells.push(`${year}-${String(month + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`)
  const ownDates = new Set(stories.filter((story) => !story.example).map((story) => story.date))
  let streak = 0
  let streakDay = ownDates.has(today) ? today : dateOffset(today, -1)
  while (ownDates.has(streakDay)) {
    streak++
    streakDay = dateOffset(streakDay, -1)
  }
  const sorted = [...stories].sort(compareStories).reverse()
  const chronological = [...byDate.keys()]
  const position = chronological.indexOf(selectedDate)
  // One shelf card per day, while category filtering still finds every entry.
  const filtered = [...byDate.values()].reverse().flatMap((entries) => {
    const matches = entries.filter(
      (entry) => categoryFilter === 'all' || (entry.category ?? 'everyday') === categoryFilter,
    )
    return matches.length ? [matches[matches.length - 1]] : []
  })
  const turnPage = (focus = false) => {
    pageRef.current?.scrollIntoView({ behavior: motionEnabled ? 'smooth' : 'auto', block: 'start' })
    if (focus)
      requestAnimationFrame(() =>
        pageRef.current
          ?.querySelector<HTMLElement>('#reader-title, #story-title')
          ?.focus({ preventScroll: true }),
      )
  }
  const reportDirty = useCallback(
    (value: boolean) => {
      setDirty(value)
      onDirtyChange(value)
    },
    [onDirtyChange],
  )
  const canLeave = () =>
    !busy &&
    (!dirty || window.confirm('Your story has unsaved changes. Turn the page without saving?'))
  const pickDate = (date: string, scroll = false) => {
    if (busy || !isDateString(date) || date > today) return false
    if (date === selectedDate && (reading || !dayStories.length)) {
      if (scroll) turnPage(true)
      return true
    }
    if (!canLeave()) return false
    play(byDate.has(date) ? 'read' : 'page')
    setSelectedDate(date)
    setEditingId(null)
    setSavedId(null)
    setDraftKey((key) => key + 1)
    reportDirty(false)
    setCalMonth(new Date(`${date.slice(0, 7)}-01T12:00:00`))
    if (scroll) turnPage(true)
    return true
  }
  const startStory = () => {
    if (busy) return
    if (!reading && !existing) {
      turnPage(true)
      return
    }
    if (!canLeave()) return
    play('page')
    setEditingId('new')
    setDraftKey((key) => key + 1)
    setSavedId(null)
    reportDirty(false)
    turnPage(true)
  }
  const save = async (story: DayStory) => {
    await onSave(story)
    reportDirty(false)
    setEditingId(null)
    setSavedId(story.id)
    requestAnimationFrame(() =>
      pageRef.current?.querySelector<HTMLElement>('#reader-title')?.focus({ preventScroll: true }),
    )
  }
  const edit = (id: string) => {
    if (!canLeave()) return
    play('page')
    setEditingId(id)
    setSavedId(null)
    turnPage(true)
  }
  const cancel = () => {
    if (!canLeave()) return
    setEditingId(null)
    reportDirty(false)
    turnPage(true)
  }
  return (
    <div>
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="eyebrow">the small things are the big things</p>
          <h1 className="mt-1 font-hand text-5xl sm:text-6xl">A little story, every day.</h1>
          <p className="mt-2 max-w-xl text-sm leading-6 text-ink-soft">
            Everyday pages and once-in-a-lifetime days. Read a little, remember a lot.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <button
            type="button"
            data-sound="handled"
            className="btn-primary"
            disabled={busy}
            onClick={startStory}
          >
            <Plus size={17} aria-hidden="true" />
            Write a story
          </button>
          <span className="story-streak flex items-center gap-2 rounded-full border border-[#ead1c7] bg-[#fff6e9] px-4 py-2 text-xs font-bold text-[#86612d]">
            <Flame size={16} aria-hidden="true" />
            {streak ? `${streak}-day writing streak` : 'Your next chapter starts here'}
          </span>
        </div>
      </div>
      <div className="story-date-bar">
        <label
          htmlFor="story-date"
          className="flex items-center gap-2 text-xs font-bold text-ink-soft"
        >
          <CalendarDays size={16} aria-hidden="true" />
          Story date
        </label>
        <input
          id="story-date"
          type="date"
          max={today}
          value={selectedDate}
          disabled={busy}
          className="field"
          onChange={(event) => pickDate(event.target.value)}
        />
        <span className="font-note text-lg text-ink-soft">
          {reading
            ? 'a page worth reading again'
            : existing
              ? 'a few new words for this day'
              : 'a fresh page, just for you'}
        </span>
      </div>
      <div className="mt-6 grid items-start gap-6 lg:grid-cols-[1fr_310px]">
        <div ref={pageRef} className="story-editor-anchor min-w-0">
          {reading ? (
            <section aria-label={`Stories for ${formatDate(selectedDate)}`}>
              {dayStories.length > 1 && (
                <div className="story-thread-heading mb-6 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#e5d6c8] bg-[#fff5e6] p-4">
                  <div>
                    <p className="eyebrow">a day with more to say</p>
                    <h2 className="font-hand text-3xl">
                      {dayStories.length} entries · one little thread
                    </h2>
                    <p className="mt-1 text-xs leading-5 text-ink-soft">
                      Read from the first little moment to the latest. Every entry stays its own
                      page.
                    </p>
                  </div>
                  <button type="button" className="btn-secondary" onClick={startStory}>
                    <Plus size={15} aria-hidden="true" />
                    Add to this day
                  </button>
                </div>
              )}
              <ol className={dayStories.length > 1 ? 'story-thread' : 'list-none'}>
                {dayStories.map((entry, index) => (
                  <li key={entry.id} className="min-w-0" data-story-id={entry.id}>
                    {dayStories.length > 1 && (
                      <p className="story-thread-marker">
                        <span aria-hidden="true">
                          {entry.author === 'Both' ? '♡' : entry.author.slice(0, 1)}
                        </span>
                        Entry {index + 1} of {dayStories.length}
                      </p>
                    )}
                    <StoryReader
                      story={entry}
                      titleId={index === 0 ? 'reader-title' : `reader-title-${index}`}
                      position={position + 1}
                      total={chronological.length}
                      justSaved={savedId === entry.id}
                      onEdit={() => edit(entry.id)}
                      onWrite={startStory}
                      hideNavigation={index !== dayStories.length - 1}
                      hideWrite={index !== dayStories.length - 1}
                      onPrevious={
                        position > 0 ? () => pickDate(chronological[position - 1], true) : undefined
                      }
                      onNext={
                        position < chronological.length - 1
                          ? () => pickDate(chronological[position + 1], true)
                          : undefined
                      }
                    />
                  </li>
                ))}
              </ol>
            </section>
          ) : (
            <StoryEditor
              key={
                existing
                  ? `${existing.id}-${existing.updatedAt}`
                  : `${selectedDate}-new-${draftKey}`
              }
              date={selectedDate}
              existing={existing}
              defaultAuthor={defaultAuthor}
              onSave={save}
              onDelete={async (id) => {
                await onDelete(id)
                setEditingId(null)
                setSavedId(null)
                setDraftKey((key) => key + 1)
                reportDirty(false)
              }}
              onDirtyChange={reportDirty}
              onBusyChange={setBusy}
              onCancel={dayStories.length ? cancel : undefined}
            />
          )}
        </div>
        <aside className="paper-card story-calendar relative p-5" aria-label="Story calendar">
          <div
            className="tape tape-lav -top-3 left-1/2 -translate-x-1/2 rotate-[3deg]"
            aria-hidden="true"
          />
          <div className="flex items-center justify-between gap-1">
            <button
              type="button"
              data-sound="page"
              aria-label="Previous month"
              disabled={busy}
              onClick={() => setCalMonth(new Date(year, month - 1, 1))}
              className="flex h-10 w-10 items-center justify-center rounded-full hover:bg-[#fce8ed]"
            >
              <ChevronLeft size={19} aria-hidden="true" />
            </button>
            <h2 className="font-hand text-2xl">
              {calMonth.toLocaleDateString('en-PH', { month: 'long', year: 'numeric' })}
            </h2>
            <button
              type="button"
              data-sound="page"
              aria-label="Next month"
              disabled={busy}
              onClick={() => setCalMonth(new Date(year, month + 1, 1))}
              className="flex h-10 w-10 items-center justify-center rounded-full hover:bg-[#fce8ed]"
            >
              <ChevronRight size={19} aria-hidden="true" />
            </button>
          </div>
          <div
            className="mt-3 grid grid-cols-7 text-center text-[10px] font-bold text-ink-soft"
            aria-hidden="true"
          >
            {['S', 'M', 'T', 'W', 'T', 'F', 'S'].map((day, i) => (
              <span key={i}>{day}</span>
            ))}
          </div>
          <div className="mt-2 grid grid-cols-7 gap-1">
            {cells.map((date, i) =>
              !date ? (
                <span key={`blank-${i}`} />
              ) : (
                <button
                  type="button"
                  key={date}
                  data-sound="handled"
                  onClick={() => pickDate(date, true)}
                  disabled={busy || date > today}
                  aria-label={`${formatDate(date)}${byDate.has(date) ? `, ${byDate.get(date)!.length} ${byDate.get(date)!.length === 1 ? 'story' : 'stories'} written` : ''}`}
                  aria-pressed={date === selectedDate}
                  aria-current={date === today ? 'date' : undefined}
                  className={`story-calendar-day relative flex aspect-square items-center justify-center rounded-full text-xs font-semibold transition ${date === selectedDate ? 'bg-[#c74464] text-white' : date === today ? 'bg-[#fce8ed] text-rose ring-1 ring-[#d596a5]' : 'hover:bg-[#fce8ed]'} disabled:cursor-default disabled:opacity-35`}
                >
                  {Number(date.slice(8))}
                  {(byDate.get(date)?.length ?? 0) > 1 ? (
                    <span
                      aria-hidden="true"
                      className="absolute -right-0.5 -top-0.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-paper px-0.5 text-[8px] font-bold text-rose ring-1 ring-[#e0c8bb]"
                    >
                      {byDate.get(date)!.length}
                    </span>
                  ) : (
                    byDate.has(date) && (
                      <span
                        className={`absolute bottom-0.5 h-1 w-1 rounded-full ${date === selectedDate ? 'bg-white' : 'bg-[#bd4c69]'}`}
                      />
                    )
                  )}
                </button>
              ),
            )}
          </div>
          <p className="mt-4 text-center text-[11px] leading-5 text-ink-soft">
            <span className="mr-1 inline-block h-1.5 w-1.5 rounded-full bg-[#bd4c69]" />a story kept
            · tap a day to read or write
          </p>
          {selectedDate !== today && (
            <button
              type="button"
              data-sound="handled"
              disabled={busy}
              onClick={() => pickDate(today, true)}
              className="btn-secondary mt-4 w-full text-xs"
            >
              Back to today’s page
            </button>
          )}
          <div className="mt-5 border-t border-[#f0e2d7] pt-4 text-center">
            <BookHeart
              size={22}
              className="mx-auto text-[#bd4c69]"
              strokeWidth={1.5}
              aria-hidden="true"
            />
            <p className="mt-2 font-note text-lg leading-snug text-ink-soft">
              You don’t have to write something extraordinary.
              <br />
              Just something that’s yours.
            </p>
          </div>
        </aside>
      </div>
      <section className="mt-10" aria-labelledby="past-stories-title">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <p className="eyebrow">a shelf full of us</p>
            <h2 id="past-stories-title" className="font-hand text-3xl">
              Pages we’ve kept
            </h2>
          </div>
          <div className="flex items-center gap-3 text-xs text-ink-soft">
            <label htmlFor="story-kind-filter" className="sr-only">
              Filter stories by kind of day
            </label>
            <select
              id="story-kind-filter"
              value={categoryFilter}
              className="field"
              onChange={(event) => setCategoryFilter(event.target.value as StoryCategory | 'all')}
            >
              <option value="all">All our days ({byDate.size})</option>
              {STORY_KINDS.map((kind) => (
                <option key={kind.id} value={kind.id}>
                  {kind.icon} {kind.label} (
                  {stories.filter((story) => (story.category ?? 'everyday') === kind.id).length})
                </option>
              ))}
            </select>
          </div>
        </div>
        {!filtered.length ? (
          <div className="empty-state mt-4">
            <BookHeart
              size={30}
              className="mx-auto text-rose"
              strokeWidth={1.5}
              aria-hidden="true"
            />
            <h3 className="mt-3 font-hand text-3xl">
              {sorted.length ? 'A little chapter still to come.' : 'A fresh page is waiting.'}
            </h3>
            <p className="mt-1 text-sm leading-6 text-ink-soft">
              {sorted.length
                ? 'No stories in this category yet. Keep a special day using “Kind of day” in the story form.'
                : 'Write your first little story above. One sentence is a lovely start.'}
            </p>
          </div>
        ) : (
          <div className="mt-5 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {filtered.map((story, i) => (
              <button
                type="button"
                key={story.id}
                data-sound="handled"
                disabled={busy}
                aria-label={
                  (byDate.get(story.date)?.length ?? 0) > 1
                    ? `Read thread: ${formatDate(story.date)}, ${byDate.get(story.date)!.length} entries`
                    : `Read story: ${story.title}`
                }
                onClick={() => pickDate(story.date, true)}
                className={`story-card scrapbook-enter relative text-left ${selectedDate === story.date ? 'ring-2 ring-[#c74464]' : ''}`}
                style={{
                  rotate: `${i % 2 ? 0.8 : -0.8}deg`,
                  animationDelay: `${Math.min(i, 6) * 55}ms`,
                }}
              >
                <span
                  className={`tape ${i % 2 ? 'tape-mint' : 'tape-pink'} -top-2 left-8 rotate-[-4deg]`}
                  aria-hidden="true"
                />
                <span className="flex flex-wrap items-center gap-2 text-[11px] font-bold text-rose">
                  {formatDate(story.date)}
                  {story.example && <span className="example-label">Example</span>}
                </span>
                <span className="mt-3 block">
                  <StoryKindBadge category={story.category} />
                </span>
                <h3 className="mt-2 break-words font-hand text-3xl leading-tight">{story.title}</h3>
                <p className="mt-2 line-clamp-3 break-words font-note text-lg leading-6 text-ink-soft">
                  {story.content}
                </p>
                <span className="mt-4 flex items-center justify-between gap-2 text-[11px] font-semibold text-ink-soft">
                  <span>{story.mood}</span>
                  <span>{story.author === 'Both' ? 'Gelo & Ayan' : story.author}</span>
                </span>
                <span className="story-card-read">
                  <BookOpen size={13} aria-hidden="true" />
                  {(byDate.get(story.date)?.length ?? 0) > 1
                    ? `Read this day’s thread · ${byDate.get(story.date)!.length} entries`
                    : 'Read this little chapter'}
                  <ArrowRight size={14} aria-hidden="true" />
                </span>
              </button>
            ))}
          </div>
        )}
      </section>
    </div>
  )
}
