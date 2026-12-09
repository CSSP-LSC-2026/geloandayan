import { Download, HardDrive, Heart, KeyRound, Leaf, Upload } from 'lucide-react'
import { useRef, useState } from 'react'
import { feedbackPoint, useDelight } from '../lib/delight'
import { todayStr } from '../lib/prompts'
import { createBackup, LARGE_BACKUP_SIZE, storageError, validateBackup } from '../lib/storage'
import type { ScrapbookData } from '../types'
import Modal from './Modal'
import ChangePassword from './ChangePassword'

interface Props {
  data: ScrapbookData
  hasDraft: boolean
  onClose: () => void
  onRestore: (data: ScrapbookData) => Promise<void>
  onClearExamples: () => Promise<void>
}

export default function BackupModal({
  data,
  hasDraft,
  onClose,
  onRestore,
  onClearExamples,
}: Props) {
  const { celebrate } = useDelight()
  const input = useRef<HTMLInputElement>(null)
  const [busy, setBusy] = useState(false)
  const [passwordOpen, setPasswordOpen] = useState(false)
  const [error, setError] = useState('')
  const [message, setMessage] = useState('')
  const hasExamples = data.memories.some((m) => m.example) || data.stories.some((s) => s.example)

  const download = async () => {
    setError('')
    setMessage('')
    const origin = feedbackPoint()
    setBusy(true)
    try {
      const backup = await createBackup(data)
      const blob = new Blob([JSON.stringify({ ...backup, exportedAt: new Date().toISOString() })], {
        type: 'application/json',
      })
      const url = URL.createObjectURL(blob)
      const a = document.createElement('a')
      a.href = url
      a.download = `gelo-and-ayan-${todayStr()}.json`
      document.body.appendChild(a)
      a.click()
      a.remove()
      window.setTimeout(() => URL.revokeObjectURL(url), 10000)
      setMessage('Backup downloaded. Keep it somewhere safe!')
      celebrate('save', origin)
    } catch (e) {
      setError(storageError(e))
    } finally {
      setBusy(false)
    }
  }

  const restore = async (file: File) => {
    setError('')
    setMessage('')
    if (
      file.size > LARGE_BACKUP_SIZE &&
      !window.confirm(
        'This is a large backup. Reading it may take a while and needs available browser memory. Continue?',
      )
    )
      return
    setBusy(true)
    try {
      let parsed: unknown
      try {
        parsed = JSON.parse(await file.text())
      } catch {
        throw new Error('This file isn’t readable JSON. Please choose a scrapbook .json backup.')
      }
      const next = validateBackup(parsed)
      if (
        !window.confirm(
          `Restore ${next.memories.length} memories and ${next.stories.length} stories? This replaces the pages and any included profiles in your shared cloud scrapbook for BOTH of you. Older backups without profiles leave existing profiles unchanged. Export your current scrapbook first if you want to keep it.`,
        )
      )
        return
      await onRestore(next)
      setMessage('Your scrapbook has been restored. Welcome back!')
    } catch (e) {
      setError(storageError(e))
    } finally {
      setBusy(false)
      if (input.current) input.current.value = ''
    }
  }

  const clearExamples = async () => {
    if (
      !window.confirm(
        'Remove the example memories and example story? Your own saved pages will stay exactly as they are.',
      )
    )
      return
    setBusy(true)
    setError('')
    setMessage('')
    try {
      await onClearExamples()
      setMessage('A fresh page, just for you. Your own memories are safe.')
    } catch (e) {
      setError(storageError(e))
    } finally {
      setBusy(false)
    }
  }

  return (
    <Modal
      open
      titleId={passwordOpen ? 'password-title' : 'backup-title'}
      onClose={() => {
        if (!busy) onClose()
      }}
    >
      {passwordOpen ? (
        <ChangePassword
          onBusyChange={setBusy}
          onChanged={() => {
            setPasswordOpen(false)
            setError('')
            setMessage(
              'Password changed. Use your new password on your other devices too. Your saved pages are unchanged.',
            )
          }}
          onCancel={() => setPasswordOpen(false)}
        />
      ) : (
        <div className="p-6 sm:p-8">
          <div className="mb-4 flex h-12 w-12 items-center justify-center rounded-2xl bg-[#fce8ed] text-rose">
            <Heart size={24} aria-hidden="true" />
          </div>
          <h2 id="backup-title" className="font-hand text-4xl">
            Keep our little world safe
          </h2>
          <p className="mt-2 text-sm leading-relaxed text-ink-soft">
            {data.memories.length} memories & {data.stories.length} daily stories, kept with love.
          </p>
          <div className="mt-5 rounded-2xl border border-[#dce7dc] bg-[#f1f6ef] p-4">
            <p className="flex items-center gap-2 text-sm font-bold">
              <HardDrive size={17} aria-hidden="true" />
              Saved in Neon · shared across devices
            </p>
            <p className="mt-2 text-sm leading-relaxed text-ink-soft">
              Your profiles, stories, photos, and videos are stored privately in Neon PostgreSQL.
              Unlock this same website on another device to see them. Pages refresh when you return
              to the tab and every 30 seconds while you’re not editing. Download a backup for an
              extra safe copy.
            </p>
          </div>
          <div className="mt-5 space-y-3">
            {hasDraft && (
              <p className="rounded-xl bg-[#fff5df] p-3 text-xs leading-relaxed text-[#786342]">
                You have an unsaved page. This backup only includes saved pages. Save your draft
                before restoring a backup or removing examples.
              </p>
            )}
            <button
              type="button"
              onClick={() => void download()}
              disabled={busy}
              className="btn-primary w-full"
            >
              <Download size={17} aria-hidden="true" />
              {busy ? 'Working…' : 'Download a backup'}
            </button>
            <p className="text-center text-xs leading-relaxed text-ink-soft">
              Includes your profiles, all story entries, and uploaded media. Linked media stays as a
              link. Backups contain private memories — share them thoughtfully.
            </p>
            <button
              type="button"
              disabled={busy || hasDraft}
              onClick={() => input.current?.click()}
              className="btn-secondary w-full"
            >
              <Upload size={17} aria-hidden="true" />
              {busy ? 'Working…' : 'Restore from a backup'}
            </button>
            <input
              ref={input}
              type="file"
              accept="application/json,.json"
              aria-label="Choose a scrapbook backup"
              className="sr-only"
              tabIndex={-1}
              onChange={(e) => {
                const file = e.target.files?.[0]
                if (file) void restore(file)
              }}
            />
          </div>
          <div className="mt-6 border-t border-[#f0e2d7] pt-5">
            <button
              type="button"
              disabled={busy}
              onClick={() => setPasswordOpen(true)}
              className="btn-secondary w-full"
            >
              <KeyRound size={17} aria-hidden="true" />
              Change password
            </button>
            <p className="mt-2 text-center text-xs leading-5 text-ink-soft">
              Manage your shared login here. No deployment settings needed.
            </p>
          </div>
          {hasExamples && (
            <div className="mt-6 border-t border-[#f0e2d7] pt-5">
              <button
                type="button"
                onClick={() => void clearExamples()}
                disabled={busy || hasDraft}
                className="flex min-h-10 items-center gap-2 text-sm font-semibold text-ink-soft hover:text-rose"
              >
                <Leaf size={17} aria-hidden="true" />
                Remove the example pages
              </button>
              <p className="mt-1 text-xs text-ink-soft">
                Only removes the starter pages. Your own memories stay.
              </p>
            </div>
          )}
          {error && (
            <p role="alert" className="form-error mt-4">
              {error}
            </p>
          )}
          {message && (
            <output className="block mt-4 rounded-xl bg-[#edf4ec] p-3 text-sm font-semibold text-[#356346]">
              {message}
            </output>
          )}
        </div>
      )}
    </Modal>
  )
}
