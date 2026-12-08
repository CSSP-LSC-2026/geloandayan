import { Buffer } from 'node:buffer'
import type { Database, Env } from './db'
import { HttpError, json, readJson } from './http'
import { INITIALIZE_SCHEMA } from './schema'

// Public, temporary first-login credential, NOT a permanent application secret.
// A starter session cannot access any pages or media until its password changes.
export const STARTER_PASSWORD = 'GeloAyan-FirstLogin!'
const COOKIE = 'scrapbook_session'
const MAX_AGE = 60 * 60 * 24 * 7
const ITERATIONS = 100000 // Cloudflare Workers' WebCrypto PBKDF2 iteration limit.
const encoder = new TextEncoder()
const AUTH_COLUMNS = 'password_hash, session_secret, password_change_required, version::text'

interface LoginSettings extends Record<string, unknown> {
  password_hash: string
  session_secret: string
  password_change_required: boolean
  version: string
}

function randomSecret(): string {
  return Buffer.from(crypto.getRandomValues(new Uint8Array(32))).toString('base64url')
}

async function derivePassword(password: string, salt: string): Promise<Uint8Array> {
  const key = await crypto.subtle.importKey('raw', encoder.encode(password), 'PBKDF2', false, [
    'deriveBits',
  ])
  return new Uint8Array(
    await crypto.subtle.deriveBits(
      {
        name: 'PBKDF2',
        hash: 'SHA-256',
        salt: Buffer.from(salt, 'base64url'),
        iterations: ITERATIONS,
      },
      key,
      256,
    ),
  )
}

async function hashPassword(password: string): Promise<string> {
  const salt = randomSecret()
  const hash = Buffer.from(await derivePassword(password, salt)).toString('base64url')
  return `pbkdf2-sha256$${ITERATIONS}$${salt}$${hash}`
}

async function passwordMatches(password: string, stored: string): Promise<boolean> {
  const [algorithm, iterations, salt, hash, extra] = stored.split('$')
  if (
    extra !== undefined ||
    algorithm !== 'pbkdf2-sha256' ||
    iterations !== String(ITERATIONS) ||
    !/^[A-Za-z0-9_-]{43}$/.test(salt ?? '') ||
    !/^[A-Za-z0-9_-]{43}$/.test(hash ?? '')
  )
    throw new Error('INVALID_PASSWORD_HASH')
  const actual = await derivePassword(password, salt)
  const expected = Buffer.from(hash, 'base64url')
  let difference = 0
  for (let i = 0; i < actual.length; i++) difference |= actual[i] ^ expected[i]
  return difference === 0
}

export async function loadLoginSettings(db: Database, env: Env): Promise<LoginSettings> {
  let rows: LoginSettings[]
  try {
    rows = await db.query<LoginSettings>(`SELECT ${AUTH_COLUMNS} FROM scrapbook_auth WHERE id = 1`)
  } catch (error) {
    if (!error || typeof error !== 'object' || !('code' in error) || error.code !== '42P01')
      throw error
    // Fresh databases and upgrades are initialized atomically without replacing
    // any existing pages/media. No Neon credentials are sent to the browser.
    await db.query(INITIALIZE_SCHEMA)
    rows = await db.query<LoginSettings>(`SELECT ${AUTH_COLUMNS} FROM scrapbook_auth WHERE id = 1`)
  }
  if (rows[0]) return rows[0]

  // Preserve an existing deployment's shared password when upgrading. It is
  // imported once as a hash; a later redeploy can never reset a chosen password.
  const previous = env.SCRAPBOOK_PASSWORD
  const initialPassword =
    previous && previous.length >= 12 && previous.length <= 1024 ? previous : STARTER_PASSWORD
  const created = await db.query<LoginSettings>(
    `INSERT INTO scrapbook_auth (id, password_hash, session_secret)
     VALUES (1, $1, $2) ON CONFLICT (id) DO NOTHING RETURNING ${AUTH_COLUMNS}`,
    [await hashPassword(initialPassword), randomSecret()],
  )
  // Concurrent first visits must all use the single winning credential/key.
  if (created[0]) return created[0]
  const [existing] = await db.query<LoginSettings>(
    `SELECT ${AUTH_COLUMNS} FROM scrapbook_auth WHERE id = 1`,
  )
  if (!existing) throw new Error('LOGIN_NOT_INITIALIZED')
  return existing
}

async function key(settings: LoginSettings, purpose: 'session' | 'limiter'): Promise<CryptoKey> {
  const secret =
    purpose === 'session'
      ? `${settings.session_secret}:${settings.password_hash}:${settings.version}`
      : settings.session_secret
  return crypto.subtle.importKey(
    'raw',
    encoder.encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign', 'verify'],
  )
}

async function sign(
  value: string,
  settings: LoginSettings,
  purpose: 'session' | 'limiter' = 'session',
): Promise<string> {
  return Buffer.from(
    await crypto.subtle.sign('HMAC', await key(settings, purpose), encoder.encode(value)),
  ).toString('base64url')
}

