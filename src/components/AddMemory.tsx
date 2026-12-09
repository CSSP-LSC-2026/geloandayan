/* oxlint-disable jsx-a11y/media-has-caption -- Previewing user-selected media; a caption track cannot be fabricated. */
import {
  ChevronDown,
  Film,
  Heart,
  ImagePlus,
  Link2,
  LoaderCircle,
  Plus,
  Upload,
  X,
} from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import type { FormEvent } from 'react'
import { useDelight } from '../lib/delight'
import { optimizePhoto, fileSize } from '../lib/photos'
import { isDateString, MOODS, todayStr } from '../lib/prompts'
import { isMediaUrl, MAX_FILE_SIZE, storageError } from '../lib/storage'
import type { Author, Memory, MemoryType } from '../types'

interface Props {
  defaultAuthor?: Author
  onSave: (memory: Memory, file?: Blob, onProgress?: (fraction: number) => void) => Promise<void>
  onCancel: () => void
  onDirtyChange: (dirty: boolean) => void
}

const MIME_TYPES: Record<string, string> = {
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  png: 'image/png',
  gif: 'image/gif',
  webp: 'image/webp',
  avif: 'image/avif',
  heic: 'image/heic',
  heif: 'image/heif',
  bmp: 'image/bmp',
  mp4: 'video/mp4',
  webm: 'video/webm',
  mov: 'video/quicktime',
  m4v: 'video/x-m4v',
  ogv: 'video/ogg',
}

