import { expect, test } from '@playwright/test'
import { Buffer } from 'node:buffer'
import { uploadMedia } from '../src/lib/storage'
import { UPLOAD_CHUNK_SIZE } from '../src/lib/validation'

test('binary uploads use three bounded workers, retry identical bytes, and reuse completed files', async () => {
  const originalFetch = globalThis.fetch
  const id = crypto.randomUUID()
  const bytes = new Uint8Array(UPLOAD_CHUNK_SIZE * 3 + 137).fill(42)
  const blob = new Blob([bytes], { type: 'image/jpeg' })
  const attempts = new Map<number, number>()
  const received = new Set<number>()
  let requests = 0
  let active = 0
  let peak = 0
  let complete = false
  let release!: () => void
  const gate = new Promise<void>((resolve) => {
    release = resolve
  })
  const progress: number[] = []
  globalThis.fetch = async (input, init) => {
    requests++
    const path = String(input)
    if (path === '/api/media') return Response.json({ id, chunkSize: UPLOAD_CHUNK_SIZE })
    if (path.endsWith('/complete')) {
      expect(received.size).toBe(4)
      complete = true
      return Response.json({ url: `/api/media/${id}` })
    }
    const index = Number(path.split('/').pop())
    const attempt = (attempts.get(index) ?? 0) + 1
    attempts.set(index, attempt)
    expect(init?.body).toBeInstanceOf(Blob)
    expect(
      Buffer.from(await (init!.body as Blob).arrayBuffer()).equals(
        Buffer.from(bytes.subarray(index * UPLOAD_CHUNK_SIZE, (index + 1) * UPLOAD_CHUNK_SIZE)),
      ),
    ).toBe(true)
    if (index === 0 && attempt === 1)
      return Response.json({ error: 'Temporary network problem' }, { status: 503 })
    active++
    peak = Math.max(peak, active)
    await gate
    active--
    received.add(index)
    return Response.json({ saved: true, index })
  }
  try {
    const upload = uploadMedia(blob, (fraction) => progress.push(fraction))
    await expect.poll(() => active).toBe(3)
    expect(complete).toBe(false)
    release()
    await expect(upload).resolves.toBe(`/api/media/${id}`)
    expect(peak).toBe(3)
    expect(attempts.get(0)).toBe(2)
    expect(progress[0]).toBe(0)
    expect(progress.at(-1)).toBe(1)
    expect(progress).toEqual([...progress].sort((a, b) => a - b))
    const count = requests
    await expect(uploadMedia(blob)).resolves.toBe(`/api/media/${id}`)
    expect(requests).toBe(count)
  } finally {
    release()
    globalThis.fetch = originalFetch
  }
})
