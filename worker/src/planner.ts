/** Which model answers. OpenRouter when its key is set, else Claude directly, else none (the fixed rules answer). */
import Anthropic from "@anthropic-ai/sdk";
import type { MessagesLike } from "../../src/ai/mapPrompt";
import { openRouter } from "../../src/ai/openrouter";
import type { Env } from "./env";

export function plannerFor(env: Pick<Env, "ANTHROPIC_API_KEY" | "OPENROUTER_API_KEY" | "AI_MODEL">): MessagesLike | null {
  if (env.OPENROUTER_API_KEY && env.AI_MODEL) return openRouter({ key: env.OPENROUTER_API_KEY, model: env.AI_MODEL });
  if (env.ANTHROPIC_API_KEY) return new Anthropic({ apiKey: env.ANTHROPIC_API_KEY }).beta.messages as unknown as MessagesLike;
  return null;
}
