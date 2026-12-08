import { Buffer } from 'node:buffer'
import { MAX_FILE_SIZE, MEDIA_TYPES, UPLOAD_CHUNK_SIZE } from '../src/lib/validation'
import type { Database } from './db'
import { HttpError, json, readBytes, readJson } from './http'

export async function beginUpload(request: Request, db: Database): Promise<Response> {
  const { mime, size } = await readJson(request, 4096)
  if (
    typeof mime !== 'string' ||
    !MEDIA_TYPES.includes(mime as (typeof MEDIA_TYPES)[number]) ||
    typeof size !== 'number' ||
    !Number.isInteger(size) ||
    size < 1 ||
    size > MAX_FILE_SIZE
  ) {
    throw new HttpError(400, 'Choose a supported photo or video up to 50 MB.')
  }
  // Failed, unfinished uploads cannot accumulate forever. Completed files are
  // deliberately retained so deleting a page doesn't break an older backup.
  await db.query(
    "DELETE FROM scrapbook_media WHERE NOT ready AND created_at < now() - interval '24 hours'",
  )
  const id = crypto.randomUUID()
  await db.query('INSERT INTO scrapbook_media (id, mime, byte_length) VALUES ($1, $2, $3)', [
    id,
    mime,
    size,
  ])
  return json({ id, url: `/api/media/${id}`, chunkSize: UPLOAD_CHUNK_SIZE }, 201)
}

export async function uploadChunk(
  request: Request,
  db: Database,
  id: string,
  index: number,
): Promise<Response> {
  if (!Number.isInteger(index) || index < 0 || index >= MAX_FILE_SIZE / UPLOAD_CHUNK_SIZE)
    throw new HttpError(400, 'Invalid upload chunk.')
  if (request.headers.get('content-type')?.split(';')[0] !== 'application/octet-stream')
    throw new HttpError(415, 'Upload chunks must contain binary data.')
  const body = await readBytes(request, UPLOAD_CHUNK_SIZE)
  const checksum = Buffer.from(
    await crypto.subtle.digest('SHA-256', new Uint8Array(body)),
  ).toString('hex')
  const rows = await db.query(
    `
    INSERT INTO scrapbook_media_chunks (media_id, chunk_index, body, checksum)
    SELECT id, $2, decode($3, 'base64'), $4 FROM scrapbook_media
    WHERE id = $1 AND NOT ready AND created_at > now() - interval '24 hours'
      AND $2 * 1048576 < byte_length
      AND $5 = LEAST(1048576, byte_length - $2 * 1048576)
    ON CONFLICT (media_id, chunk_index) DO UPDATE SET checksum = EXCLUDED.checksum
      WHERE scrapbook_media_chunks.checksum = EXCLUDED.checksum
    RETURNING chunk_index`,
    [id, index, Buffer.from(body).toString('base64'), checksum, body.byteLength],
  )
  if (!rows.length)
    throw new HttpError(
      409,
      'This upload has expired, changed, or has an invalid chunk. Please choose the file again.',
    )
  return json({ saved: true, index })
}

export async function finishUpload(db: Database, id: string): Promise<Response> {
  const rows = await db.query(
    `
    UPDATE scrapbook_media AS media SET ready = true
    WHERE media.id = $1 AND (
      media.ready OR (
        (SELECT count(*) FROM scrapbook_media_chunks WHERE media_id = media.id) = (media.byte_length + 1048575) / 1048576
        AND (SELECT COALESCE(sum(octet_length(body)), 0) FROM scrapbook_media_chunks WHERE media_id = media.id) = media.byte_length
      )
    ) RETURNING id`,
    [id],
  )
  if (!rows.length)
    throw new HttpError(409, 'The upload is incomplete. Please try saving the file again.')
  return json({ url: `/api/media/${id}` })
}

export interface ByteRange {
  start: number
  end: number
  partial: boolean
}
export function parseRange(header: string | null, size: number): ByteRange | null {
  if (!header) return { start: 0, end: size - 1, partial: false }
  const match = /^bytes=(\d*)-(\d*)$/.exec(header.trim())
  if (!match || (!match[1] && !match[2])) return null
  let start: number
  let end: number
  if (!match[1]) {
    const suffix = Number(match[2])
    if (!Number.isSafeInteger(suffix) || suffix <= 0) return null
    start = Math.max(0, size - suffix)
    end = size - 1
  } else {
    start = Number(match[1])
    end = match[2] ? Number(match[2]) : size - 1
    if (!Number.isSafeInteger(start) || !Number.isSafeInteger(end) || start >= size || start > end)
      return null
    end = Math.min(end, size - 1)
  }
  return { start, end, partial: true }
}

export async function serveMedia(request: Request, db: Database, id: string): Promise<Response> {
  const [media] = await db.query<{ mime: string; byte_length: number }>(
    'SELECT mime, byte_length FROM scrapbook_media WHERE id = $1 AND ready',
    [id],
  )
  if (!media) throw new HttpError(404, 'This memory’s media could not be found.')
  const range = parseRange(request.headers.get('range'), media.byte_length)
  const headers: Record<string, string> = {
    'Content-Type': media.mime,
    'Accept-Ranges': 'bytes',
    'Cache-Control': 'private, no-store',
    'Content-Disposition': 'inline',
    'X-Content-Type-Options': 'nosniff',
    'Cross-Origin-Resource-Policy': 'same-origin',
  }
  if (!range)
    return new Response(null, {
      status: 416,
      headers: { ...headers, 'Content-Range': `bytes */${media.byte_length}` },
    })
  headers['Content-Length'] = String(range.end - range.start + 1)
  if (range.partial)
    headers['Content-Range'] = `bytes ${range.start}-${range.end}/${media.byte_length}`
  const status = range.partial ? 206 : 200
  if (request.method === 'HEAD') return new Response(null, { status, headers })
  let next = Math.floor(range.start / UPLOAD_CHUNK_SIZE)
  const last = Math.floor(range.end / UPLOAD_CHUNK_SIZE)
  let pending: { chunk_index: number; encoded: string }[] = []
  // Fetch at most four 1 MB chunks at once. A full 50 MB video never has to fit
  // in a single Neon HTTP response or in the edge function's memory.
  const stream = new ReadableStream<Uint8Array>({
    async pull(controller) {
      try {
        if (!pending.length && next <= last) {
          pending = await db.query<{ chunk_index: number; encoded: string }>(
            `
            SELECT chunk_index, encode(body, 'base64') AS encoded FROM scrapbook_media_chunks
            WHERE media_id = $1 AND chunk_index BETWEEN $2 AND $3 ORDER BY chunk_index`,
            [id, next, Math.min(next + 3, last)],
          )
        }
        const chunk = pending.shift()
        if (!chunk || chunk.chunk_index !== next) throw new Error('Media chunk is unavailable')
        const body = Buffer.from(chunk.encoded, 'base64')
        const offset = next * UPLOAD_CHUNK_SIZE
        controller.enqueue(
          new Uint8Array(
            body.subarray(
              Math.max(0, range.start - offset),
              Math.min(body.length, range.end - offset + 1),
            ),
          ),
        )
        next++
        if (next > last) controller.close()
      } catch {
        controller.error(new Error('The video stream was interrupted. Please reload this memory.'))
      }
    },
    cancel() {
      pending = []
    },
  })
  return new Response(stream, { status, headers })
}
