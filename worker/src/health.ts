/** GET /api/health: does what Poiara depends on work? From the last outcomes in the database: it never calls the model. */
import { CHAT_DAILY_CAP } from "./chat";
import type { Env } from "./env";
import { json } from "./guard";
import { MAP_DAILY_CAP } from "./map";
import { plannerFor } from "./planner";
import { DAY, sweep } from "./rate";
import { logFailure } from "./watch";

/** One failure is bad luck. This many in a row, with no answer between them, is an outage. */
export const FAILS_IN_A_ROW = 3;
const RECENT_MS = DAY * 1000;
const PROBE_MS = 5 * 60_000;

export async function handleHealth(req: Request, env: Env, now = Date.now()): Promise<Response> {
  if (req.method !== "GET") return json({ error: "method" }, 405);
  const areas: string[] = [];
  try {
    // A full database still reads, so this writes too: at most once in five minutes, whoever asks.
    const probe = await env.DB.prepare("INSERT INTO health (area, fails, ok_at) VALUES ('database', 0, ?1) ON CONFLICT(area) DO UPDATE SET ok_at = ?1 WHERE ok_at <= ?1 - ?2")
      .bind(now, PROBE_MS)
      .run();
    if (probe.meta.changes) await sweep(env.DB, now);
    const { results } = await env.DB.prepare("SELECT area FROM health WHERE fails >= ?1 AND fail_at > ?2").bind(FAILS_IN_A_ROW, now - RECENT_MS).all<{ area: string }>();
    const down = new Set((results ?? []).map((r) => r.area));
    // No model or no Workers AI set up is a choice, not a failure.
    if (plannerFor(env)) {
      if (down.has("model")) areas.push("model");
      const full = await env.DB.prepare("SELECT key FROM rate WHERE expires > ?1 AND ((key = 'chat:all' AND count >= ?2) OR (key = 'map:all' AND count >= ?3))")
        .bind(now, CHAT_DAILY_CAP, MAP_DAILY_CAP)
        .all();
      if (full.results?.length) areas.push("limit");
    }
    if (env.AI && down.has("voice")) areas.push("voice");
  } catch {
    logFailure("database", "health", { reason: "failed" });
    areas.push("database");
  }
  return areas.length ? json({ status: "degraded", areas }, 503) : json({ status: "ok" });
}
