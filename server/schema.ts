// Idempotent first-run setup for a database-only deployment. Keep the table
// definitions aligned with migrations/001_initial.sql and 002_website_login.sql.
// One statement means the advisory lock, DDL, and migration records commit
// together, even over Neon's non-interactive HTTP transport.
export const INITIALIZE_SCHEMA = `
DO $scrapbook$
BEGIN
  PERFORM pg_advisory_xact_lock(7140242601);

  CREATE TABLE IF NOT EXISTS scrapbook_state (
    id integer PRIMARY KEY CHECK (id = 1),
    revision bigint NOT NULL DEFAULT 0 CHECK (revision >= 0),
    document jsonb NOT NULL,
    updated_at timestamptz NOT NULL DEFAULT now(),
    CHECK (jsonb_typeof(document) = 'object')
  );
  INSERT INTO scrapbook_state (id, document)
  VALUES (1, '{"version":2,"memories":[],"stories":[]}')
  ON CONFLICT (id) DO NOTHING;

  CREATE TABLE IF NOT EXISTS scrapbook_media (
    id uuid PRIMARY KEY,
    mime text NOT NULL CHECK (mime IN (
      'image/png', 'image/jpeg', 'image/jpg', 'image/gif', 'image/webp',
      'image/avif', 'image/bmp', 'image/heic', 'image/heif',
      'video/mp4', 'video/webm', 'video/ogg', 'video/quicktime', 'video/x-m4v'
    )),
    byte_length integer NOT NULL CHECK (byte_length BETWEEN 1 AND 52428800),
    ready boolean NOT NULL DEFAULT false,
    created_at timestamptz NOT NULL DEFAULT now()
  );
  CREATE INDEX IF NOT EXISTS scrapbook_media_pending ON scrapbook_media (created_at) WHERE NOT ready;

  CREATE TABLE IF NOT EXISTS scrapbook_media_chunks (
    media_id uuid NOT NULL REFERENCES scrapbook_media(id) ON DELETE CASCADE,
    chunk_index integer NOT NULL CHECK (chunk_index BETWEEN 0 AND 49),
    body bytea NOT NULL CHECK (octet_length(body) BETWEEN 1 AND 1048576),
    checksum text NOT NULL CHECK (length(checksum) = 64),
    PRIMARY KEY (media_id, chunk_index)
  );

  CREATE TABLE IF NOT EXISTS scrapbook_login_attempts (
    identity text PRIMARY KEY,
    attempts integer NOT NULL CHECK (attempts > 0),
    window_started timestamptz NOT NULL
  );

  CREATE TABLE IF NOT EXISTS scrapbook_auth (
    id integer PRIMARY KEY CHECK (id = 1),
    password_hash text NOT NULL,
    session_secret text NOT NULL CHECK (length(session_secret) >= 43),
    password_change_required boolean NOT NULL DEFAULT true,
    version bigint NOT NULL DEFAULT 1 CHECK (version > 0),
    updated_at timestamptz NOT NULL DEFAULT now()
  );

  CREATE TABLE IF NOT EXISTS scrapbook_migrations (
    name text PRIMARY KEY,
    applied_at timestamptz NOT NULL DEFAULT now()
  );
  INSERT INTO scrapbook_migrations (name)
  VALUES ('001_initial.sql'), ('002_website_login.sql')
  ON CONFLICT (name) DO NOTHING;
END
$scrapbook$;
`