export default function AddMemory({
  onSave,
  onCancel,
  onDirtyChange,
  defaultAuthor = 'Both',
}: Props) {
  const { play } = useDelight()
  const [title, setTitle] = useState('')
  const [date, setDate] = useState(todayStr())
  const [type, setType] = useState<MemoryType>('photo')
  const [mediaUrl, setMediaUrl] = useState('')
  const [fileName, setFileName] = useState('')
  const [selectedFile, setSelectedFile] = useState<Blob>()
  const [optimizePhotos, setOptimizePhotos] = useState(true)
  const [originalSize, setOriginalSize] = useState(0)
  const [uploadProgress, setUploadProgress] = useState(0)
  const originalFile = useRef<File | null>(null)
  const selection = useRef(0)
  const previewUrl = useRef('')
  const [linkInput, setLinkInput] = useState('')
  const [linkType, setLinkType] = useState<MemoryType>('photo')
  const [caption, setCaption] = useState('')
  const [story, setStory] = useState('')
  const [location, setLocation] = useState('')
  const [mood, setMood] = useState(MOODS[0])
  const [tags, setTags] = useState('')
  const [author, setAuthor] = useState<Author>(defaultAuthor)
  const [favorite, setFavorite] = useState(false)
  const [error, setError] = useState('')
  const [dragOver, setDragOver] = useState(false)
  const [reading, setReading] = useState(false)
  const [saving, setSaving] = useState(false)
  const [ready, setReady] = useState(false)
  const [previewError, setPreviewError] = useState(false)
  const previewCued = useRef(false)
  const mediaReady = () => {
    setReady(true)
    if (!previewCued.current) {
      play('photo')
      previewCued.current = true
    }
  }
  const memoryId = useRef(`memory-${crypto.randomUUID()}`)
  const fileRef = useRef<HTMLInputElement>(null)
  const dirty = Boolean(
    title ||
    mediaUrl ||
    caption ||
    story ||
    location ||
    tags ||
    linkInput ||
    favorite ||
    reading ||
    author !== defaultAuthor ||
    mood !== MOODS[0],
  )

  useEffect(() => {
    onDirtyChange(dirty)
  }, [dirty, onDirtyChange])
  useEffect(
    () => () => {
      onDirtyChange(false)
      selection.current++
      if (previewUrl.current) URL.revokeObjectURL(previewUrl.current)
    },
    [onDirtyChange],
  )

  const changeMedia = (url: string, mediaType: MemoryType, name = '', file?: File) => {
    selection.current++
    if (previewUrl.current) URL.revokeObjectURL(previewUrl.current)
    previewUrl.current = file ? url : ''
    originalFile.current = file ?? null
    setSelectedFile(file)
    setOriginalSize(file?.size ?? 0)
    setMediaUrl(url)
    setType(mediaType)
    setFileName(name)
    previewCued.current = false
    setReading(false)
    setError('')
    setReady(false)
    setPreviewError(false)
  }

  const handleFile = async (file: File, optimize = optimizePhotos) => {
    const extension = file.name.split('.').pop()?.toLowerCase() ?? ''
    const mime = file.type || MIME_TYPES[extension]
    if (!Object.values(MIME_TYPES).includes(mime)) {
      setError(
        'Please choose a JPG, PNG, GIF, WebP, AVIF or HEIC photo, or an MP4, WebM or MOV video.',
      )
      return
    }
    if (file.size > MAX_FILE_SIZE || !file.size) {
      setError(
        file.size
          ? 'That file is a little big. Please choose a photo or video under 50 MB.'
          : 'That file appears to be empty. Please choose another one.',
      )
      return
    }
    const original = file.type
      ? file
      : new File([file], file.name, { type: mime, lastModified: file.lastModified })
    const mediaType = mime.startsWith('video/') ? 'video' : 'photo'
    // Preview immediately; no multi-megabyte base64 string needs to be read,
    // stored in React state, copied into JSON, or decoded back into binary.
    changeMedia(URL.createObjectURL(original), mediaType, file.name, original)
    const token = selection.current
    if (!optimize || mediaType !== 'photo') return
    setReading(true)
    const optimized = await optimizePhoto(original)
    if (token !== selection.current) return
    if (optimized !== original) {
      URL.revokeObjectURL(previewUrl.current)
      previewUrl.current = URL.createObjectURL(optimized)
      setSelectedFile(optimized)
      setMediaUrl(previewUrl.current)
      setReady(false)
      setPreviewError(false)
    }
    setReading(false)
  }

  const useLink = () => {
    const url = linkInput.trim()
    if (!/^https?:\/\//i.test(url) || !isMediaUrl(url, linkType)) {
      setError('Please use a direct, public https:// link to an image or video file.')
      return
    }
    changeMedia(url, linkType)
  }

  const handleSave = async (event: FormEvent) => {
    event.preventDefault()
    if (saving || reading) return
    if (!title.trim()) {
      setError('Give this little moment a title first.')
      return
    }
    if (!isDateString(date)) {
      setError('Please choose a valid date for your memory.')
      return
    }
    if (!mediaUrl || (!selectedFile && !isMediaUrl(mediaUrl, type))) {
      setError('Add a photo or video to your page first.')
      return
    }
    if (!ready || previewError) {
      setError(
        previewError
          ? 'This media couldn’t be opened. Try a different file or a direct, public link.'
          : 'Your preview is still loading. Give it a moment before saving.',
      )
      return
    }
    const cleanTags = [
      ...new Set(
        tags
          .split(',')
          .map((t) => t.trim().replace(/^#+/, ''))
          .filter(Boolean),
      ),
    ]
    if (cleanTags.length > 20 || cleanTags.some((t) => t.length > 60)) {
      setError('Use up to 20 tags, each under 60 characters.')
      return
    }
    setSaving(true)
    setUploadProgress(0)
    setError('')
    try {
      await onSave(
        {
          id: memoryId.current,
          title: title.trim(),
          date,
          type,
          mediaUrl,
          caption: caption.trim(),
          story: story.trim(),
          location: location.trim(),
          mood,
          tags: cleanTags,
          favorite,
          author,
          createdAt: new Date().toISOString(),
        },
        selectedFile,
        setUploadProgress,
      )
    } catch (e) {
      setError(storageError(e))
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="mx-auto max-w-2xl">
      <div className="mb-6 text-center">
        <p className="eyebrow">a new page in our story</p>
        <h1 className="mt-1 font-hand text-5xl">Let’s keep this moment.</h1>
        <p className="mt-2 text-sm text-ink-soft">
          A photo, a little film, a feeling you don’t want to forget.
        </p>
      </div>
      <form onSubmit={(e) => void handleSave(e)} className="paper-card relative p-5 sm:p-8">
        <div className="tape tape-mint -top-3 left-10 rotate-[-5deg]" />
        <div className="tape tape-pink -top-3 right-10 rotate-[5deg]" />
        <fieldset disabled={saving} className="min-w-0 space-y-5 border-0 p-0">
          <legend className="sr-only">New memory</legend>
          <div>
            <label className="field-label" htmlFor="memory-upload">
              1. Pick a photo or video{' '}
              <span className="normal-case tracking-normal text-ink-soft">(up to 50 MB)</span>
            </label>
            <input
              ref={fileRef}
              id="memory-upload"
              type="file"
              accept="image/jpeg,image/png,image/gif,image/webp,image/avif,image/heic,image/heif,image/bmp,video/mp4,video/webm,video/quicktime,video/x-m4v,video/ogg,.mov,.m4v"
              className="sr-only"
              tabIndex={-1}
              onChange={(e) => {
                const file = e.target.files?.[0]
                if (file) void handleFile(file)
                e.target.value = ''
              }}
            />
            <div
              onDragOver={(e) => {
                e.preventDefault()
                setDragOver(true)
              }}
              onDragLeave={() => setDragOver(false)}
              onDrop={(e) => {
                e.preventDefault()
                setDragOver(false)
                if (!saving && e.dataTransfer.files[0]) void handleFile(e.dataTransfer.files[0])
              }}
              data-drag-over={dragOver}
              className={`upload-dropzone rounded-2xl border-2 border-dashed p-3 transition ${dragOver ? 'border-rose bg-[#fce8ed]' : 'border-[#e8c6bf] bg-[#fff9f4]'}`}
            >
              {reading && !mediaUrl ? (
                <output className="flex min-h-48 flex-col items-center justify-center gap-3 text-ink-soft">
                  <LoaderCircle className="animate-spin text-rose" size={30} aria-hidden="true" />
                  <span className="text-sm font-semibold">Opening your little moment…</span>
                </output>
              ) : mediaUrl ? (
                <div>
                  <div className="relative flex min-h-32 items-center justify-center overflow-hidden rounded-xl bg-[#f0ece6]">
                    {type === 'video' ? (
                      <video
                        key={mediaUrl}
                        src={mediaUrl}
                        controls
                        playsInline
                        preload="metadata"
                        aria-label="Video preview"
                        onLoadedMetadata={mediaReady}
                        onError={() => {
                          setReady(false)
                          setPreviewError(true)
                        }}
                        className="max-h-72 w-full object-contain"
                      />
                    ) : (
                      <img
                        src={mediaUrl}
                        alt="Your memory preview"
                        onLoad={mediaReady}
                        onError={() => {
                          setReady(false)
                          setPreviewError(true)
                        }}
                        className="max-h-72 w-full object-contain"
                      />
                    )}
                    <button
                      type="button"
                      onClick={() => changeMedia('', 'photo')}
                      className="absolute right-2 top-2 flex h-9 w-9 items-center justify-center rounded-full bg-paper/95 text-ink shadow"
                      aria-label="Remove selected media"
                    >
                      <X size={18} aria-hidden="true" />
                    </button>
                  </div>
                  {previewError && (
                    <p role="alert" className="mt-2 rounded-xl bg-[#fce8ed] p-3 text-xs text-rose">
                      This file or link can’t be previewed. Try a JPG/PNG photo or an MP4
                      (H.264)/WebM video. Some HEIC and MOV files need converting first.
                    </p>
                  )}
                  <div className="mt-2 flex items-center justify-between gap-2 px-1">
                    <span className="min-w-0 truncate text-xs text-ink-soft">
                      {fileName || 'Linked media'}
                    </span>
                    <button
                      type="button"
                      onClick={() => fileRef.current?.click()}
                      className="min-h-10 shrink-0 text-xs font-bold text-rose underline underline-offset-4"
                    >
                      Choose another
                    </button>
                  </div>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => fileRef.current?.click()}
                  className="flex min-h-48 w-full flex-col items-center justify-center rounded-xl px-4 py-6 transition hover:bg-[#fceeea]"
                >
                  <span className="mb-3 flex h-14 w-14 items-center justify-center rounded-full bg-[#fce8ed] text-rose">
                    <ImagePlus size={27} strokeWidth={1.5} aria-hidden="true" />
                  </span>
                  <span className="text-sm font-bold">Drop it here, or choose a file</span>
                  <span className="mt-1 text-xs text-ink-soft">
                    Photos and videos from your phone or computer
                  </span>
                  <span className="mt-4 inline-flex items-center gap-1.5 rounded-full bg-paper px-4 py-2 text-xs font-bold text-rose shadow-sm">
                    <Upload size={13} aria-hidden="true" />
                    Choose a file
                  </span>
                </button>
              )}
            </div>
            {selectedFile && type === 'photo' && (
              <div className="mt-3 rounded-xl border border-[#e5e5d9] bg-[#f4f6ed] p-3">
                <label className="flex min-h-10 cursor-pointer items-center gap-2 text-xs font-bold">
                  <input
                    type="checkbox"
                    checked={optimizePhotos}
                    className="h-4 w-4 shrink-0 accent-[#c74464]"
                    onChange={(event) => {
                      setOptimizePhotos(event.target.checked)
                      if (originalFile.current)
                        void handleFile(originalFile.current, event.target.checked)
                    }}
                  />
                  Optimize photo for faster upload
                </label>
                <output className="mt-1 block text-xs leading-5 text-ink-soft">
                  {reading
                    ? 'Preparing a smaller photo… You can keep filling in your memory.'
                    : selectedFile.size < originalSize
                      ? `${fileSize(originalSize)} → ${fileSize(selectedFile.size)} · smaller upload, faster viewing.`
                      : `${fileSize(selectedFile.size)} · ${optimizePhotos ? 'Already compact, or kept in its original format.' : 'Original file quality selected.'}`}
                </output>
                <p className="mt-1 text-[11px] leading-5 text-ink-soft">
                  Large static photos may be resized to 2560 px and compressed. Turn this off to
                  upload the original. Your file on this device is never changed.
                </p>
              </div>
            )}
            <details className="mt-2">
              <summary className="flex min-h-10 cursor-pointer list-none items-center gap-1.5 text-xs font-semibold text-ink-soft">
                <Link2 size={14} aria-hidden="true" />
                Use a link instead
                <ChevronDown size={12} aria-hidden="true" />
              </summary>
              <div className="mt-1 flex flex-wrap gap-2 rounded-xl bg-[#f7f1eb] p-3">
                <label htmlFor="link-type" className="sr-only">
                  Link media type
                </label>
                <select
                  id="link-type"
                  value={linkType}
                  onChange={(e) => setLinkType(e.target.value as MemoryType)}
                  className="field w-auto py-2"
                >
                  <option value="photo">Photo</option>
                  <option value="video">Video</option>
                </select>
                <label htmlFor="media-link" className="sr-only">
                  Direct media URL
                </label>
                <input
                  id="media-link"
                  type="text"
                  inputMode="url"
                  value={linkInput}
                  onChange={(e) => setLinkInput(e.target.value)}
                  placeholder="https://…/our-photo.jpg"
                  className="field min-w-0 flex-1 basis-44 py-2"
                />
                <button type="button" onClick={useLink} className="btn-secondary py-2">
                  <Plus size={15} aria-hidden="true" />
                  Use link
                </button>
                <p className="w-full text-xs leading-relaxed text-ink-soft">
                  Use a public, direct file link — not a YouTube, Instagram, or Google Drive sharing
                  page. Uploaded files stay available even when the original link changes.
                </p>
              </div>
            </details>
          </div>
          <div className="memory-name-date-grid grid min-w-0 gap-4 sm:grid-cols-[minmax(0,1fr)_minmax(0,200px)]">
            <div className="min-w-0">
              <label htmlFor="memory-title" className="field-label">
                2. Name this moment <span className="text-rose">*</span>
              </label>
              <input
                id="memory-title"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                maxLength={160}
                placeholder="e.g. Chasing the sunset"
                required
                className="field"
              />
            </div>
            <div className="min-w-0">
              <label htmlFor="memory-date" className="field-label">
                When was it? <span className="text-rose">*</span>
              </label>
              <input
                id="memory-date"
                type="date"
                value={date}
                onChange={(e) => setDate(e.target.value)}
                min="1900-01-01"
                max="9999-12-31"
                required
                className="field"
              />
            </div>
          </div>
          <div>
            <label htmlFor="memory-caption" className="field-label">
              A little caption <span className="optional">optional</span>
            </label>
            <input
              id="memory-caption"
              value={caption}
              onChange={(e) => setCaption(e.target.value)}
              maxLength={500}
              placeholder="you + me + golden hour = perfect"
              className="field font-note text-lg"
            />
          </div>
          <details className="rounded-2xl border border-[#eee0d6] p-4">
            <summary className="flex cursor-pointer list-none items-center justify-between gap-2 text-sm font-bold">
              <span className="flex items-center gap-2">
                <Heart size={16} className="text-rose" aria-hidden="true" />
                Make it extra personal
              </span>
              <ChevronDown size={16} aria-hidden="true" />
            </summary>
            <div className="mt-5 space-y-4">
              <div>
                <label htmlFor="memory-story" className="field-label">
                  The story behind it
                </label>
                <textarea
                  id="memory-story"
                  value={story}
                  onChange={(e) => setStory(e.target.value)}
                  maxLength={10000}
                  rows={4}
                  placeholder="What happened? How did it feel? All the little details…"
                  className="field lined-paper font-note text-lg"
                />
              </div>
              <div>
                <label htmlFor="memory-location" className="field-label">
                  Where were we?
                </label>
                <input
                  id="memory-location"
                  value={location}
                  onChange={(e) => setLocation(e.target.value)}
                  maxLength={160}
                  placeholder="Our favorite café"
                  className="field"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label htmlFor="memory-mood" className="field-label">
                    The feeling
                  </label>
                  <select
                    id="memory-mood"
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
                  <label htmlFor="memory-author" className="field-label">
                    Added by
                  </label>
                  <select
                    id="memory-author"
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
              <div>
                <label htmlFor="memory-tags" className="field-label">
                  Tags
                </label>
                <input
                  id="memory-tags"
                  value={tags}
                  onChange={(e) => setTags(e.target.value)}
                  maxLength={500}
                  placeholder="date-days, sunsets, our-firsts"
                  className="field"
                />
                <p className="mt-1 text-xs text-ink-soft">
                  Separate tags with commas so they’re easy to find later.
                </p>
              </div>
              <label className="flex min-h-10 cursor-pointer items-center gap-2 text-sm font-semibold">
                <input
                  type="checkbox"
                  checked={favorite}
                  onChange={(e) => setFavorite(e.target.checked)}
                  className="h-4 w-4 accent-[#c74464]"
                />
                A favorite little moment{' '}
                <Heart size={14} className="text-rose" aria-hidden="true" />
              </label>
            </div>
          </details>
          {error && (
            <p role="alert" className="form-error">
              {error}
            </p>
          )}
          <div className="flex flex-wrap gap-3 border-t border-[#f0e2d7] pt-5">
            <button type="submit" disabled={reading || saving} className="btn-primary flex-1">
              {saving ? (
                <LoaderCircle className="animate-spin" size={17} aria-hidden="true" />
              ) : type === 'video' ? (
                <Film size={17} aria-hidden="true" />
              ) : (
                <Heart size={17} aria-hidden="true" />
              )}
              {saving
                ? uploadProgress < 1 && selectedFile
                  ? `Uploading… ${Math.round(uploadProgress * 100)}%`
                  : 'Finishing save…'
                : 'Add to our scrapbook'}
            </button>
            <button type="button" onClick={onCancel} className="btn-secondary">
              Cancel
            </button>
          </div>
          {saving && selectedFile && (
            <div className="space-y-2">
              <progress
                aria-label="Media upload progress"
                value={uploadProgress}
                max={1}
                className="h-2 w-full accent-[#c74464]"
              />
              <p className="text-center text-xs text-ink-soft">
                {uploadProgress < 1
                  ? 'Uploading your file securely…'
                  : 'File uploaded. Confirming your saved page…'}
              </p>
            </div>
          )}
          <p className="text-center text-xs leading-relaxed text-ink-soft">
            Photos and videos are uploaded privately to Neon, for both of you.
          </p>
        </fieldset>
      </form>
    </div>
  )
}
