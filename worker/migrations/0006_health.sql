-- How each thing Poiara depends on last answered, for /api/health. No user text and no addresses.
CREATE TABLE IF NOT EXISTS health (
  area TEXT PRIMARY KEY, -- 'model', 'voice' or 'database'
  fails INTEGER NOT NULL DEFAULT 0, -- failures in a row since it last answered
  ok_at INTEGER, -- ms
  fail_at INTEGER, -- ms
  reason TEXT -- of the last failure, for the owner
);
