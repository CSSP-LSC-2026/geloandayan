import assert from 'node:assert/strict'
import { after, before, beforeEach, test } from 'node:test'
import { readFile, readdir } from 'node:fs/promises'
import { PGlite } from '@electric-sql/pglite'
import { handleApi } from '../../server/app'
import { STARTER_PASSWORD } from '../../server/auth'
import type { Database, Env } from '../../server/db'
import { INITIALIZE_SCHEMA } from '../../server/schema'
import { exampleScrapbook } from '../fixtures/scrapbook'

const env: Env = { DATABASE_URL: 'postgresql://test@local.invalid/scrapbook' }
const PASSWORD = 'our-new-test-password-only'
const origin = 'https://scrapbook.test'
let pg: PGlite
let db: Database
const blank = () => ({ version: 2, memories: [], stories: [] })
const transport = (database: PGlite): Database => ({
  query: async <T extends Record<string, unknown>>(text: string, params: unknown[] = []) =>
    (await database.query<T>(text, params)).rows,
})
function request(
  path: string,
  method = 'GET',
  body?: unknown,
  cookie = '',
  headers: Record<string, string> = {},
): Request {
  return new Request(origin + path, {
    method,
    headers: {
      'Content-Type': 'application/json',
      'X-Scrapbook-Request': '1',
      Origin: origin,
      Cookie: cookie,
      ...headers,
    },
    ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
  })
}
const api = (req: Request) => handleApi(req, env, () => db)
const cookieOf = (response: Response) => response.headers.get('set-cookie')!.split(';')[0]
async function starter(): Promise<string> {
  const response = await api(request('/api/session', 'POST', { password: STARTER_PASSWORD }))
  assert.equal(response.status, 200)
  assert.deepEqual(await response.json(), {
    storage: 'neon',
    authenticated: true,
    passwordChangeRequired: true,
  })
  return cookieOf(response)
}
async function finishSetup(): Promise<string> {
  const response = await api(
    request('/api/password', 'POST', { newPassword: PASSWORD }, await starter()),
  )
  assert.equal(response.status, 200)
  return cookieOf(response)
}
before(async () => {
  pg = new PGlite()
  const migrations = new URL('../../migrations/', import.meta.url)
  for (const name of (await readdir(migrations)).filter((name) => name.endsWith('.sql')).sort())
    await pg.exec(await readFile(new URL(name, migrations), 'utf8'))
  db = transport(pg)
})
after(async () => {
  await pg.close()
})
beforeEach(async () => {
  await pg.exec(
    `TRUNCATE scrapbook_auth; TRUNCATE scrapbook_login_attempts; TRUNCATE scrapbook_media CASCADE;
     UPDATE scrapbook_state SET revision = 0, document = '{"version":2,"memories":[],"stories":[]}' WHERE id = 1;`,
  )
})

test('DATABASE_URL alone bootstraps a fresh database atomically without creating sample pages', async () => {
  const fresh = new PGlite()
  const database = transport(fresh)
  try {
    const response = await handleApi(request('/api/session'), env, () => database)
    assert.equal(response.status, 200)
    assert.deepEqual(await response.json(), {
      storage: 'neon',
      authenticated: false,
      passwordChangeRequired: false,
    })
    const [state] = await database.query<{ document: unknown; revision: string }>(
      'SELECT document, revision::text FROM scrapbook_state',
    )
    assert.deepEqual(state, { document: blank(), revision: '0' })
    const credentials = await database.query<{ password_hash: string; session_secret: string }>(
      'SELECT password_hash, session_secret FROM scrapbook_auth',
    )
    assert.equal(credentials.length, 1)
    assert.match(credentials[0].password_hash, /^pbkdf2-sha256\$100000\$/)
    assert.ok(!credentials[0].password_hash.includes(STARTER_PASSWORD))
    assert.match(credentials[0].session_secret, /^[A-Za-z0-9_-]{43}$/)
    const migrations = await database.query<{ name: string }>(
      'SELECT name FROM scrapbook_migrations ORDER BY name',
    )
    assert.deepEqual(
      migrations.map((row) => row.name),
      ['001_initial.sql', '002_website_login.sql'],
    )

    // Running setup again must not reset a password, session key, or saved data.
    await database.query('UPDATE scrapbook_state SET document = $1::jsonb, revision = 9', [
      JSON.stringify(exampleScrapbook()),
    ])
    await database.query(INITIALIZE_SCHEMA)
    assert.equal((await handleApi(request('/api/session'), env, () => database)).status, 200)
    const [after] = await database.query<{ document: unknown; revision: string }>(
      'SELECT document, revision::text FROM scrapbook_state',
    )
    assert.equal(after.revision, '9')
    assert.deepEqual(after.document, exampleScrapbook())
    assert.deepEqual(
      await database.query('SELECT password_hash, session_secret FROM scrapbook_auth'),
      credentials,
    )
  } finally {
    await fresh.close()
  }
})

