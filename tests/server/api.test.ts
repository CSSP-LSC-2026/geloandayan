import assert from 'node:assert/strict'
import { before, after, beforeEach, test } from 'node:test'
import { readFile, readdir } from 'node:fs/promises'
import { PGlite } from '@electric-sql/pglite'
import { handleApi } from '../../server/app'
import { STARTER_PASSWORD } from '../../server/auth'
import type { Database, Env } from '../../server/db'
import { parseRange } from '../../server/media'
import { SEED_MEMORIES, SEED_STORIES } from '../fixtures/scrapbook'
import { emptyProfile } from '../../src/lib/profiles'
import type { ScrapbookData } from '../../src/types'
import { UPLOAD_CHUNK_SIZE } from '../../src/lib/validation'

// Deliberately fake, test-only credentials. No external database is contacted.
const env: Env = {
  DATABASE_URL: 'postgresql://test@local.invalid/scrapbook',
}
const PASSWORD = 'test-only-scrapbook-password'
let pg: PGlite
let db: Database
let cookie: string
const origin = 'https://scrapbook.test'
function request(
  path: string,
  method = 'GET',
  body?: unknown,
  authenticated = true,
  extra: Record<string, string> = {},
) {
  return new Request(origin + path, {
    method,
    headers: {
      'Content-Type': 'application/json',
      Origin: origin,
      'X-Scrapbook-Request': '1',
      ...(authenticated ? { Cookie: cookie } : {}),
      ...extra,
    },
    ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
  })
}
const api = (req: Request) => handleApi(req, env, () => db)
const blank = () => ({ version: 2, memories: [], stories: [] })
before(async () => {
  pg = new PGlite()
  const migrations = new URL('../../migrations/', import.meta.url)
  for (const name of (await readdir(migrations)).filter((name) => name.endsWith('.sql')).sort())
    await pg.exec(await readFile(new URL(name, migrations), 'utf8'))
  db = {
    query: async <T extends Record<string, unknown>>(text: string, params: unknown[] = []) =>
      (await pg.query<T>(text, params)).rows,
  }
})
after(async () => {
  await pg.close()
})
beforeEach(async () => {
  await pg.exec(
    'TRUNCATE scrapbook_media CASCADE; TRUNCATE scrapbook_login_attempts; TRUNCATE scrapbook_auth; UPDATE scrapbook_state SET revision = 0, document = \'{"version":2,"memories":[],"stories":[]}\' WHERE id = 1;',
  )
  const setup = await api(request('/api/session', 'POST', { password: STARTER_PASSWORD }, false))
  assert.equal(setup.status, 200)
  cookie = setup.headers.get('set-cookie')!.split(';')[0]
  const changed = await api(request('/api/password', 'POST', { newPassword: PASSWORD }))
  assert.equal(changed.status, 200)
  cookie = changed.headers.get('set-cookie')!.split(';')[0]
})

test('session cookies are private, signed, secure and revoked by a website password change', async () => {
  const response = await api(request('/api/session', 'POST', { password: PASSWORD }, false))
  const header = response.headers.get('set-cookie')!
  for (const expected of ['HttpOnly', 'Secure', 'SameSite=Strict', 'Path=/', 'Max-Age=604800'])
    assert.ok(header.includes(expected))
  assert.equal(
    ((await (await api(request('/api/session'))).json()) as { authenticated: boolean })
      .authenticated,
    true,
  )
  const tampered = await api(
    request('/api/scrapbook', 'GET', undefined, false, { Cookie: cookie + 'x' }),
  )
  assert.equal(tampered.status, 401)
  const changed = await api(
    request('/api/password', 'POST', {
      currentPassword: PASSWORD,
      newPassword: 'a-different-test-password',
    }),
  )
  assert.equal(changed.status, 200)
  assert.equal((await api(request('/api/scrapbook'))).status, 401)
  const logout = await api(request('/api/session', 'DELETE'))
  assert.match(logout.headers.get('set-cookie')!, /Max-Age=0/)
})

test('pages and all media routes require authentication', async () => {
  const id = crypto.randomUUID()
  for (const [path, method, body] of [
    ['/api/scrapbook', 'GET', undefined],
    ['/api/scrapbook', 'PUT', { revision: '0', data: blank() }],
    [`/api/media/${id}`, 'GET', undefined],
    [`/api/media/${id}`, 'HEAD', undefined],
    ['/api/media', 'POST', { size: 3, mime: 'image/png' }],
    [`/api/media/${id}/complete`, 'POST', undefined],
  ] as const)
    assert.equal((await api(request(path, method, body, false))).status, 401, path)
})

