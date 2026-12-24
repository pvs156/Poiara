/** Poiara on Cloudflare: static pages and firmware from ASSETS, plus the API routes. */
import { handleAuth, handleMe } from "./auth";
import { handleDesigns } from "./designs";
import type { Env } from "./env";
import { handleMap } from "./map";
import { handleChat } from "./chat";
import { handleWaitlist } from "./waitlist";
import { handleBots } from "./bots";
import { handleVoice } from "./voice";
import { handleTts } from "./tts";
import { handleBilling, handlePlan } from "./billing";
import { handleHealth } from "./health";
import { logFailure } from "./watch";

async function route(req: Request, env: Env, pathname: string): Promise<Response> {
  if (pathname === "/api/map") return handleMap(req, env);
  if (pathname === "/api/chat") return handleChat(req, env);
  if (pathname === "/api/waitlist") return handleWaitlist(req, env);
  if (pathname.startsWith("/api/auth/")) return handleAuth(req, env);
  if (pathname === "/api/plan") return handlePlan(req, env);
  if (pathname.startsWith("/api/billing/")) return handleBilling(req, env);
  if (pathname === "/api/me") return handleMe(req, env);
  if (pathname === "/api/designs" || pathname.startsWith("/api/designs/")) return handleDesigns(req, env);
  if (pathname === "/api/bots") return handleBots(req, env);
  if (pathname === "/api/voice") return handleVoice(req, env);
  if (pathname === "/api/tts") return handleTts(req, env);
  if (pathname === "/api/health") return handleHealth(req, env);
  return Response.json({ error: "not found" }, { status: 404 });
}

/**
 * Cloudflare answers for the files that exist without asking the Worker, so this is a path that has none. Its 404 page
 * must not be kept: out/_headers lets browsers keep hashed files for a year, and a page opened in the middle of a
 * release can ask for one a moment too early.
 */
async function missing(req: Request, env: Env): Promise<Response> {
  const asset = await env.ASSETS.fetch(req);
  if (asset.status !== 404) return asset;
  const page = await env.ASSETS.fetch(new Request(new URL("/404", req.url)));
  const res = new Response(req.method === "HEAD" ? null : page.body, { status: 404, headers: page.headers });
  res.headers.set("Cache-Control", "no-store");
  return res;
}

export default {
  async fetch(req: Request, env: Env, _ctx: ExecutionContext): Promise<Response> {
    const { pathname } = new URL(req.url);
    if (!pathname.startsWith("/api/")) return missing(req, env);
    let res: Response;
    try {
      res = await route(req, env, pathname);
    } catch {
      // The path's first part only: what follows can be a design's id.
      logFailure("server", pathname.split("/").slice(0, 3).join("/"), { reason: "unexpected" });
      res = Response.json({ error: "unavailable" }, { status: 503 });
    }
    // The pages' headers are in out/_headers (scripts/write-headers.ts), which only covers files.
    res.headers.set("Cache-Control", "no-store");
    res.headers.set("X-Content-Type-Options", "nosniff");
    return res;
  },
} satisfies ExportedHandler<Env>;
