/** Poiara on Cloudflare: static pages and firmware from ASSETS, plus two small API routes. */
import { handleAuth, handleMe } from "./auth";
import { handleDesigns } from "./designs";
import type { Env } from "./env";
import { handleMap } from "./map";
import { handleChat } from "./chat";
import { handleWaitlist } from "./waitlist";
import { handleBots } from "./bots";
import { handleVoice } from "./voice";
import { handleTts } from "./tts";

export default {
  async fetch(req: Request, env: Env, _ctx: ExecutionContext): Promise<Response> {
    const { pathname } = new URL(req.url);
    if (pathname === "/api/map") return handleMap(req, env);
    if (pathname === "/api/chat") return handleChat(req, env);
    if (pathname === "/api/waitlist") return handleWaitlist(req, env);
    if (pathname.startsWith("/api/auth/")) return handleAuth(req, env);
    if (pathname === "/api/me") return handleMe(req, env);
    if (pathname === "/api/designs" || pathname.startsWith("/api/designs/")) return handleDesigns(req, env);
    if (pathname === "/api/bots") return handleBots(req, env);
    if (pathname === "/api/voice") return handleVoice(req, env);
    if (pathname === "/api/tts") return handleTts(req, env);
    if (pathname.startsWith("/api/")) return Response.json({ error: "not found" }, { status: 404 });
    return env.ASSETS.fetch(req);
  },
} satisfies ExportedHandler<Env>;
