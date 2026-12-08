let initialization: Promise<void> | undefined

const CLOUD_SETUP_MESSAGE =
  'Neon cloud storage is not available. Run the Cloudflare Pages Functions and configure the DATABASE_URL server secret. Memories are never saved in this browser.'

export interface SessionState {
  storage: 'neon'
  authenticated: boolean
  passwordChangeRequired: boolean
}

export class ApiError extends Error {
  status: number
  code?: string
  constructor(status: number, message: string, code?: string) {
    super(message)
    this.status = status
    this.code = code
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
      path === '/api/password'
        ? 'We couldn’t confirm your password change. Keep both passwords and check your connection. If you need to sign in again, try the new one first. Your saved pages are unchanged.'
        : 'We couldn’t reach cloud storage. Your draft is still here. Check your connection and try again.',
    )
  }
  if (!response.ok) {
    const body = (await response.json().catch(() => null)) as {
      error?: string
      code?: string
    } | null
    const message =
      (typeof body?.error === 'string' && body.error) ||
      (path === '/api/session'
        ? CLOUD_SETUP_MESSAGE
        : 'The cloud storage request couldn’t be completed. Please try again.')
    const code = typeof body?.code === 'string' ? body.code : undefined
    if (path !== '/api/session' && (response.status === 401 || code === 'PASSWORD_CHANGE_REQUIRED'))
      window.dispatchEvent(
        new CustomEvent('scrapbook:locked', {
          detail: { passwordChangeRequired: code === 'PASSWORD_CHANGE_REQUIRED' },
        }),
      )
    throw new ApiError(response.status, message, code)
  }
  return response
}

async function sessionResponse(response: Response): Promise<SessionState> {
  if (!response.headers.get('content-type')?.includes('application/json'))
    throw new ApiError(503, CLOUD_SETUP_MESSAGE)
  const session: unknown = await response.json().catch(() => null)
  if (
    !session ||
    typeof session !== 'object' ||
    !('storage' in session) ||
    session.storage !== 'neon' ||
    !('authenticated' in session) ||
    typeof session.authenticated !== 'boolean' ||
    !('passwordChangeRequired' in session) ||
    typeof session.passwordChangeRequired !== 'boolean' ||
    (session.passwordChangeRequired && !session.authenticated)
  )
    throw new ApiError(
      503,
      'The Neon cloud storage configuration is invalid. Check the Pages Functions setup and reload.',
    )
  return session as SessionState
}

// All environments use the same cloud API. A missing Functions runtime, HTML
// fallback, or invalid session response is a setup error, never a local database.
export function initializeStorage(): Promise<void> {
  if (!initialization) {
    initialization = readSession()
      .then(() => undefined)
      .catch((error) => {
        initialization = undefined
        throw error
      })
  }
  return initialization
}

export async function readSession(): Promise<SessionState> {
  return sessionResponse(await apiRequest('/api/session'))
}

export async function unlockScrapbook(password: string): Promise<SessionState> {
  const session = await sessionResponse(
    await apiRequest('/api/session', { method: 'POST', body: JSON.stringify({ password }) }),
  )
  if (!session.authenticated)
    throw new ApiError(401, 'Your login could not be confirmed. Please try again.')
  return session
}

export async function changeScrapbookPassword(
  newPassword: string,
  currentPassword?: string,
): Promise<void> {
  const session = await sessionResponse(
    await apiRequest('/api/password', {
      method: 'POST',
      body: JSON.stringify({ currentPassword, newPassword }),
    }),
  )
  if (!session.authenticated || session.passwordChangeRequired)
    throw new ApiError(503, 'Your password change could not be confirmed. Please sign in again.')
}

export async function lockScrapbook(): Promise<void> {
  await apiRequest('/api/session', { method: 'DELETE' })
}
