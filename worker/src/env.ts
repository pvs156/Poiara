import type { AiLike } from "./ai";

export type Env = {
  ASSETS: Fetcher;
  DB: D1Database;
  /** Worker secret, set by the owner with `wrangler secret put ANTHROPIC_API_KEY`. */
  ANTHROPIC_API_KEY?: string;
  /** Worker secret for OpenRouter: it answers instead of Claude, with DeepSeek unless AI_MODEL names another model. */
  OPENROUTER_API_KEY?: string;
  AI_MODEL?: string;
  /** Extra origins allowed to post, comma-separated. Only local dev sets it (the Next dev server proxies /api here). */
  ALLOWED_ORIGINS?: string;
  /** Signing in with Google: both, or the button isn't there. */
  GOOGLE_CLIENT_ID?: string;
  GOOGLE_CLIENT_SECRET?: string;
  /** "test" switches on the free places and the test payment. Only the test address has it (wrangler.test.jsonc). */
  BILLING?: string;
  /** Stripe: test keys only (src/billing.ts). */
  STRIPE_SECRET_KEY?: string;
  STRIPE_WEBHOOK_SECRET?: string;
  /** Tests only: a stand-in for Google and Stripe on this computer (src/standin.ts). */
  STANDIN?: string;
  /** Workers AI: speech to text and text to speech for voice commands. */
  AI?: AiLike;
};
