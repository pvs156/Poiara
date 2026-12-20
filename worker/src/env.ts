import type { AiLike } from "./ai";

export type Env = {
  ASSETS: Fetcher;
  DB: D1Database;
  /** Worker secret, set by the owner with `wrangler secret put ANTHROPIC_API_KEY`. */
  ANTHROPIC_API_KEY?: string;
  /** Extra origins allowed to post, comma-separated. Only local dev sets it (the Next dev server proxies /api here). */
  ALLOWED_ORIGINS?: string;
  /** Workers AI: speech to text and text to speech for voice commands. */
  AI?: AiLike;
};
