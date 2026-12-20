CREATE TABLE IF NOT EXISTS waitlist (
  email TEXT PRIMARY KEY,
  has_printer INTEGER NOT NULL,
  kit TEXT NOT NULL,
  sentence TEXT,
  price TEXT,
  consent_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