test('automatic setup and the tracked SQL migrations define the same tables and constraints', async () => {
  const fresh = new PGlite()
  const database = transport(fresh)
  try {
    await database.query(INITIALIZE_SCHEMA)
    const columns = `SELECT table_name, column_name, data_type, is_nullable, column_default
      FROM information_schema.columns WHERE table_schema = 'public'
      AND table_name LIKE 'scrapbook_%' AND table_name <> 'scrapbook_migrations'
      ORDER BY table_name, ordinal_position`
    assert.deepEqual(await database.query(columns), await db.query(columns))
    const constraints = `SELECT relname, conname, pg_get_constraintdef(c.oid) AS definition
      FROM pg_constraint c JOIN pg_class t ON t.oid = c.conrelid
      WHERE relname LIKE 'scrapbook_%' AND relname <> 'scrapbook_migrations'
      ORDER BY relname, conname`
    assert.deepEqual(await database.query(constraints), await db.query(constraints))
  } finally {
    await fresh.close()
  }
})

test('a starter session cannot read or mutate pages or any media before choosing a private password', async () => {
  const cookie = await starter()
  const id = crypto.randomUUID()
  for (const [path, method, body] of [
    ['/api/scrapbook', 'GET', undefined],
    ['/api/scrapbook', 'PUT', { revision: '0', data: blank() }],
    [`/api/media/${id}`, 'GET', undefined],
    [`/api/media/${id}`, 'HEAD', undefined],
    ['/api/media', 'POST', { size: 3, mime: 'image/png' }],
    [`/api/media/${id}/chunks/0`, 'PUT', {}],
    [`/api/media/${id}/complete`, 'POST', undefined],
  ] as const) {
    const response = await api(request(path, method, body, cookie))
    assert.equal(response.status, 403, path)
    assert.equal(((await response.json()) as { code: string }).code, 'PASSWORD_CHANGE_REQUIRED')
  }
  const session = await api(request('/api/session', 'GET', undefined, cookie))
  assert.equal(
    ((await session.json()) as { passwordChangeRequired: boolean }).passwordChangeRequired,
    true,
  )
})

test('first password setup persists only a salted hash, revokes the starter, and never returns secrets', async () => {
  const setupCookie = await starter()
  const response = await api(
    request('/api/password', 'POST', { newPassword: PASSWORD }, setupCookie),
  )
  assert.equal(response.status, 200)
  const json = await response.text()
  assert.deepEqual(JSON.parse(json), {
    storage: 'neon',
    authenticated: true,
    passwordChangeRequired: false,
  })
  assert.doesNotMatch(json, /password_hash|session_secret|postgresql|pbkdf2/)
  assert.ok(!json.includes(PASSWORD))
  const [credentials] = await db.query<{
    password_hash: string
    password_change_required: boolean
    version: string
  }>('SELECT password_hash, password_change_required, version::text FROM scrapbook_auth')
  assert.ok(!credentials.password_hash.includes(PASSWORD))
  assert.equal(credentials.password_change_required, false)
  assert.equal(credentials.version, '2')
  assert.equal((await api(request('/api/scrapbook', 'GET', undefined, setupCookie))).status, 401)
  assert.equal(
    (await api(request('/api/scrapbook', 'GET', undefined, cookieOf(response)))).status,
    200,
  )
  assert.equal(
    (await api(request('/api/session', 'POST', { password: STARTER_PASSWORD }))).status,
    401,
  )
  const login = await api(request('/api/session', 'POST', { password: PASSWORD }))
  assert.equal(login.status, 200)
  assert.equal(
    ((await login.json()) as { passwordChangeRequired: boolean }).passwordChangeRequired,
    false,
  )
})

