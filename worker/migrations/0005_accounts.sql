-- Accounts (track D): passkeys only. No email, no name, no password.
CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY,
  created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS passkeys (
  credential_id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  public_key TEXT NOT NULL, -- base64url
  counter INTEGER NOT NULL,
  transports TEXT, -- JSON array
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS passkeys_user ON passkeys(user_id);
-- Only the SHA-256 of the session token is kept.
CREATE TABLE IF NOT EXISTS sessions (
  id_hash TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  expires INTEGER NOT NULL -- ms
);
CREATE INDEX IF NOT EXISTS sessions_user ON sessions(user_id);
CREATE TABLE IF NOT EXISTS designs (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  name TEXT NOT NULL,
  doc TEXT NOT NULL, -- JSON
  updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS designs_user ON designs(user_id);
-- One-use WebAuthn challenges, keyed by the hash of the poiara_challenge cookie.
CREATE TABLE IF NOT EXISTS auth_challenges (
  id_hash TEXT PRIMARY KEY,
  challenge TEXT NOT NULL,
  kind TEXT NOT NULL CHECK (kind IN ('register','add','login')),
  user_id TEXT,
  expires INTEGER NOT NULL
);
-- The bots contract from the design (track C's 0004 creates it; a no-op once that exists).
CREATE TABLE IF NOT EXISTS bots (
  id TEXT PRIMARY KEY,
  key_hash TEXT UNIQUE,
  name TEXT,
  created_at TEXT,
  last_seen TEXT
);
ALTER TABLE bots ADD COLUMN user_id TEXT;
ALTER TABLE waitlist ADD COLUMN user_id TEXT;
