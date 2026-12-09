import type { Memory, ScrapbookData } from '../types'
import { ApiError, apiRequest, initializeStorage } from './api'
import { MAX_FILE_SIZE, UPLOAD_CHUNK_SIZE, validateBackup } from './validation'

export { isMediaUrl, MAX_FILE_SIZE, LARGE_BACKUP_SIZE, validateBackup } from './validation'

interface CloudState {
  revision: string
  data: ScrapbookData
}
async function readCloudState(): Promise<CloudState> {
  const response = await apiRequest('/api/scrapbook')
  const state = (await response.json()) as CloudState
  if (typeof state.revision !== 'string')
    throw new Error('The cloud response is invalid. Please reload the scrapbook.')
  return { revision: state.revision, data: validateBackup(state.data) }
}

export async function readScrapbook(): Promise<ScrapbookData> {
  await initializeStorage()
  return (await readCloudState()).data
}

// Only completed uploads are reused, and only while their Blob remains in the
// current draft. A failed metadata save can retry without uploading the file again.
const uploadedBlobs = new WeakMap<Blob, string>()
export async function uploadMedia(
  source: Blob | string,
  onProgress?: (fraction: number) => void,
): Promise<string> {
  const blob = typeof source === 'string' ? await (await fetch(source)).blob() : source
  if (!blob.size || blob.size > MAX_FILE_SIZE)
    throw new Error('Please choose a photo or video up to 50 MB.')
  const previous = uploadedBlobs.get(blob)
  if (previous) {
    onProgress?.(1)
    return previous
  }
  onProgress?.(0)
  const upload = (await (
    await apiRequest('/api/media', {
      method: 'POST',
      body: JSON.stringify({ mime: blob.type, size: blob.size }),
    })
  ).json()) as { id: string; chunkSize: number }
  if (!/^[0-9a-f-]{36}$/i.test(upload.id) || upload.chunkSize !== UPLOAD_CHUNK_SIZE)
    throw new Error('The upload could not be started. Please try again.')
  const total = Math.ceil(blob.size / UPLOAD_CHUNK_SIZE)
  let next = 0
  let sent = 0
  let failed = false
  const worker = async () => {
    while (!failed && next < total) {
      const index = next++
      const body = blob.slice(index * UPLOAD_CHUNK_SIZE, (index + 1) * UPLOAD_CHUNK_SIZE)
      try {
        // Retrying an identical chunk is safe, even if the first reply was lost.
        for (let attempt = 0; ; attempt++) {
          try {
            await apiRequest(`/api/media/${upload.id}/chunks/${index}`, {
              method: 'PUT',
              headers: { 'Content-Type': 'application/octet-stream' },
              body,
            })
            break
          } catch (error) {
            if (
              failed ||
              attempt >= 1 ||
              !(error instanceof ApiError) ||
              ![0, 502, 503, 504].includes(error.status)
            )
              throw error
          }
        }
        sent += body.size
        if (!failed) onProgress?.(sent / blob.size)
      } catch (error) {
        failed = true
        throw error
      }
    }
  }
  // Bound concurrency: fewer network/Neon round-trip waits, never 50 requests at once.
  await Promise.all(Array.from({ length: Math.min(3, total) }, worker))
  const completed = (await (
    await apiRequest(`/api/media/${upload.id}/complete`, { method: 'POST' })
  ).json()) as { url: string }
  if (!/^\/api\/media\/[0-9a-f-]{36}$/i.test(completed.url))
    throw new Error('The uploaded file could not be confirmed. Please try again.')
  uploadedBlobs.set(blob, completed.url)
  return completed.url
}

function changedElsewhere(
  base: ScrapbookData,
  desired: ScrapbookData,
  latest: ScrapbookData,
): boolean {
  for (const kind of ['memories', 'stories'] as const) {
    const id = (entry: { id: string }) => entry.id
    const before = new Map(base[kind].map((entry) => [id(entry), JSON.stringify(entry)]))
    const after = new Map(desired[kind].map((entry) => [id(entry), JSON.stringify(entry)]))
    const current = new Map(latest[kind].map((entry) => [id(entry), JSON.stringify(entry)]))
    for (const key of new Set([...before.keys(), ...after.keys()])) {
      if (
        before.get(key) !== after.get(key) &&
        current.get(key) !== before.get(key) &&
        current.get(key) !== after.get(key)
      )
        return true
    }
  }
  for (const person of ['Gelo', 'Ayan'] as const) {
    const before = JSON.stringify(base.profiles?.[person])
    const after = JSON.stringify(desired.profiles?.[person])
    const current = JSON.stringify(latest.profiles?.[person])
    if (before !== after && current !== before && current !== after) return true
  }
  return false
}

export async function updateScrapbook(
  transform: (current: ScrapbookData) => ScrapbookData | Promise<ScrapbookData>,
  options: { replace?: boolean } = {},
): Promise<ScrapbookData> {
  await initializeStorage()
  const uploads = new Map<string, string>()
  let state = await readCloudState()
  const original = state.data
  const desired = await transform(original)
  for (let attempt = 0; attempt < 3; attempt++) {
    if (attempt && changedElsewhere(original, desired, state.data))
      throw new Error(
        'This same page was changed on another device. Your draft is still here — copy it before refreshing to review the newer version.',
      )
    const next = validateBackup(attempt ? await transform(state.data) : desired)
    const memories: Memory[] = []
    for (const memory of next.memories) {
      let mediaUrl = memory.mediaUrl
      if (mediaUrl.startsWith('data:')) {
        if (!uploads.has(mediaUrl)) uploads.set(mediaUrl, await uploadMedia(mediaUrl))
        mediaUrl = uploads.get(mediaUrl)!
      }
      memories.push({ ...memory, mediaUrl })
    }
    try {
      const response = await apiRequest('/api/scrapbook', {
        method: 'PUT',
        body: JSON.stringify({ revision: state.revision, data: { ...next, memories } }),
      })
      return validateBackup(((await response.json()) as CloudState).data)
    } catch (error) {
      if (!(error instanceof ApiError) || error.status !== 409 || attempt === 2) throw error
      if (options.replace)
        throw new Error(
          'The shared scrapbook changed while restoring. No pages were replaced. Download a fresh backup and try restoring again when neither of you is editing.',
        )
      state = await readCloudState()
    }
  }
  throw new Error('The scrapbook changed while saving. Your draft is still here. Please try again.')
}

function dataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(String(reader.result))
    reader.onerror = () =>
      reject(new Error('That media file could not be added to your backup. Please try again.'))
    reader.readAsDataURL(blob)
  })
}

export async function createBackup(data: ScrapbookData): Promise<ScrapbookData> {
  const memories: Memory[] = []
  for (const memory of data.memories) {
    if (memory.mediaUrl.startsWith('/api/media/')) {
      const response = await apiRequest(memory.mediaUrl, { signal: AbortSignal.timeout(300000) })
      memories.push({ ...memory, mediaUrl: await dataUrl(await response.blob()) })
    } else memories.push(memory)
  }
  return { ...data, memories }
}

export function storageError(error: unknown): string {
  return error instanceof Error && error.message
    ? error.message
    : 'We couldn’t save that. Your draft is still here. Please try again.'
}
