import { CalendarDays, Heart, MapPin, Trash2 } from 'lucide-react'
import { useState } from 'react'
import { feedbackPoint } from '../lib/delight'
import type { FeedbackPoint } from '../lib/delight'
import { formatDate } from '../lib/prompts'
import { storageError } from '../lib/storage'
import type { Memory } from '../types'
import MemoryMedia from './MemoryMedia'
import Modal from './Modal'

interface Props {
  memory: Memory | null
  onClose: () => void
  onDelete: (id: string) => Promise<void>
  onToggleFav: (id: string, origin: FeedbackPoint) => Promise<void>
}

export default function MemoryModal({ memory, onClose, onDelete, onToggleFav }: Props) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const act = async (remove: boolean, origin?: FeedbackPoint) => {
    if (!memory || busy) return
    if (
      remove &&
      !window.confirm(`Remove “${memory.title}” from the scrapbook? This cannot be undone.`)
    )
      return
    setBusy(true)
    setError('')
    try {
      await (remove ? onDelete(memory.id) : onToggleFav(memory.id, origin ?? feedbackPoint()))
      if (remove) onClose()
    } catch (e) {
      setError(storageError(e))
    } finally {
      setBusy(false)
    }
  }
  return (
    <Modal
      open={Boolean(memory)}
      titleId="memory-title"
      onClose={() => {
        if (!busy) {
          setError('')
          onClose()
        }
      }}
    >
      {memory && (
        <>
          <div className="flex aspect-[4/3] max-h-[48vh] w-full items-center justify-center overflow-hidden bg-[#f2ede5]">
            <MemoryMedia key={memory.id} memory={memory} controls className="max-h-[48vh]" />
          </div>
          <div className="p-5 sm:p-7">
            {memory.example && (
              <span className="example-label mb-2 inline-block">Example memory</span>
            )}
            <div className="flex items-start justify-between gap-4">
              <div className="min-w-0">
                <h2 id="memory-title" className="font-hand text-4xl leading-tight break-words">
                  {memory.title}
                </h2>
                <p className="mt-1 font-note text-lg text-ink-soft break-words">{memory.caption}</p>
              </div>
              <button
                type="button"
                disabled={busy}
                data-sound="handled"
                onClick={(event) => void act(false, feedbackPoint(event.currentTarget))}
                aria-label={memory.favorite ? 'Remove from favorites' : 'Add to favorites'}
                aria-pressed={memory.favorite}
                className={`favorite-button mt-1 flex h-11 w-11 shrink-0 items-center justify-center rounded-full border border-[#f2cbd1] ${memory.favorite ? 'bg-[#fce8ed] text-rose' : 'bg-white text-ink-soft'}`}
              >
                <Heart
                  size={20}
                  fill={memory.favorite ? 'currentColor' : 'none'}
                  aria-hidden="true"
                />
              </button>
            </div>
            <div className="mt-4 flex flex-wrap gap-2 text-xs font-semibold">
              <span className="meta-chip">
                <CalendarDays size={13} aria-hidden="true" />
                {formatDate(memory.date)}
              </span>
              {memory.location && (
                <span className="meta-chip bg-[#edf4ed]">
                  <MapPin size={13} aria-hidden="true" />
                  {memory.location}
                </span>
              )}
              <span className="meta-chip bg-[#fbf2dc]">{memory.mood}</span>
              <span className="meta-chip">
                Added by {memory.author === 'Both' ? 'Gelo & Ayan' : memory.author}
              </span>
            </div>
            {memory.story && (
              <div className="lined-paper mt-5 rounded-xl border border-[#f3dce0] p-4">
                <p className="whitespace-pre-wrap break-words font-note text-lg leading-7">
                  {memory.story}
                </p>
              </div>
            )}
            {!!memory.tags.length && (
              <div className="mt-4 flex flex-wrap gap-2">
                {memory.tags.map((t) => (
                  <span
                    key={t}
                    className="rounded-full bg-[#f1edf8] px-3 py-1 text-xs font-semibold text-[#62517c] break-all"
                  >
                    #{t}
                  </span>
                ))}
              </div>
            )}
            {error && (
              <p role="alert" className="form-error mt-4">
                {error}
              </p>
            )}
            <div className="mt-6 flex items-center justify-between gap-3 border-t border-[#f3e5dc] pt-4">
              <button
                type="button"
                disabled={busy}
                onClick={() => void act(true)}
                className="flex min-h-10 items-center gap-2 text-xs font-semibold text-ink-soft hover:text-rose"
              >
                <Trash2 size={15} aria-hidden="true" />
                Remove memory
              </button>
              <button
                type="button"
                data-sound="page"
                onClick={onClose}
                disabled={busy}
                className="btn-secondary"
              >
                Back to the scrapbook
              </button>
            </div>
          </div>
        </>
      )}
    </Modal>
  )
}
