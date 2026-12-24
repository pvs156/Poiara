/** POST /api/tts: a reminder's words → speech the bot keeps and plays offline. Needs the bot's key. */
import type { Env } from "./env";
import { guardJson, json } from "./guard";
import { allow, DAY } from "./rate";
import { botFromAuth } from "./bots";
import { speakWithin } from "./speech";
import { logFailure } from "./watch";

/** Speech requests a day per bot. What they cost is counted in characters (speech.ts). */
export const TTS_LIMIT = 50;
/** And for the whole site, however many bots there are. */
export const TTS_SITE_LIMIT = 500;

export async function handleTts(req: Request, env: Env, deps: { now?: number } = {}): Promise<Response> {
  const g = await guardJson(req, 4096, env.ALLOWED_ORIGINS);
  if (!g.ok) return g.response;
  try {
    const bot = await botFromAuth(req, env.DB, deps.now);
    if (!bot) return json({ error: "unknown bot" }, 401);
    const text = (g.body as { text?: unknown } | null)?.text;
    if (typeof text !== "string" || !text.trim() || text.length > 200) return json({ error: "text" }, 400);
    const ok = (await allow(env.DB, `tts:bot:${bot.id}`, TTS_LIMIT, DAY, deps.now)) && (await allow(env.DB, "tts:all", TTS_SITE_LIMIT, DAY, deps.now));
    if (!ok) return json({ error: "limit" }, 429);
    if (!env.AI) return json({ error: "unavailable" }, 503);
    const speech = await speakWithin(env.AI, env.DB, req, bot.id, text.trim(), "tts", deps.now);
    if (speech === "limit") return json({ error: "limit" }, 429);
    if (speech === "down") return json({ error: "unavailable" }, 503);
    return new Response(speech, { headers: { "content-type": "audio/wav" } });
  } catch {
    logFailure("database", "tts", { reason: "failed" });
    return json({ error: "unavailable" }, 503);
  }
}
