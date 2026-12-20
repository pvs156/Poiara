/** Fixed-window rate limit kept in D1 (works on the free plan). Returns true when the request is allowed. */
export async function allow(db: D1Database, key: string, limit: number, windowSec: number, now = Date.now()): Promise<boolean> {
  const window = Math.floor(now / 1000 / windowSec);
  await db
    .prepare("INSERT INTO rate (key, window, count) VALUES (?1, ?2, 1) ON CONFLICT(key) DO UPDATE SET count = CASE WHEN window = ?2 THEN count + 1 ELSE 1 END, window = ?2")
    .bind(key, window)
    .run();
  const row = await db.prepare("SELECT count FROM rate WHERE key = ?1").bind(key).first<{ count: number }>();
  return (row?.count ?? 0) <= limit;
}
