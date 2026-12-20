-- Installed bots. A bot proves who it is with its device key; only the key's SHA-256 is kept here.
-- IF NOT EXISTS: the passkeys migration (0005) also creates this table when it's missing.
CREATE TABLE IF NOT EXISTS bots (
  id TEXT PRIMARY KEY,
  key_hash TEXT UNIQUE,
  name TEXT,
  created_at TEXT,
  last_seen TEXT
);