test('password setup rejects short, blank, reused, starter, missing, and oversized passwords', async () => {
  const cookie = await starter()
  for (const newPassword of [
    undefined,
    123,
    '',
    'too-short',
    ' '.repeat(12),
    STARTER_PASSWORD,
    'x'.repeat(1025),
  ]) {
    assert.equal((await api(request('/api/password', 'POST', { newPassword }, cookie))).status, 400)
  }
  const chosen = await api(request('/api/password', 'POST', { newPassword: PASSWORD }, cookie))
  assert.equal(chosen.status, 200)
  const currentCookie = cookieOf(chosen)
  assert.equal(
    (
      await api(
        request(
          '/api/password',
          'POST',
          {
            currentPassword: PASSWORD,
            newPassword: PASSWORD,
          },
          currentCookie,
        ),
      )
    ).status,
    400,
  )
  assert.equal((await api(request('/api/scrapbook', 'GET', undefined, currentCookie))).status, 200)
})

test('later changes require the current password and invalidate old sessions on every device', async () => {
  const first = await finishSetup()
  const other = await api(request('/api/session', 'POST', { password: PASSWORD }))
  assert.equal(other.status, 200)
  const data = exampleScrapbook()
  await db.query('UPDATE scrapbook_state SET document = $1::jsonb, revision = 5', [
    JSON.stringify(data),
  ])
  for (const currentPassword of [undefined, 'not-the-current-password']) {
    assert.equal(
      (
        await api(
          request(
            '/api/password',
            'POST',
            { currentPassword, newPassword: 'our-next-test-password' },
            first,
          ),
        )
      ).status,
      400,
    )
    assert.equal((await api(request('/api/scrapbook', 'GET', undefined, first))).status, 200)
  }
  const changed = await api(
    request(
      '/api/password',
      'POST',
      {
        currentPassword: PASSWORD,
        newPassword: 'our-next-test-password',
      },
      first,
    ),
  )
  assert.equal(changed.status, 200)
  assert.equal((await api(request('/api/scrapbook', 'GET', undefined, first))).status, 401)
  assert.equal(
    (await api(request('/api/scrapbook', 'GET', undefined, cookieOf(other)))).status,
    401,
  )
  const read = await api(request('/api/scrapbook', 'GET', undefined, cookieOf(changed)))
  assert.equal(read.status, 200)
  assert.deepEqual(await read.json(), { revision: '5', data })
  assert.equal((await api(request('/api/session', 'POST', { password: PASSWORD }))).status, 401)
  assert.equal(
    (await api(request('/api/session', 'POST', { password: 'our-next-test-password' }))).status,
    200,
  )
})

test('concurrent starter logins share one key and only one first-password claim wins', async () => {
  const [a, b] = await Promise.all([starter(), starter()])
  const rows = await db.query('SELECT id FROM scrapbook_auth')
  assert.equal(rows.length, 1)
  const choices = ['first-device-password', 'second-device-password']
  const responses = await Promise.all(
    [a, b].map((cookie, i) =>
      api(request('/api/password', 'POST', { newPassword: choices[i] }, cookie)),
    ),
  )
  assert.deepEqual(responses.map((response) => response.status).sort(), [200, 401])
  const winner = responses.findIndex((response) => response.status === 200)
  assert.equal(
    (await api(request('/api/session', 'POST', { password: choices[winner] }))).status,
    200,
  )
  assert.equal(
    (await api(request('/api/session', 'POST', { password: choices[1 - winner] }))).status,
    401,
  )
  assert.equal((await api(request('/api/scrapbook', 'GET', undefined, a))).status, 401)
  assert.equal((await api(request('/api/scrapbook', 'GET', undefined, b))).status, 401)
})

