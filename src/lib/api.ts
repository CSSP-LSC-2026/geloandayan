let initialization: Promise<void> | undefined

const CLOUD_SETUP_MESSAGE =
  'Neon cloud storage is not available. Run the Cloudflare Pages Functions, configure the server secrets, and apply the Neon migration. Memories are never saved in this browser.'

export class ApiError extends Error {
  status: number
  constructor(status: number, message: string) {
    super(message)
    this.status = status
  }
}

export async function apiRequest(path: string, init: RequestInit = {}): Promise<Response> {
  let response: Response
  try {
    response = await fetch(path, {
      ...init,
      credentials: 'same-origin',
      cache: 'no-store',
      signal: init.signal ?? AbortSignal.timeout(45000),
      headers: {
        ...(init.body && typeof init.body === 'string'
          ? { 'Content-Type': 'application/json' }
          : {}),
        'X-Scrapbook-Request': '1',
        ...init.headers,
      },
    })
  } catch {
    throw new ApiError(
      0,
      'We couldn’t reach cloud storage. Your draft is still here. Check your connection and try again.',
    )
  }
  if (!response.ok) {
    const body = (await response.json().catch(() => null)) as { error?: string } | null
    const message =
      (typeof body?.error === 'string' && body.error) ||
      (path === '/api/session'
        ? CLOUD_SETUP_MESSAGE
        : 'The cloud storage request couldn’t be completed. Please try again.')
    if (response.status === 401 && path !== '/api/session')
      window.dispatchEvent(new Event('scrapbook:locked'))
    throw new ApiError(response.status, message)
  }
  return response
}

// All environments use the same cloud API. A missing Functions runtime, HTML
// fallback, or invalid session response is a setup error, never a local database.
export function initializeStorage(): Promise<void> {
  if (!initialization) {
    initialization = (async () => {
      const response = await apiRequest('/api/session')
      if (!response.headers.get('content-type')?.includes('application/json'))
        throw new ApiError(503, CLOUD_SETUP_MESSAGE)
      const session: unknown = await response.json().catch(() => null)
      if (
        !session ||
        typeof session !== 'object' ||
        !('storage' in session) ||
        session.storage !== 'neon' ||
        !('authenticated' in session) ||
        typeof session.authenticated !== 'boolean'
      )
        throw new ApiError(
          503,
          'The Neon cloud storage configuration is invalid. Check the Pages Functions setup and reload.',
        )
    })().catch((error) => {
      initialization = undefined
      throw error
    })
  }
  return initialization
}

export async function unlockScrapbook(password: string): Promise<void> {
  await apiRequest('/api/session', { method: 'POST', body: JSON.stringify({ password }) })
}

export async function lockScrapbook(): Promise<void> {
  await apiRequest('/api/session', { method: 'DELETE' })
}
