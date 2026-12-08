-- The shared login and a generated session-signing key now live in Neon.
-- The application inserts a salted password hash on the first request, never
-- a plaintext password. Existing scrapbook pages/media are left untouched.
CREATE TABLE IF NOT EXISTS scrapbook_auth (
  id integer PRIMARY KEY CHECK (id = 1),
  password_hash text NOT NULL,
  session_secret text NOT NULL CHECK (length(session_secret) >= 43),
  password_change_required boolean NOT NULL DEFAULT true,
  version bigint NOT NULL DEFAULT 1 CHECK (version > 0),
  updated_at timestamptz NOT NULL DEFAULT now()
);
