import { validateBackup } from '../src/lib/validation'
import type { ScrapbookData } from '../src/types'
import {
  authenticated,
  changePassword,
  loadLoginSettings,
  login,
  logout,
  sessionState,
} from './auth'
import { checkConfiguration, connectDatabase } from './db'
import type { Database, Env } from './db'
import { checkOrigin, HttpError, json, mediaUrlPattern, readJson, uuidPattern } from './http'
import { beginUpload, finishUpload, serveMedia, uploadChunk } from './media'

interface StateRow extends Record<string, unknown> {
  revision: string
  document: ScrapbookData
}

async function readState(db: Database): Promise<Response> {
  const [row] = await db.query<StateRow>(
    'SELECT revision::text, document FROM scrapbook_state WHERE id = 1',
  )
  if (!row)
    throw new HttpError(
      503,
      'Your database isn’t initialized yet. Run the database migration before using the scrapbook.',
    )
  return json({ revision: row.revision, data: row.document })
}

async function writeState(request: Request, db: Database): Promise<Response> {
  const input = await readJson(request)
  if (typeof input.revision !== 'string' || !/^\d{1,18}$/.test(input.revision))
    throw new HttpError(400, 'A valid scrapbook revision is required.')
  let data: ScrapbookData
  try {
    data = validateBackup(input.data)
  } catch {
    throw new HttpError(
      400,
      'Some pages are invalid. Please check your memory or backup and try again.',
    )
  }
  if (data.memories.length + data.stories.length > 10000)
    throw new HttpError(
      413,
      'This scrapbook supports up to 10,000 pages. Please export an archive before adding more.',
    )
  const ids: string[] = []
  for (const memory of data.memories) {
    const media = mediaUrlPattern.exec(memory.mediaUrl)
    if (media) ids.push(media[1])
    else if (
      !/^https:\/\//i.test(memory.mediaUrl) &&
      !['/images/sunset.jpg', '/images/coffee.jpg', '/examples/flower.mp4'].includes(
        memory.mediaUrl,
      )
    ) {
      throw new HttpError(400, 'Upload media first, or use a direct HTTPS media link.')
    }
  }
  if (ids.length) {
    const rows = await db.query<{ id: string }>(
      'SELECT id::text FROM scrapbook_media WHERE id = ANY($1::uuid[]) AND ready',
      [[...new Set(ids)]],
    )
    if (rows.length !== new Set(ids).size)
      throw new HttpError(
        400,
        'Some uploaded media is missing. Restore a backup that includes the original media, or upload the files again.',
      )
  }
  // An older open tab/backup does not know about profiles. Omission must not
  // erase personal details; an explicitly supplied profiles section still restores it.
  const [row] = await db.query<StateRow>(
    `
    UPDATE scrapbook_state SET document = CASE
      WHEN NOT ($1::jsonb ? 'profiles') AND (document ? 'profiles')
        THEN $1::jsonb || jsonb_build_object('profiles', document->'profiles')
      ELSE $1::jsonb END,
      revision = revision + 1, updated_at = now()
    WHERE id = 1 AND revision = $2::bigint RETURNING revision::text, document`,
    [JSON.stringify(data), input.revision],
  )
  if (!row)
    throw new HttpError(
      409,
      'Someone just updated the scrapbook. Refresh and try again; your draft is still here.',
    )
  return json({ revision: row.revision, data: row.document })
}

export async function handleApi(
  request: Request,
  env: Env,
  factory: (env: Env) => Database = connectDatabase,
): Promise<Response> {
  try {
    checkConfiguration(env)
    checkOrigin(request)
    const path = new URL(request.url).pathname.replace(/\/$/, '')
    const method = request.method
    const db = factory(env)
    const settings = await loadLoginSettings(db, env)
    const signedIn = await authenticated(request, settings)
    if (path === '/api/session') {
      if (method === 'GET') return json(sessionState(signedIn, settings))
      if (method === 'POST') return await login(request, settings, db)
      if (method === 'DELETE') return logout(request)
      throw new HttpError(405, 'This method is not supported.')
    }
    if (!signedIn)
      throw new HttpError(
        401,
        'Please unlock the scrapbook to continue. Your unsaved page is still here.',
      )
    if (path === '/api/password') {
      if (method === 'POST') return await changePassword(request, settings, db)
      throw new HttpError(405, 'This method is not supported.')
    }
    if (settings.password_change_required)
      return json(
        {
          code: 'PASSWORD_CHANGE_REQUIRED',
          error: 'Choose your own private password before opening the scrapbook.',
        },
        403,
      )
    if (path === '/api/scrapbook') {
      if (method === 'GET') return await readState(db)
      if (method === 'PUT') return await writeState(request, db)
      throw new HttpError(405, 'This method is not supported.')
    }
    if (path === '/api/media' && method === 'POST') return await beginUpload(request, db)
    const match = new RegExp(
      `^/api/media/(${uuidPattern})(?:/(complete|chunks/(\\d{1,2})))?$`,
      'i',
    ).exec(path)
    if (match) {
      if (!match[2] && ['GET', 'HEAD'].includes(method))
        return await serveMedia(request, db, match[1])
      if (match[2] === 'complete' && method === 'POST') return await finishUpload(db, match[1])
      if (match[3] !== undefined && method === 'PUT')
        return await uploadChunk(request, db, match[1], Number(match[3]))
      throw new HttpError(405, 'This method is not supported.')
    }
    throw new HttpError(404, 'That scrapbook endpoint could not be found.')
  } catch (error) {
    if (error instanceof HttpError) return json({ error: error.message }, error.status)
    if (error instanceof Error && error.message === 'SERVER_NOT_CONFIGURED') {
      return json(
        {
          error:
            'Cloud storage isn’t configured yet. Set the DATABASE_URL server secret in Cloudflare Pages, then redeploy. Your website password is set on the login screen.',
        },
        503,
      )
    }
    const code = error && typeof error === 'object' && 'code' in error ? error.code : undefined
    if (code === '42P01')
      return json(
        {
          error:
            'Your database tables are missing. Run npm run db:migrate using your Neon connection, then reload.',
        },
        503,
      )
    // Never echo database errors, queries, secrets, or personal content to a client or logs.
    console.error('Scrapbook API request failed', {
      code: typeof code === 'string' ? code : 'unavailable',
    })
    return json(
      {
        error:
          new URL(request.url).pathname === '/api/password'
            ? 'We couldn’t confirm your password change. If you need to sign in again, try the new password first, then the previous one. Your saved pages are unchanged.'
            : 'Cloud storage is temporarily unavailable. Nothing was saved. Keep this page open and try again.',
      },
      503,
    )
  }
}
