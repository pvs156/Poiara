/** POST /api/waitlist: the kit waitlist, one row per lowercased email. Never logs the email. */
import { WaitlistSchema } from "../../src/landing/waitlistSchema";
import type { Env } from "./env";
import { clientIp, guardJson, json } from "./guard";
import { allow, visitorKey } from "./rate";

export const WAITLIST_LIMIT = { count: 5, windowSec: 60 * 60 };

export async function handleWaitlist(req: Request, env: Env, now = Date.now()): Promise<Response> {
  const g = await guardJson(req, 4096, env.ALLOWED_ORIGINS);
  if (!g.ok) return g.response;
  const parsed = WaitlistSchema.safeParse(g.body);
  if (!parsed.success) return json({ error: "invalid", field: String(parsed.error.issues[0]?.path[0] ?? "") }, 400);
  if (parsed.data.website) return json({ ok: true }); // honeypot: look successful, store nothing
  try {
    if (!(await allow(env.DB, `waitlist:${visitorKey(clientIp(req))}`, WAITLIST_LIMIT.count, WAITLIST_LIMIT.windowSec, now))) return json({ error: "slow down" }, 429);
    const at = new Date(now).toISOString();
    const e = parsed.data;
    await env.DB.prepare(
      `INSERT INTO waitlist (email, has_printer, kit, sentence, price, consent_at, updated_at) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?6)
       ON CONFLICT(email) DO UPDATE SET has_printer = ?2, kit = ?3, sentence = ?4, price = ?5, updated_at = ?6`,
    )
      .bind(e.email.toLowerCase(), e.hasPrinter ? 1 : 0, e.kit, e.sentence ?? null, e.price ?? null, at)
      .run();
    return json({ ok: true });
  } catch {
    console.error("waitlist: database unavailable");
    return json({ error: "unavailable" }, 500);
  }
}
