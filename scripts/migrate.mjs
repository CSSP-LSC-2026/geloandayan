import { readdir, readFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import pg from 'pg'

if (!process.env.DATABASE_URL) {
  console.error(
    'Set DATABASE_URL in your local .env or environment before running migrations. Never put it in a VITE_* variable.',
  )
  process.exit(1)
}
const client = new pg.Client({
  connectionString: process.env.DATABASE_URL,
  connectionTimeoutMillis: 20000,
})
try {
  await client.connect()
  await client.query('BEGIN')
  await client.query('SELECT pg_advisory_xact_lock(7140242601)')
  await client.query(
    'CREATE TABLE IF NOT EXISTS scrapbook_migrations (name text PRIMARY KEY, applied_at timestamptz NOT NULL DEFAULT now())',
  )
  const directory = new URL('../migrations/', import.meta.url)
  const names = (await readdir(directory)).filter((name) => /^\d+_.+\.sql$/.test(name)).sort()
  for (const name of names) {
    const previous = await client.query('SELECT name FROM scrapbook_migrations WHERE name = $1', [
      name,
    ])
    if (previous.rowCount) continue
    await client.query(await readFile(fileURLToPath(new URL(name, directory)), 'utf8'))
    await client.query('INSERT INTO scrapbook_migrations (name) VALUES ($1)', [name])
    console.log(`Applied ${name}`)
  }
  await client.query('COMMIT')
  console.log('The Neon scrapbook schema is ready. Existing pages were preserved.')
} catch (error) {
  await client.query('ROLLBACK').catch(() => {})
  console.error(
    'Migration failed; no migration changes were committed.',
    error?.code
      ? `Database code: ${error.code}`
      : 'Check your DATABASE_URL, TLS settings, and database connection.',
  )
  process.exitCode = 1
} finally {
  await client.end().catch(() => {})
}
