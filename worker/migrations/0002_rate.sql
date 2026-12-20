-- Fixed-window request counters, keyed "map:<ip>" / "waitlist:<ip>".
CREATE TABLE IF NOT EXISTS rate (
  key TEXT PRIMARY KEY,
  window INTEGER NOT NULL,
  count INTEGER NOT NULL
);
