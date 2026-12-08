import { Heart, KeyRound, LoaderCircle } from 'lucide-react'
import { useState } from 'react'
import type { FormEvent } from 'react'
import { unlockScrapbook } from '../lib/api'
import DelightControls from './DelightControls'
import ChangePassword from './ChangePassword'
import { storageError } from '../lib/storage'

interface Props {
  onUnlock: () => void
  onRequirePasswordChange: () => void
  requirePasswordChange: boolean
  expired?: boolean
}
export default function UnlockScrapbook({
  onUnlock,
  onRequirePasswordChange,
  requirePasswordChange,
  expired = false,
}: Props) {
  const [password, setPassword] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const submit = async (event: FormEvent) => {
    event.preventDefault()
    if (busy) return
    setBusy(true)
    setError('')
    try {
      const session = await unlockScrapbook(password)
      setPassword('')
      if (session.passwordChangeRequired) onRequirePasswordChange()
      else onUnlock()
    } catch (e) {
      setError(storageError(e))
    } finally {
      setBusy(false)
    }
  }
  if (requirePasswordChange)
    return <ChangePassword initialSetup titleId="unlock-title" onChanged={onUnlock} />

  return (
    <div className="mx-auto w-full max-w-md p-6 sm:p-8">
      <Heart className="mx-auto mb-4 text-rose" size={34} aria-hidden="true" />
      <p className="eyebrow text-center">just for gelo & ayan</p>
      <h1 id="unlock-title" className="mt-2 text-center font-hand text-4xl leading-tight">
        Our little world, for keeps.
      </h1>
      <p className="mt-3 text-center text-sm leading-6 text-ink-soft">
        {expired
          ? 'Your session ended. Unlock the scrapbook again — your unsaved page is still waiting underneath.'
          : 'Enter your shared password to open the scrapbook. Your memories and stories are kept safely in the cloud.'}
      </p>
      <form onSubmit={(event) => void submit(event)} className="mt-6 space-y-4">
        <div>
          <label htmlFor="scrapbook-password" className="field-label">
            Our scrapbook password
          </label>
          <input
            id="scrapbook-password"
            type="password"
            autoComplete="current-password"
            required
            maxLength={1024}
            value={password}
            disabled={busy}
            onChange={(event) => setPassword(event.target.value)}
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
          {busy ? 'Opening our little world…' : 'Unlock our scrapbook'}
        </button>
      </form>
      <p className="mt-5 text-center text-xs leading-5 text-ink-soft">
        First visit? Use the starter password, then choose your own private one on the next screen.
      </p>
      <DelightControls compact />
    </div>
  )
}