export async function authenticated(request: Request, settings: LoginSettings): Promise<boolean> {
  const token = request.headers
    .get('cookie')
    ?.split(';')
    .map((s) => s.trim())
    .find((s) => s.startsWith(`${COOKIE}=`))
    ?.slice(COOKIE.length + 1)
  if (!token || token.length > 300) return false
  const [expires, nonce, signature, extra] = token.split('.')
  if (
    extra !== undefined ||
    !/^\d+$/.test(expires ?? '') ||
    !/^[a-f0-9-]{36}$/.test(nonce ?? '') ||
    !/^[A-Za-z0-9_-]{43}$/.test(signature ?? '')
  )
    return false
  const seconds = Math.floor(Date.now() / 1000)
  if (Number(expires) <= seconds || Number(expires) > seconds + MAX_AGE) return false
  return crypto.subtle.verify(
    'HMAC',
    await key(settings, 'session'),
    Buffer.from(signature, 'base64url'),
    encoder.encode(`${expires}.${nonce}`),
  )
}

function cookie(request: Request, value: string, age: number): string {
  return `${COOKIE}=${value}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${age}${new URL(request.url).protocol === 'https:' ? '; Secure' : ''}`
}

export function sessionState(signedIn: boolean, settings: LoginSettings) {
  return {
    authenticated: signedIn,
    storage: 'neon',
    passwordChangeRequired: signedIn && settings.password_change_required,
  }
}

async function signedInResponse(request: Request, settings: LoginSettings): Promise<Response> {
  const payload = `${Math.floor(Date.now() / 1000) + MAX_AGE}.${crypto.randomUUID()}`
  return json(sessionState(true, settings), 200, {
    'Set-Cookie': cookie(request, `${payload}.${await sign(payload, settings)}`, MAX_AGE),
  })
}

async function limitAttempts(
  request: Request,
  settings: LoginSettings,
  db: Database,
): Promise<{ identity: string; limited?: Response }> {
  // Store an HMAC of Cloudflare's trusted client IP, never a raw IP or password.
  const identity = await sign(
    `login:${request.headers.get('cf-connecting-ip') || 'local'}`,
    settings,
    'limiter',
  )
  const [attempt] = await db.query<{ attempts: number }>(
    `INSERT INTO scrapbook_login_attempts (identity, attempts, window_started)
     VALUES ($1, 1, now())
     ON CONFLICT (identity) DO UPDATE SET
       attempts = CASE WHEN scrapbook_login_attempts.window_started < now() - interval '15 minutes' THEN 1 ELSE scrapbook_login_attempts.attempts + 1 END,
       window_started = CASE WHEN scrapbook_login_attempts.window_started < now() - interval '15 minutes' THEN now() ELSE scrapbook_login_attempts.window_started END
     RETURNING attempts`,
    [identity],
  )
  return {
    identity,
    ...(attempt.attempts > 10
      ? {
          limited: json(
            { error: 'Too many tries. Please wait 15 minutes before trying again.' },
            429,
            { 'Retry-After': '900' },
          ),
        }
      : {}),
  }
}

export async function login(
  request: Request,
  settings: LoginSettings,
  db: Database,
): Promise<Response> {
  const input = await readJson(request, 4096)
  if (typeof input.password !== 'string' || input.password.length > 1024)
    throw new HttpError(400, 'Please enter your scrapbook password.')
  const { identity, limited } = await limitAttempts(request, settings, db)
  if (limited) return limited
  if (!(await passwordMatches(input.password, settings.password_hash)))
    throw new HttpError(401, 'That password doesn’t look right. Try again?')
  await db.query('DELETE FROM scrapbook_login_attempts WHERE identity = $1', [identity])
  return signedInResponse(request, settings)
}

export async function changePassword(
  request: Request,
  settings: LoginSettings,
  db: Database,
): Promise<Response> {
  const input = await readJson(request, 8192)
  if (
    typeof input.newPassword !== 'string' ||
    input.newPassword.trim().length < 12 ||
    input.newPassword.length > 1024
  )
    throw new HttpError(400, 'Choose a new password with at least 12 characters (up to 1,024).')
  if (input.newPassword === STARTER_PASSWORD)
    throw new HttpError(
      400,
      'Choose your own private password, not the temporary starter password.',
    )
  const { identity, limited } = await limitAttempts(request, settings, db)
  if (limited) return limited
  if (!settings.password_change_required) {
    if (typeof input.currentPassword !== 'string' || input.currentPassword.length > 1024)
      throw new HttpError(400, 'Please enter your current scrapbook password.')
    if (!(await passwordMatches(input.currentPassword, settings.password_hash)))
      throw new HttpError(400, 'Your current password doesn’t look right. Try again?')
  }
  if (await passwordMatches(input.newPassword, settings.password_hash))
    throw new HttpError(400, 'Choose a different password from the one you just used.')
  const passwordHash = await hashPassword(input.newPassword)
  await db.query('DELETE FROM scrapbook_login_attempts WHERE identity = $1', [identity])
  const [updated] = await db.query<LoginSettings>(
    `UPDATE scrapbook_auth SET password_hash = $1, password_change_required = false,
       version = version + 1, updated_at = now()
     WHERE id = 1 AND version = $2::bigint RETURNING ${AUTH_COLUMNS}`,
    [passwordHash, settings.version],
  )
  if (!updated)
    throw new HttpError(
      401,
      'The password changed on another device. Sign in with the new password.',
    )
  // The new hash/version invalidates all previous cookies, including setup-only
  // cookies. Only this response receives a fresh full-access session.
  return signedInResponse(request, updated)
}

export function logout(request: Request): Response {
  return json({ authenticated: false, storage: 'neon', passwordChangeRequired: false }, 200, {
    'Set-Cookie': cookie(request, '', 0),
  })
}
