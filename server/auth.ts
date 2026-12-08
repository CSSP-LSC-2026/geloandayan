import { Buffer } from 'node:buffer'
import type { Database, Env } from './db'
import { HttpError, json, readJson } from './http'

const COOKIE = 'scrapbook_session'
const MAX_AGE = 60 * 60 * 24 * 7
const encoder = new TextEncoder()

async function key(env: Env): Promise<CryptoKey> {
  // Changing either secret revokes existing sessions, including when the password changes.
  return crypto.subtle.importKey(
    'raw',
    encoder.encode(`${env.SESSION_SECRET}:${env.SCRAPBOOK_PASSWORD}`),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign', 'verify'],
  )
}

async function sign(value: string, env: Env): Promise<string> {
  return Buffer.from(
    await crypto.subtle.sign('HMAC', await key(env), encoder.encode(value)),
  ).toString('base64url')
}

export async function authenticated(request: Request, env: Env): Promise<boolean> {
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
    await key(env),
    Buffer.from(signature, 'base64url'),
    encoder.encode(`${expires}.${nonce}`),
  )
}

function cookie(request: Request, value: string, age: number): string {
  return `${COOKIE}=${value}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${age}${new URL(request.url).protocol === 'https:' ? '; Secure' : ''}`
}

export async function login(request: Request, env: Env, db: Database): Promise<Response> {
  const input = await readJson(request, 4096)
  if (typeof input.password !== 'string' || input.password.length > 1024)
    throw new HttpError(400, 'Please enter your scrapbook password.')
  // Store an HMAC of Cloudflare's trusted client IP, never a raw IP or a password.
  const identity = await sign(`login:${request.headers.get('cf-connecting-ip') || 'local'}`, env)
  const [attempt] = await db.query<{ attempts: number }>(
    `
    INSERT INTO scrapbook_login_attempts (identity, attempts, window_started)
    VALUES ($1, 1, now())
    ON CONFLICT (identity) DO UPDATE SET
      attempts = CASE WHEN scrapbook_login_attempts.window_started < now() - interval '15 minutes' THEN 1 ELSE scrapbook_login_attempts.attempts + 1 END,
      window_started = CASE WHEN scrapbook_login_attempts.window_started < now() - interval '15 minutes' THEN now() ELSE scrapbook_login_attempts.window_started END
    RETURNING attempts`,
    [identity],
  )
  if (attempt.attempts > 10)
    return json({ error: 'Too many tries. Please wait 15 minutes before trying again.' }, 429, {
      'Retry-After': '900',
    })
  const candidate = await sign('password-check', { ...env, SCRAPBOOK_PASSWORD: input.password })
  const valid = await crypto.subtle.verify(
    'HMAC',
    await key(env),
    Buffer.from(candidate, 'base64url'),
    encoder.encode('password-check'),
  )
  if (!valid) throw new HttpError(401, 'That password doesn’t look right. Try again?')
  await db.query('DELETE FROM scrapbook_login_attempts WHERE identity = $1', [identity])
  const payload = `${Math.floor(Date.now() / 1000) + MAX_AGE}.${crypto.randomUUID()}`
  const token = `${payload}.${await sign(payload, env)}`
  return json({ authenticated: true, storage: 'neon' }, 200, {
    'Set-Cookie': cookie(request, token, MAX_AGE),
  })
}

export function logout(request: Request): Response {
  return json({ authenticated: false, storage: 'neon' }, 200, {
    'Set-Cookie': cookie(request, '', 0),
  })
}