test('mutating endpoints reject foreign origins and missing CSRF headers', async () => {
  assert.equal(
    (
      await api(
        request('/api/session', 'POST', { password: PASSWORD }, false, {
          Origin: 'https://other.test',
        }),
      )
    ).status,
    403,
  )
  assert.equal(
    (
      await api(
        request('/api/scrapbook', 'PUT', { revision: '0', data: blank() }, true, {
          'X-Scrapbook-Request': '',
        }),
      )
    ).status,
    403,
  )
  assert.equal(
    (
      await api(
        request('/api/session', 'DELETE', undefined, true, { 'Sec-Fetch-Site': 'cross-site' }),
      )
    ).status,
    403,
  )
})

test('incorrect passwords are rate-limited in the database, with no raw IP stored', async () => {
  for (let i = 0; i < 10; i++)
    assert.equal(
      (
        await api(
          request('/api/session', 'POST', { password: 'wrong-password' }, false, {
            'CF-Connecting-IP': '192.0.2.1',
          }),
        )
      ).status,
      401,
    )
  const limited = await api(
    request('/api/session', 'POST', { password: PASSWORD }, false, {
      'CF-Connecting-IP': '192.0.2.1',
    }),
  )
  assert.equal(limited.status, 429)
  assert.equal(limited.headers.get('retry-after'), '900')
  const identities = await db.query<{ identity: string }>(
    'SELECT identity FROM scrapbook_login_attempts',
  )
  assert.ok(identities.every((row) => !row.identity.includes('192.0.2.1')))
  await pg.exec(
    "UPDATE scrapbook_login_attempts SET window_started = now() - interval '16 minutes'",
  )
  assert.equal(
    (
      await api(
        request('/api/session', 'POST', { password: PASSWORD }, false, {
          'CF-Connecting-IP': '192.0.2.1',
        }),
      )
    ).status,
    200,
  )
})

test('missing configuration fails closed without exposing credentials or using browser storage', async () => {
  const result = await handleApi(request('/api/session'), {} as Env, () => {
    throw new Error('Must not connect')
  })
  assert.equal(result.status, 503)
  const body = await result.text()
  assert.match(body, /DATABASE_URL server secret/)
  assert.doesNotMatch(body, /SCRAPBOOK_PASSWORD|SESSION_SECRET/)
})

test('metadata persists as parameterized JSON with optimistic concurrency protection', async () => {
  const first = (await (await api(request('/api/scrapbook'))).json()) as { revision: string }
  assert.equal(first.revision, '0')
  const data = {
    version: 2,
    memories: [{ ...SEED_MEMORIES[0], title: "Hello'); DROP TABLE scrapbook_state; --" }],
    stories: SEED_STORIES,
  }
  const write = await api(request('/api/scrapbook', 'PUT', { revision: '0', data }))
  assert.equal(write.status, 200)
  const stale = await api(request('/api/scrapbook', 'PUT', { revision: '0', data: blank() }))
  assert.equal(stale.status, 409)
  const read = (await (await api(request('/api/scrapbook'))).json()) as {
    revision: string
    data: typeof data
  }
  assert.equal(read.revision, '1')
  assert.equal(read.data.memories[0].title, data.memories[0].title)
  assert.match(write.headers.get('cache-control')!, /no-store/)
})

test('invalid pages, executable URLs, inline bytes, missing uploads and oversized requests are rejected', async () => {
  const invalidUrls = [
    'javascript:alert(1)',
    'data:image/png;base64,aGVsbG8=',
    '/api/media/' + crypto.randomUUID(),
    'http://example.test/photo.jpg',
  ]
  for (const mediaUrl of invalidUrls) {
    const data = { version: 2, memories: [{ ...SEED_MEMORIES[0], mediaUrl }], stories: [] }
    assert.equal(
      (await api(request('/api/scrapbook', 'PUT', { revision: '0', data }))).status,
      400,
      mediaUrl,
    )
  }
  assert.equal(
    (
      await api(
        request('/api/scrapbook', 'PUT', {
          revision: '0',
          data: { version: 2, memories: [], stories: [{ nope: true }] },
        }),
      )
    ).status,
    400,
  )
  assert.equal(
    (await api(request('/api/scrapbook', 'PUT', { padding: 'x'.repeat(2 * 1024 * 1024) }))).status,
    413,
  )
  const unsupported = await api(
    new Request(origin + '/api/scrapbook', {
      method: 'PUT',
      headers: {
        Cookie: cookie,
        Origin: origin,
        'X-Scrapbook-Request': '1',
        'Content-Type': 'text/plain',
      },
      body: '{}',
    }),
  )
  assert.equal(unsupported.status, 415)
})

