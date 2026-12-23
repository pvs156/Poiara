/** POST /api/waitlist: the kit waitlist, one row per lowercased email. Never logs the email. */
import { WaitlistSchema } from "../../src/landing/waitlistSchema";
import { sessionUser } from "./authSession";
import type { Env } from "./env";
import { clientIp, guardJson, json } from "./guard";
import { allow, visitorKey } from "./rate";
import { logFailure } from "./watch";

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
    const userId = (await sessionUser(req, env.DB, now))?.userId ?? null; // signed in: the entry is this account's, and goes with it
    // An entry that was there first is never taken over, and one that two accounts claim is nobody's: anyone can type any email.
    await env.DB.prepare(
      `INSERT INTO waitlist (email, has_printer, kit, sentence, price, consent_at, updated_at, user_id) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?6, ?7)
       ON CONFLICT(email) DO UPDATE SET has_printer = ?2, kit = ?3, sentence = ?4, price = ?5, updated_at = ?6, user_id = CASE WHEN ?7 IS NOT NULL AND user_id IS NOT ?7 THEN NULL ELSE user_id END`,
    )
      .bind(e.email.toLowerCase(), e.hasPrinter ? 1 : 0, e.kit, e.sentence ?? null, e.price ?? null, at, userId)
      .run();
    return json({ ok: true });
  } catch {
    logFailure("database", "waitlist", { reason: "failed" });
    return json({ error: "unavailable" }, 500);
  }
}
