/* oxlint-disable jsx-a11y/media-has-caption -- User-provided videos may be silent; no invented caption track is added. */
import { ImageOff, Play, Video } from 'lucide-react'
import { useEffect, useState } from 'react'
import { readSession } from '../lib/api'
import type { Memory } from '../types'

interface Props {
  memory: Pick<Memory, 'mediaUrl' | 'title' | 'type'>
  controls?: boolean
  className?: string
}

export default function MemoryMedia({ memory, controls = false, className = '' }: Props) {
  const [failedUrl, setFailedUrl] = useState<string | null>(null)
  useEffect(() => {
    const retry = () => setFailedUrl(null)
    window.addEventListener('scrapbook:unlocked', retry)
    return () => window.removeEventListener('scrapbook:unlocked', retry)
  }, [])
  const handleError = () => {
    setFailedUrl(memory.mediaUrl)
    if (memory.mediaUrl.startsWith('/api/media/')) {
      void readSession()
        .then((session) => {
          if (!session.authenticated || session.passwordChangeRequired)
            window.dispatchEvent(
              new CustomEvent('scrapbook:locked', {
                detail: { passwordChangeRequired: session.passwordChangeRequired },
              }),
            )
        })
        .catch(() => {
          /* Keep the media error visible if the connection is offline. */
        })
    }
  }
  const failed = failedUrl === memory.mediaUrl
  if (failed) {
    return (
      <div
        className={`flex flex-col items-center justify-center gap-2 bg-[#f8ede7] p-5 text-center ${className}`}
      >
        {memory.type === 'photo' ? (
          <ImageOff size={26} aria-hidden="true" />
        ) : (
          <Video size={26} aria-hidden="true" />
        )}
        <p className="text-sm font-semibold">
          {memory.type === 'photo'
            ? 'This photo couldn’t be loaded.'
            : 'This video format isn’t playable here.'}
        </p>
        {controls && (
          <p className="max-w-sm text-xs text-ink-soft">
            The original link may be unavailable. For best results, upload a JPG/PNG photo or an MP4
            (H.264) / WebM video.
          </p>
        )}
      </div>
    )
  }
  if (memory.type === 'photo') {
    return (
      <img
        src={memory.mediaUrl}
        alt={memory.title}
        loading="lazy"
        onError={handleError}
        className={`h-full w-full ${controls ? 'object-contain' : 'object-cover'} ${className}`}
      />
    )
  }
  return (
    <div className={`relative h-full w-full bg-[#f0ece5] ${className}`}>
      <video
        src={memory.mediaUrl}
        aria-label={memory.title}
        controls={controls}
        muted={!controls}
        playsInline
        preload="metadata"
        onError={handleError}
        className={`h-full w-full ${controls ? 'object-contain' : 'object-cover'}`}
      >
        Your browser doesn’t support video playback.
      </video>
      {!controls && (
        <span className="pointer-events-none absolute inset-0 flex items-center justify-center bg-black/10">
          <span className="flex h-12 w-12 items-center justify-center rounded-full bg-paper/95 text-rose shadow">
            <Play size={22} fill="currentColor" aria-hidden="true" />
          </span>
        </span>
      )}
    </div>
  )
}