async function upload(bytes: Uint8Array, mime = 'video/mp4') {
  const start = await api(request('/api/media', 'POST', { size: bytes.length, mime }))
  assert.equal(start.status, 201)
  const asset = (await start.json()) as { id: string; url: string }
  const put = (index: number, body: Uint8Array) =>
    api(
      new Request(origin + asset.url + `/chunks/${index}`, {
        method: 'PUT',
        headers: {
          Cookie: cookie,
          Origin: origin,
          'X-Scrapbook-Request': '1',
          'Content-Type': 'application/octet-stream',
        },
        body: new Uint8Array(body),
      }),
    )
  return { ...asset, put }
}

test('uploads store actual binary media in Postgres, support idempotent retries, and publish only complete files', async () => {
  const bytes = new Uint8Array(UPLOAD_CHUNK_SIZE + 91).map((_, i) => i % 251)
  const asset = await upload(bytes)
  assert.equal((await api(request(asset.url))).status, 404)
  assert.equal((await api(request(asset.url + '/complete', 'POST'))).status, 409)
  assert.equal((await asset.put(0, bytes.subarray(0, UPLOAD_CHUNK_SIZE))).status, 200)
  assert.equal((await asset.put(0, bytes.subarray(0, UPLOAD_CHUNK_SIZE))).status, 200)
  assert.equal((await asset.put(0, new Uint8Array(UPLOAD_CHUNK_SIZE).fill(255))).status, 409)
  assert.equal((await api(request(asset.url + '/complete', 'POST'))).status, 409)
  assert.equal((await asset.put(1, bytes.subarray(UPLOAD_CHUNK_SIZE))).status, 200)
  assert.equal((await api(request(asset.url + '/complete', 'POST'))).status, 200)
  assert.equal((await api(request(asset.url + '/complete', 'POST'))).status, 200)
  assert.equal((await asset.put(0, bytes.subarray(0, UPLOAD_CHUNK_SIZE))).status, 409)
  const media = await api(request(asset.url))
  assert.equal(media.status, 200)
  assert.equal(media.headers.get('content-length'), String(bytes.length))
  assert.deepEqual(new Uint8Array(await media.arrayBuffer()), bytes)
  const stored = await db.query<{ size: number }>(
    'SELECT sum(octet_length(body))::integer AS size FROM scrapbook_media_chunks WHERE media_id = $1',
    [asset.id],
  )
  assert.equal(stored[0].size, bytes.length)
  const data = {
    version: 2,
    memories: [{ ...SEED_MEMORIES[0], type: 'video', mediaUrl: asset.url }],
    stories: [],
  }
  assert.equal((await api(request('/api/scrapbook', 'PUT', { revision: '0', data }))).status, 200)
})

test('range requests and HEAD work for video seeking, including across chunk boundaries', async () => {
  const bytes = new Uint8Array(UPLOAD_CHUNK_SIZE + 200).map((_, i) => i % 239)
  const asset = await upload(bytes)
  await asset.put(0, bytes.subarray(0, UPLOAD_CHUNK_SIZE))
  await asset.put(1, bytes.subarray(UPLOAD_CHUNK_SIZE))
  await api(request(asset.url + '/complete', 'POST'))
  for (const [range, start, end] of [
    ['bytes=0-9', 0, 9],
    [
      `bytes=${UPLOAD_CHUNK_SIZE - 10}-${UPLOAD_CHUNK_SIZE + 10}`,
      UPLOAD_CHUNK_SIZE - 10,
      UPLOAD_CHUNK_SIZE + 10,
    ],
    ['bytes=-5', bytes.length - 5, bytes.length - 1],
    [`bytes=${bytes.length - 7}-`, bytes.length - 7, bytes.length - 1],
  ] as const) {
    const response = await api(request(asset.url, 'GET', undefined, true, { Range: range }))
    assert.equal(response.status, 206)
    assert.equal(response.headers.get('content-range'), `bytes ${start}-${end}/${bytes.length}`)
    assert.deepEqual(new Uint8Array(await response.arrayBuffer()), bytes.subarray(start, end + 1))
  }
  const head = await api(request(asset.url, 'HEAD'))
  assert.equal(head.status, 200)
  assert.equal((await head.arrayBuffer()).byteLength, 0)
  assert.equal(head.headers.get('content-length'), String(bytes.length))
  for (const range of [
    'bytes=999999999-',
    'bytes=1-0',
    'bytes=-0',
    'bytes=1-3,5-9',
    'not-a-range',
  ]) {
    const response = await api(request(asset.url, 'GET', undefined, true, { Range: range }))
    assert.equal(response.status, 416)
    assert.equal(response.headers.get('content-range'), `bytes */${bytes.length}`)
  }
})

