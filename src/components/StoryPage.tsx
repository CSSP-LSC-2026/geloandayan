import {
  BookHeart,
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  Feather,
  Flame,
  LoaderCircle,
  Trash2,
} from 'lucide-react'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { FormEvent } from 'react'
import { useDelight } from '../lib/delight'
import { dateOffset, formatDate, MOODS, promptForDate, todayStr } from '../lib/prompts'
import { storageError } from '../lib/storage'
import type { Author, DayStory } from '../types'

interface Props {
  stories: DayStory[]
  onSave: (story: DayStory) => Promise<void>
  onDelete: (id: string) => Promise<void>
  onDirtyChange: (dirty: boolean) => void
}

function StoryEditor({
  date,
  existing,
  onSave,
  onDelete,
  onDirtyChange,
}: Omit<Props, 'stories'> & { date: string; existing?: DayStory }) {
  const [title, setTitle] = useState(existing?.title ?? '')
  const [content, setContent] = useState(existing?.content ?? '')
  const [mood, setMood] = useState(existing?.mood ?? MOODS[0])
  const [author, setAuthor] = useState<Author>(existing?.author ?? 'Both')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [saved, setSaved] = useState(Boolean(existing && !existing.example))
  const dirty =
    title !== (existing?.title ?? '') ||
    content !== (existing?.content ?? '') ||
    mood !== (existing?.mood ?? MOODS[0]) ||
    author !== (existing?.author ?? 'Both')
  const prompt = existing?.prompt || promptForDate(date)

  useEffect(() => {
    onDirtyChange(dirty)
  }, [dirty, onDirtyChange])
  useEffect(() => () => onDirtyChange(false), [onDirtyChange])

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
      id: existing?.id ?? `story-${crypto.randomUUID()}`,
      date,
      title: title.trim() || 'A little day to remember',
      content: content.trim(),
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
      !window.confirm(`Delete the story for ${formatDate(date)}? This cannot be undone.`)
    )
      return
    setBusy(true)
    setError('')
    try {
      await onDelete(existing.id)
      setTitle('')
      setContent('')
      setMood(MOODS[0])
      setAuthor('Both')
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

export default function StoryPage({ stories, onSave, onDelete, onDirtyChange }: Props) {
  const { motionEnabled, play } = useDelight()
  const today = todayStr()
  const [selectedDate, setSelectedDate] = useState(today)
  const [dirty, setDirty] = useState(false)
  const [calMonth, setCalMonth] = useState(() => new Date(`${today.slice(0, 7)}-01T12:00:00`))
  const editorRef = useRef<HTMLDivElement>(null)
  const byDate = useMemo(() => new Map(stories.map((s) => [s.date, s])), [stories])
  const year = calMonth.getFullYear()
  const month = calMonth.getMonth()
  const cells: (string | null)[] = Array(new Date(year, month, 1).getDay()).fill(null)
  for (let day = 1; day <= new Date(year, month + 1, 0).getDate(); day++)
    cells.push(`${year}-${String(month + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`)
  const ownDates = new Set(stories.filter((s) => !s.example).map((s) => s.date))
  let streak = 0
  let streakDay = ownDates.has(today) ? today : dateOffset(today, -1)
  while (ownDates.has(streakDay)) {
    streak++
    streakDay = dateOffset(streakDay, -1)
  }
  const sorted = [...stories].sort((a, b) => b.date.localeCompare(a.date))

  const pickDate = (date: string, scroll = false) => {
    if (date === selectedDate) {
      if (scroll)
        editorRef.current?.scrollIntoView({
          behavior: motionEnabled ? 'smooth' : 'auto',
          block: 'start',
        })
      return
    }
    if (dirty && !window.confirm('Your story has unsaved changes. Turn the page without saving?'))
      return
    play('page')
    setSelectedDate(date)
    setDirty(false)
    setCalMonth(new Date(`${date.slice(0, 7)}-01T12:00:00`))
    if (scroll)
      editorRef.current?.scrollIntoView({
        behavior: motionEnabled ? 'smooth' : 'auto',
        block: 'start',
      })
  }

  const reportDirty = useCallback(
    (value: boolean) => {
      setDirty(value)
      onDirtyChange(value)
    },
    [onDirtyChange],
  )

  return (
    <div>
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="eyebrow">the small things are the big things</p>
          <h1 className="mt-1 font-hand text-5xl sm:text-6xl">A little story, every day.</h1>
          <p className="mt-2 text-sm text-ink-soft">
            Big adventures, quiet afternoons, and everything in between.
          </p>
        </div>
        <span className="flex items-center gap-2 rounded-full border border-[#ead1c7] bg-[#fff6e9] px-4 py-2 text-xs font-bold text-[#86612d]">
          <Flame size={16} aria-hidden="true" />
          {streak ? `${streak}-day writing streak` : 'Your next chapter starts here'}
        </span>
      </div>
      <div className="mt-8 grid items-start gap-6 lg:grid-cols-[1fr_310px]">
        <div ref={editorRef} className="story-editor-anchor min-w-0">
          <StoryEditor
            key={`${selectedDate}-${byDate.get(selectedDate)?.updatedAt ?? 'new'}`}
            date={selectedDate}
            existing={byDate.get(selectedDate)}
            onSave={onSave}
            onDelete={onDelete}
            onDirtyChange={reportDirty}
          />
        </div>
        <aside className="paper-card relative p-5" aria-label="Story calendar">
          <div className="tape tape-lav -top-3 left-1/2 -translate-x-1/2 rotate-[3deg]" />
          <div className="flex items-center justify-between gap-1">
            <button
              type="button"
              data-sound="page"
              aria-label="Previous month"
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
                  onClick={() => pickDate(date)}
                  disabled={date > today}
                  aria-label={`${formatDate(date)}${byDate.has(date) ? ', story written' : ''}`}
                  aria-pressed={date === selectedDate}
                  aria-current={date === today ? 'date' : undefined}
                  className={`relative flex aspect-square items-center justify-center rounded-full text-xs font-semibold transition ${date === selectedDate ? 'bg-[#c74464] text-white' : date === today ? 'bg-[#fce8ed] text-rose ring-1 ring-[#d596a5]' : 'hover:bg-[#fce8ed]'} disabled:cursor-default disabled:opacity-35`}
                >
                  {Number(date.slice(8))}
                  {byDate.has(date) && (
                    <span
                      className={`absolute bottom-0.5 h-1 w-1 rounded-full ${date === selectedDate ? 'bg-white' : 'bg-[#bd4c69]'}`}
                    />
                  )}
                </button>
              ),
            )}
          </div>
          <p className="mt-4 text-center text-[11px] text-ink-soft">
            <span className="mr-1 inline-block h-1.5 w-1.5 rounded-full bg-[#bd4c69]" />a story kept
            · tap a day to turn the page
          </p>
          {selectedDate !== today && (
            <button
              type="button"
              data-sound="handled"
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
        <div className="flex items-center justify-between">
          <h2 id="past-stories-title" className="font-hand text-3xl">
            Pages we’ve kept
          </h2>
          <span className="text-xs text-ink-soft">
            {stories.length} {stories.length === 1 ? 'story' : 'stories'}
          </span>
        </div>
        {!sorted.length ? (
          <div className="empty-state mt-4">
            <BookHeart
              size={30}
              className="mx-auto text-rose"
              strokeWidth={1.5}
              aria-hidden="true"
            />
            <h3 className="mt-3 font-hand text-3xl">A fresh page is waiting.</h3>
            <p className="mt-1 text-sm text-ink-soft">
              Write your first little story above. One sentence is a lovely start.
            </p>
          </div>
        ) : (
          <div className="mt-5 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {sorted.map((s, i) => (
              <button
                type="button"
                key={s.id}
                data-sound="handled"
                onClick={() => pickDate(s.date, true)}
                className={`story-card scrapbook-enter relative text-left ${selectedDate === s.date ? 'ring-2 ring-[#c74464]' : ''}`}
                style={{
                  rotate: `${i % 2 ? 0.8 : -0.8}deg`,
                  animationDelay: `${Math.min(i, 6) * 55}ms`,
                }}
              >
                <span
                  className={`tape ${i % 2 ? 'tape-mint' : 'tape-pink'} -top-2 left-8 rotate-[-4deg]`}
                />
                <span className="text-[11px] font-bold text-rose">
                  {formatDate(s.date)}
                  {s.example && <span className="example-label ml-2">Example</span>}
                </span>
                <h3 className="mt-2 font-hand text-3xl leading-tight break-words">{s.title}</h3>
                <p className="mt-2 line-clamp-3 font-note text-lg leading-6 text-ink-soft break-words">
                  {s.content}
                </p>
                <span className="mt-4 flex items-center justify-between text-[11px] font-semibold text-ink-soft">
                  <span>{s.mood}</span>
                  <span>{s.author === 'Both' ? 'Gelo & Ayan' : s.author}</span>
                </span>
              </button>
            ))}
          </div>
        )}
      </section>
    </div>
  )
}
