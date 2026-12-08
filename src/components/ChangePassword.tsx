import { Heart, KeyRound, LoaderCircle } from 'lucide-react'
import { useRef, useState } from 'react'
import type { FormEvent } from 'react'
import { changeScrapbookPassword } from '../lib/api'
import { storageError } from '../lib/storage'

interface Props {
  initialSetup?: boolean
  titleId?: string
  onChanged: () => void
  onCancel?: () => void
  onBusyChange?: (busy: boolean) => void
}

export default function ChangePassword({
  initialSetup = false,
  titleId = 'password-title',
  onChanged,
  onCancel,
  onBusyChange,
}: Props) {
  const [current, setCurrent] = useState('')
  const [password, setPassword] = useState('')
  const [confirmation, setConfirmation] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const pending = useRef(false)
  const Heading = initialSetup ? 'h1' : 'h2'

  const submit = async (event: FormEvent) => {
    event.preventDefault()
    if (pending.current) return
    setError('')
    if (password !== confirmation) {
      setError('Your new passwords don’t match yet. Please enter the same one twice.')
      return
    }
    pending.current = true
    setBusy(true)
    onBusyChange?.(true)
    try {
      await changeScrapbookPassword(password, initialSetup ? undefined : current)
      setCurrent('')
      setPassword('')
      setConfirmation('')
      onChanged()
    } catch (e) {
      setError(storageError(e))
    } finally {
      pending.current = false
      setBusy(false)
      onBusyChange?.(false)
    }
  }

  return (
    <div className="mx-auto w-full max-w-md p-6 sm:p-8">
      <Heart className="mx-auto mb-4 text-rose" size={34} aria-hidden="true" />
      <p className="eyebrow text-center">a key just for the two of you</p>
      <Heading id={titleId} className="mt-2 text-center font-hand text-4xl leading-tight">
        {initialSetup ? 'Choose our password' : 'Change our password'}
      </Heading>
      <p id="password-help" className="mt-3 text-center text-sm leading-6 text-ink-soft">
        {initialSetup
          ? 'Before opening the scrapbook, replace the temporary password with a private one. Save it somewhere safe and share it only with each other.'
          : 'Choose a new shared password here — no Cloudflare settings or redeploy needed. Other devices will need to sign in again; your saved pages won’t change.'}
      </p>
      <form onSubmit={(event) => void submit(event)} className="mt-6 space-y-4">
        {!initialSetup && (
          <div>
            <label htmlFor="current-password" className="field-label">
              Current password
            </label>
            <input
              id="current-password"
              type="password"
              autoComplete="current-password"
              required
              maxLength={1024}
              value={current}
              disabled={busy}
              onChange={(event) => setCurrent(event.target.value)}
              className="field"
            />
          </div>
        )}
        <div>
          <label htmlFor="new-password" className="field-label">
            New scrapbook password
          </label>
          <input
            id="new-password"
            type="password"
            autoComplete="new-password"
            aria-describedby="password-length"
            required
            minLength={12}
            maxLength={1024}
            value={password}
            disabled={busy}
            onChange={(event) => setPassword(event.target.value)}
            className="field"
          />
          <p id="password-length" className="mt-2 text-xs leading-5 text-ink-soft">
            At least 12 characters. A long, unique passphrase works nicely.
          </p>
        </div>
        <div>
          <label htmlFor="confirm-password" className="field-label">
            Confirm new password
          </label>
          <input
            id="confirm-password"
            type="password"
            autoComplete="new-password"
            required
            minLength={12}
            maxLength={1024}
            value={confirmation}
            disabled={busy}
            onChange={(event) => setConfirmation(event.target.value)}
            className="field"
          />
        </div>
        {error && (
          <p role="alert" className="form-error">
            {error}
          </p>
        )}
        <button type="submit" disabled={busy} className="btn-primary w-full">
          {busy ? (
            <LoaderCircle className="animate-spin" size={17} aria-hidden="true" />
          ) : (
            <KeyRound size={17} aria-hidden="true" />
          )}
          {busy
            ? 'Saving our new key…'
            : initialSetup
              ? 'Save password & open scrapbook'
              : 'Save new password'}
        </button>
        {onCancel && (
          <button type="button" disabled={busy} onClick={onCancel} className="btn-secondary w-full">
            Back to backups & storage
          </button>
        )}
      </form>
      <p className="mt-5 text-center text-xs leading-5 text-ink-soft">
        Your password is saved as a salted hash in Neon, never in browser storage.
      </p>
    </div>
  )
}
