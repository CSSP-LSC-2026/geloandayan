-- One private shared scrapbook. Uploaded media lives in PostgreSQL BYTEA chunks,
-- not in public Pages assets, browser storage, or an additional object store.
CREATE TABLE scrapbook_state (
  id integer PRIMARY KEY CHECK (id = 1),
  revision bigint NOT NULL DEFAULT 0 CHECK (revision >= 0),
  document jsonb NOT NULL,
  updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK (jsonb_typeof(document) = 'object')
);
INSERT INTO scrapbook_state (id, document)
VALUES (1, '{"version":2,"memories":[],"stories":[]}');

CREATE TABLE scrapbook_media (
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
CREATE INDEX scrapbook_media_pending ON scrapbook_media (created_at) WHERE NOT ready;

CREATE TABLE scrapbook_media_chunks (
  media_id uuid NOT NULL REFERENCES scrapbook_media(id) ON DELETE CASCADE,
  chunk_index integer NOT NULL CHECK (chunk_index BETWEEN 0 AND 49),
  body bytea NOT NULL CHECK (octet_length(body) BETWEEN 1 AND 1048576),
  checksum text NOT NULL CHECK (length(checksum) = 64),
  PRIMARY KEY (media_id, chunk_index)
);

CREATE TABLE scrapbook_login_attempts (
  identity text PRIMARY KEY,
  attempts integer NOT NULL CHECK (attempts > 0),
  window_started timestamptz NOT NULL
);
