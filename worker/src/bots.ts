/**
 * POST /api/bots: a device key for a newly installed bot. The key goes only into the bot's settings partition;
 * D1 keeps its SHA-256. Bots then sign voice and speech requests with "Authorization: Bot <key>".
 */
import { sessionUser, withCookies } from "./authSession";
import type { Env } from "./env";
import { clientIp, guardJson, json } from "./guard";
import { allow, DAY, visitorKey } from "./rate";
import { logFailure } from "./watch";

/** New bots per day: per visitor, and for the whole site. */
export const BOTS_LIMIT = { perVisitor: 5, site: 100 };

export async function hashKey(key: string): Promise<string> {
  const d = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(key));
  return [...new Uint8Array(d)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

function base64url(bytes: Uint8Array): string {
  let s = "";
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

export async function handleBots(
  req: Request,
  env: Env,
  deps: { now?: number; random?: (n: number) => Uint8Array } = {},
): Promise<Response> {
  const g = await guardJson(req, 1024, env.ALLOWED_ORIGINS);
  if (!g.ok) return g.response;
  const raw = (g.body as { name?: unknown } | null)?.name;
  const name = typeof raw === "string" ? raw.trim().slice(0, 24) : "";
  const now = deps.now ?? Date.now();
  try {
    const ok =
      (await allow(env.DB, `bots:${visitorKey(clientIp(req))}`, BOTS_LIMIT.perVisitor, DAY, now)) &&
      (await allow(env.DB, "bots:all", BOTS_LIMIT.site, DAY, now));
    if (!ok) return json({ error: "slow down" }, 429);
    const bytes = deps.random ? deps.random(32) : crypto.getRandomValues(new Uint8Array(32));
    const key = base64url(bytes);
    const id = crypto.randomUUID();
    const at = new Date(now).toISOString();
    // Signed in: the new bot is saved to the account. Signed out or a bad cookie: it stays anonymous.
    const s = await sessionUser(req, env.DB, now);
    await env.DB.prepare("INSERT INTO bots (id, key_hash, name, created_at, last_seen, user_id) VALUES (?1, ?2, ?3, ?4, ?4, ?5)")
      .bind(id, await hashKey(key), name, at, s?.userId ?? null)
      .run();
    return withCookies(json({ id, key }), s?.setCookie);
  } catch {
    logFailure("database", "bots", { reason: "failed" });
    return json({ error: "unavailable" }, 500);
  }
}

/** The bot that signed this request, or null. Notes when it was last seen. */
export async function botFromAuth(req: Request, db: D1Database, now = Date.now()): Promise<{ id: string } | null> {
  const m = /^Bot ([A-Za-z0-9_-]{43})$/.exec(req.headers.get("authorization") ?? "");
  if (!m) return null;
  const hash = await hashKey(m[1]);
  const row = await db.prepare("SELECT id FROM bots WHERE key_hash = ?1").bind(hash).first<{ id: string }>();
  if (!row) return null;
  await db.prepare("UPDATE bots SET last_seen = ?1 WHERE id = ?2").bind(new Date(now).toISOString(), row.id).run();
  return { id: row.id };
}
