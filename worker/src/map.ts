/** POST /api/map: a sentence → catalog features, via Claude when it can, the rules otherwise. Always 200. */
import Anthropic from "@anthropic-ai/sdk";
import { mapPromptRules, mapWithClaude, type MessagesLike } from "../../src/ai/mapPrompt";
import type { Env } from "./env";
import { clientIp, guardJson, json } from "./guard";
import { allow, sweep, visitorKey } from "./rate";

export const MAP_LIMIT = { count: 20, windowSec: 10 * 60 };
/** Site-wide ceiling on Claude calls per day, whatever the addresses. Past it, everyone gets the rules. */
export const MAP_DAILY_CAP = 2000;

export async function handleMap(req: Request, env: Env, deps: { messages?: MessagesLike; now?: number; sweep?: boolean } = {}): Promise<Response> {
  const g = await guardJson(req, 16 * 1024, env.ALLOWED_ORIGINS);
  if (!g.ok) return g.response;
  const raw = (g.body as { prompt?: unknown })?.prompt;
  const prompt = typeof raw === "string" ? raw.slice(0, 2000) : "";
  if (!prompt.trim()) return json(mapPromptRules(""));
  let allowed = false;
  try {
    if (deps.sweep ?? Math.random() < 0.01) await sweep(env.DB, deps.now);
    allowed =
      (await allow(env.DB, `map:${visitorKey(clientIp(req))}`, MAP_LIMIT.count, MAP_LIMIT.windowSec, deps.now)) &&
      (await allow(env.DB, "map:all", MAP_DAILY_CAP, 24 * 3600, deps.now));
  } catch {
    allowed = false; // no counter, no Claude: the rules are free
  }
  if (!allowed) return json(mapPromptRules(prompt));
  const messages = deps.messages ?? (env.ANTHROPIC_API_KEY ? (new Anthropic({ apiKey: env.ANTHROPIC_API_KEY }).beta.messages as unknown as MessagesLike) : null);
  if (!messages) return json(mapPromptRules(prompt));
  return json(await mapWithClaude(prompt, messages));
}