test('media limits are checked on the server, not just by the UI', async () => {
  for (const body of [
    { size: 0, mime: 'image/png' },
    { size: 52428801, mime: 'video/mp4' },
    { size: 100, mime: 'image/svg+xml' },
    { size: 1.5, mime: 'video/mp4' },
  ])
    assert.equal((await api(request('/api/media', 'POST', body))).status, 400)
  const asset = await upload(new Uint8Array(10))
  assert.equal((await asset.put(0, new Uint8Array(5))).status, 409)
  assert.equal((await asset.put(0, new Uint8Array(UPLOAD_CHUNK_SIZE + 1))).status, 413)
  assert.equal(parseRange('bytes=90071992547409930-', 100), null)
})

test('database outages do not expose connection strings, SQL or personal content', async () => {
  const result = await handleApi(request('/api/scrapbook'), env, () => ({
    query: async () => {
      throw new Error('postgresql://secret-password@private-host/private-db')
    },
  }))
  assert.equal(result.status, 503)
  const body = await result.text()
  assert.ok(!body.includes('secret-password'))
  assert.match(body, /Nothing was saved/)
})

test('story categories persist in Neon metadata and invalid kinds cannot change the shared pages', async () => {
  const kinds = ['everyday', 'date', 'official', 'wedding', 'anniversary', 'celebration']
  for (const [index, category] of kinds.entries()) {
    const data = { version: 2, memories: [], stories: [{ ...SEED_STORIES[0], category }] }
    const result = await api(request('/api/scrapbook', 'PUT', { revision: String(index), data }))
    assert.equal(result.status, 200)
    assert.equal(
      ((await result.json()) as { data: { stories: { category: string }[] } }).data.stories[0]
        .category,
      category,
    )
  }
  for (const category of ['not-a-kind', null, { arbitrary: true }, 5]) {
    const data = { version: 2, memories: [], stories: [{ ...SEED_STORIES[0], category }] }
    assert.equal(
      (await api(request('/api/scrapbook', 'PUT', { revision: String(kinds.length), data })))
        .status,
      400,
    )
  }
  const stored = (await (await api(request('/api/scrapbook'))).json()) as {
    revision: string
    data: { stories: { category: string }[] }
  }
  assert.equal(stored.revision, String(kinds.length))
  assert.equal(stored.data.stories[0].category, 'celebration')
})

test('same-day entries and profiles persist, and legacy clients cannot erase profiles by omission', async () => {
  const profiles = {
    Gelo: emptyProfile('Gelo'),
    Ayan: { ...emptyProfile('Ayan'), nickname: 'A test nickname' },
  }
  const stories = [
    SEED_STORIES[0],
    { ...SEED_STORIES[0], id: 'a-second-entry', author: 'Ayan' as const },
  ]
  const first = await api(
    request('/api/scrapbook', 'PUT', { revision: '0', data: { ...blank(), stories, profiles } }),
  )
  assert.equal(first.status, 200)
  const state = (await first.json()) as { revision: string; data: ScrapbookData }
  assert.equal(state.data.stories.length, 2)
  assert.deepEqual(state.data.profiles, profiles)
  const legacy = await api(
    request('/api/scrapbook', 'PUT', { revision: state.revision, data: { ...blank(), stories } }),
  )
  assert.equal(legacy.status, 200)
  const next = (await legacy.json()) as { revision: string; data: ScrapbookData }
  assert.deepEqual(next.data.profiles, profiles)
  const malformed = await api(
    request('/api/scrapbook', 'PUT', {
      revision: next.revision,
      data: { ...next.data, profiles: { Gelo: { ...profiles.Gelo, age: -10 } } },
    }),
  )
  assert.equal(malformed.status, 400)
})
