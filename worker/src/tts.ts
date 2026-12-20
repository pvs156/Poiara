/** POST /api/tts: a reminder's words → speech the bot keeps and plays offline. Needs the bot's key. */
import type { Env } from "./env";
import { guardJson, json } from "./guard";
import { allow } from "./rate";
import { botFromAuth } from "./bots";
import { speak } from "./ai";

/** Speech requests a day per bot. */
export const TTS_LIMIT = 50;
/** And for the whole site, however many bots there are. */
export const TTS_SITE_LIMIT = 500;
const DAY = 24 * 3600;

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
    const wav = await speak(env.AI, text.trim());
    return new Response(wav, { headers: { "content-type": "audio/wav" } });
  } catch {
    return json({ error: "unavailable" }, 503);
  }
}
