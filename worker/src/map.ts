/** POST /api/map: a sentence → catalog features, via Claude when it can, the rules otherwise. Always 200. */
import Anthropic from "@anthropic-ai/sdk";
import { mapPromptRules, mapWithClaude, type MessagesLike } from "../../src/ai/mapPrompt";
import type { Env } from "./env";
import { clientIp, guardJson, json } from "./guard";
import { allow } from "./rate";

export const MAP_LIMIT = { count: 20, windowSec: 10 * 60 };

export async function handleMap(req: Request, env: Env, deps: { messages?: MessagesLike; now?: number } = {}): Promise<Response> {
  const g = await guardJson(req, 16 * 1024, env.ALLOWED_ORIGINS);
  if (!g.ok) return g.response;
  const raw = (g.body as { prompt?: unknown })?.prompt;
  const prompt = typeof raw === "string" ? raw.slice(0, 2000) : "";
  if (!prompt.trim()) return json(mapPromptRules(""));
  let allowed = false;
  try {
    allowed = await allow(env.DB, `map:${clientIp(req)}`, MAP_LIMIT.count, MAP_LIMIT.windowSec, deps.now);
  } catch {
    allowed = false; // no counter, no Claude: the rules are free
  }
  if (!allowed) return json(mapPromptRules(prompt));
  const messages = deps.messages ?? (env.ANTHROPIC_API_KEY ? (new Anthropic({ apiKey: env.ANTHROPIC_API_KEY }).beta.messages as unknown as MessagesLike) : null);
  if (!messages) return json(mapPromptRules(prompt));
  return json(await mapWithClaude(prompt, messages));
}
