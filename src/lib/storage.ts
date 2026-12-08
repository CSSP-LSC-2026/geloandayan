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

async function uploadMedia(url: string): Promise<string> {
  const response = await fetch(url)
  const blob = await response.blob()
  if (!blob.size || blob.size > MAX_FILE_SIZE)
    throw new Error('Please choose a photo or video up to 50 MB.')
  const upload = (await (
    await apiRequest('/api/media', {
      method: 'POST',
      body: JSON.stringify({ mime: blob.type, size: blob.size }),
    })
  ).json()) as { id: string; chunkSize: number }
  if (!/^[0-9a-f-]{36}$/i.test(upload.id) || upload.chunkSize !== UPLOAD_CHUNK_SIZE)
    throw new Error('The upload could not be started. Please try again.')
  for (let offset = 0, index = 0; offset < blob.size; offset += UPLOAD_CHUNK_SIZE, index++) {
    const body = blob.slice(offset, offset + UPLOAD_CHUNK_SIZE)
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
          attempt >= 1 ||
          !(error instanceof ApiError) ||
          ![0, 502, 503, 504].includes(error.status)
        )
          throw error
      }
    }
  }
  const completed = (await (
    await apiRequest(`/api/media/${upload.id}/complete`, { method: 'POST' })
  ).json()) as { url: string }
  return completed.url
}

function changedElsewhere(
  base: ScrapbookData,
  desired: ScrapbookData,
  latest: ScrapbookData,
): boolean {
  for (const kind of ['memories', 'stories'] as const) {
    const id = (entry: { id: string; date: string }) => (kind === 'stories' ? entry.date : entry.id)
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
  return false
}

export async function updateScrapbook(
  transform: (current: ScrapbookData) => ScrapbookData,
  options: { replace?: boolean } = {},
): Promise<ScrapbookData> {
  await initializeStorage()
  const uploads = new Map<string, string>()
  let state = await readCloudState()
  const original = state.data
  const desired = transform(original)
  for (let attempt = 0; attempt < 3; attempt++) {
    if (attempt && changedElsewhere(original, desired, state.data))
      throw new Error(
        'This same page was changed on another device. Your draft is still here — copy it before refreshing to review the newer version.',
      )
    const next = validateBackup(attempt ? transform(state.data) : desired)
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
