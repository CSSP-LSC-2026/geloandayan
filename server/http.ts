export class HttpError extends Error {
  status: number
  constructor(status: number, message: string) {
    super(message)
    this.status = status
  }
}

export function json(data: unknown, status = 200, headers: HeadersInit = {}): Response {
  return Response.json(data, {
    status,
    headers: {
      'Cache-Control': 'private, no-store',
      'X-Content-Type-Options': 'nosniff',
      ...headers,
    },
  })
}

export async function readBytes(request: Request, limit: number): Promise<Uint8Array> {
  const length = request.headers.get('content-length')
  if (length && Number(length) > limit) throw new HttpError(413, 'That request is too large.')
  if (!request.body) return new Uint8Array()
  const reader = request.body.getReader()
  const chunks: Uint8Array[] = []
  let size = 0
  try {
    while (true) {
      const { done, value } = await reader.read()
      if (done) break
      size += value.byteLength
      if (size > limit) {
        await reader.cancel()
        throw new HttpError(413, 'That request is too large.')
      }
      chunks.push(value)
    }
  } finally {
    reader.releaseLock()
  }
  const result = new Uint8Array(size)
  let offset = 0
  for (const chunk of chunks) {
    result.set(chunk, offset)
    offset += chunk.byteLength
  }
  return result
}

export async function readJson(
  request: Request,
  limit = 2 * 1024 * 1024,
): Promise<Record<string, unknown>> {
  if (!request.headers.get('content-type')?.toLowerCase().startsWith('application/json')) {
    throw new HttpError(415, 'Please send JSON for this request.')
  }
  try {
    const value: unknown = JSON.parse(new TextDecoder().decode(await readBytes(request, limit)))
    if (!value || typeof value !== 'object' || Array.isArray(value))
      throw new Error('Invalid JSON object')
    return value as Record<string, unknown>
  } catch (error) {
    if (error instanceof HttpError) throw error
    throw new HttpError(400, 'That request is not valid JSON.')
  }
}

export function checkOrigin(request: Request): void {
  if (['GET', 'HEAD'].includes(request.method)) return
  const origin = request.headers.get('origin')
  if (
    (origin && origin !== new URL(request.url).origin) ||
    request.headers.get('sec-fetch-site') === 'cross-site' ||
    request.headers.get('x-scrapbook-request') !== '1'
  ) {
    throw new HttpError(403, 'This request must come from your scrapbook website.')
  }
}

export const uuidPattern = '[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}'
export const mediaUrlPattern = new RegExp(`^/api/media/(${uuidPattern})$`, 'i')
