/** Fixed-window rate limits kept in D1 (works on the free plan). */

export const DAY = 24 * 3600;

/**
 * Takes `amount` from what this window allows. True when all of it fitted; otherwise nothing is taken and nothing is
 * written, so a flood of refused requests costs no database writes.
 */
export async function spend(db: D1Database, key: string, amount: number, limit: number, windowSec: number, now = Date.now()): Promise<boolean> {
  if (amount > limit) return false;
  const window = Math.floor(now / 1000 / windowSec);
  const expires = (window + 1) * windowSec * 1000;
  const r = await db
    .prepare(
      `INSERT INTO rate (key, window, count, expires) VALUES (?1, ?2, ?3, ?4)
       ON CONFLICT(key) DO UPDATE SET count = CASE WHEN window = ?2 THEN count + ?3 ELSE ?3 END, window = ?2, expires = ?4
       WHERE window <> ?2 OR count + ?3 <= ?5`,
    )
    .bind(key, window, amount, expires, limit)
    .run();
  return r.meta.changes > 0;
}

/** Returns true when the request is allowed: `limit` of them in each window. */
export const allow = (db: D1Database, key: string, limit: number, windowSec: number, now?: number): Promise<boolean> => spend(db, key, 1, limit, windowSec, now);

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
