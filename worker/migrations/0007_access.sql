-- Signing in with Google. `sub` is Google's own number for the person; the address is kept only when Google checked it.
CREATE TABLE IF NOT EXISTS google_accounts (
  sub TEXT PRIMARY KEY,
  user_id TEXT NOT NULL UNIQUE,
  email TEXT,
  created_at TEXT NOT NULL
);
-- One-use trips to Google, keyed by the hash of the poiara_challenge cookie.
CREATE TABLE IF NOT EXISTS google_trips (
  id_hash TEXT PRIMARY KEY,
  state TEXT NOT NULL,
  nonce TEXT NOT NULL,
  verifier TEXT NOT NULL,
  origin TEXT NOT NULL,
  user_id TEXT, -- who was signed in and is adding Google
  expires INTEGER NOT NULL
);
-- The first places, free for good. A deleted account leaves its row, without its owner, so no place is given out twice.
CREATE TABLE IF NOT EXISTS free_places (
  place INTEGER PRIMARY KEY,
  user_id TEXT UNIQUE,
  claimed_at TEXT NOT NULL
);
-- Payments Stripe reported. No card and no address: Stripe has those.
CREATE TABLE IF NOT EXISTS payments (
  session_id TEXT PRIMARY KEY,
  user_id TEXT,
  intent TEXT,
  amount INTEGER NOT NULL, -- cents
  currency TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('paid','refunded')),
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS payments_user ON payments(user_id);
CREATE INDEX IF NOT EXISTS payments_intent ON payments(intent);
