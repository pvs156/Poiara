/** Fixed-window rate limits kept in D1 (works on the free plan). */

/** Returns true when the request is allowed. Every call counts. */
export async function allow(db: D1Database, key: string, limit: number, windowSec: number, now = Date.now()): Promise<boolean> {
  const window = Math.floor(now / 1000 / windowSec);
  const expires = (window + 1) * windowSec * 1000;
  await db
    .prepare(
      "INSERT INTO rate (key, window, count, expires) VALUES (?1, ?2, 1, ?3) ON CONFLICT(key) DO UPDATE SET count = CASE WHEN window = ?2 THEN count + 1 ELSE 1 END, window = ?2, expires = ?3",
    )
    .bind(key, window, expires)
    .run();
  const row = await db.prepare("SELECT count FROM rate WHERE key = ?1").bind(key).first<{ count: number }>();
  return (row?.count ?? 0) <= limit;
}

/** Deletes counters whose window has ended. Called on a small share of requests. */
export async function sweep(db: D1Database, now = Date.now()): Promise<void> {
  await db.prepare("DELETE FROM rate WHERE expires < ?1").bind(now).run();
}

/** Who to count as one visitor: the IPv4 address, or the /64 for IPv6 (one home or phone gets a whole /64). */
export function visitorKey(ip: string): string {
  if (!ip.includes(":")) return ip;
  const [head, tail = ""] = ip.toLowerCase().split("::");
  const h = head ? head.split(":") : [];
  const t = tail ? tail.split(":") : [];
  const full = ip.includes("::") ? [...h, ...Array(Math.max(0, 8 - h.length - t.length)).fill("0"), ...t] : h;
  return full.slice(0, 4).map((x) => x.replace(/^0+(?=.)/, "")).join(":") + "::/64";
}