test('password changes need a valid session and reject cross-site or missing-header writes', async () => {
  assert.equal((await api(request('/api/password', 'POST', { newPassword: PASSWORD }))).status, 401)
  const cookie = await starter()
  for (const headers of [
    { Origin: 'https://foreign.test' },
    { 'Sec-Fetch-Site': 'cross-site' },
    { 'X-Scrapbook-Request': '' },
  ]) {
    assert.equal(
      (await api(request('/api/password', 'POST', { newPassword: PASSWORD }, cookie, headers)))
        .status,
      403,
    )
  }
  assert.equal((await api(request('/api/password', 'GET', undefined, cookie))).status, 405)
})

test('current-password verification is rate-limited without logging the raw IP', async () => {
  const cookie = await finishSetup()
  for (let attempt = 0; attempt < 10; attempt++) {
    assert.equal(
      (
        await api(
          request(
            '/api/password',
            'POST',
            {
              currentPassword: 'wrong-password',
              newPassword: 'our-next-test-password',
            },
            cookie,
            { 'CF-Connecting-IP': '192.0.2.2' },
          ),
        )
      ).status,
      400,
    )
  }
  const blocked = await api(
    request(
      '/api/password',
      'POST',
      {
        currentPassword: PASSWORD,
        newPassword: 'our-next-test-password',
      },
      cookie,
      { 'CF-Connecting-IP': '192.0.2.2' },
    ),
  )
  assert.equal(blocked.status, 429)
  assert.equal(blocked.headers.get('retry-after'), '900')
  assert.ok(
    !JSON.stringify(await db.query('SELECT * FROM scrapbook_login_attempts')).includes('192.0.2.2'),
  )
})

test('an upgrade preserves existing pages and imports a legacy password once, without needing it later', async () => {
  const legacy = new PGlite()
  const database = transport(legacy)
  const legacyEnv = { ...env, SCRAPBOOK_PASSWORD: 'legacy-environment-password' }
  const upgradedApi = (req: Request, settings: Env = legacyEnv) =>
    handleApi(req, settings, () => database)
  try {
    await legacy.exec(
      await readFile(new URL('../../migrations/001_initial.sql', import.meta.url), 'utf8'),
    )
    await database.query('UPDATE scrapbook_state SET document = $1::jsonb, revision = 17', [
      JSON.stringify(exampleScrapbook()),
    ])
    const start = await upgradedApi(request('/api/session', 'POST', { password: STARTER_PASSWORD }))
    assert.equal(start.status, 401)
    const login = await upgradedApi(
      request('/api/session', 'POST', { password: legacyEnv.SCRAPBOOK_PASSWORD }),
    )
    assert.equal(login.status, 200)
    assert.equal(
      ((await login.json()) as { passwordChangeRequired: boolean }).passwordChangeRequired,
      true,
    )
    const chosen = await upgradedApi(
      request('/api/password', 'POST', { newPassword: PASSWORD }, cookieOf(login)),
    )
    assert.equal(chosen.status, 200)
    const read = await upgradedApi(
      request('/api/scrapbook', 'GET', undefined, cookieOf(chosen)),
      env,
    )
    assert.equal(read.status, 200)
    assert.deepEqual(await read.json(), { revision: '17', data: exampleScrapbook() })
    assert.equal(
      (
        await upgradedApi(request('/api/session', 'POST', { password: PASSWORD }), {
          ...env,
          SCRAPBOOK_PASSWORD: 'a-different-legacy-value',
        })
      ).status,
      200,
    )
    assert.equal(
      (
        await upgradedApi(
          request('/api/session', 'POST', {
            password: legacyEnv.SCRAPBOOK_PASSWORD,
          }),
        )
      ).status,
      401,
    )
  } finally {
    await legacy.close()
  }
})

test('database bootstrap failures fail closed and do not leak credentials or private SQL', async () => {
  const broken: Database = {
    query: async () => {
      throw Object.assign(new Error('private database password and SQL'), { code: '42501' })
    },
  }
  const response = await handleApi(request('/api/session'), env, () => broken)
  assert.equal(response.status, 503)
  const body = await response.text()
  assert.doesNotMatch(body, /private database|SQL|password_hash|session_secret/)
  assert.match(body, /temporarily unavailable/)
})
