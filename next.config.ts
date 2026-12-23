import type { NextConfig } from "next";
import { PHASE_DEVELOPMENT_SERVER } from "next/constants";

// Production builds are plain static files in out/, served by the Cloudflare Worker (worker/).
// In development, /api/* goes to the same Worker running locally: `npm run worker:dev` (port 8787).
// POIARA_WORKER_PORT names another port: the V1 streams' end-to-end runs each have their own Worker (playwright.v1.config.ts).
// cacheComponents and partialPrefetching are off: Next doesn't support them with output: "export".
/** One name for this build, in the pages and in /version.json (src/release/check.ts). In process.env, so that Next's own worker processes agree. */
const release = (process.env.POIARA_RELEASE ??= process.env.GITHUB_SHA?.slice(0, 12) ?? `local-${Date.now().toString(36)}`);

export default function config(phase: string): NextConfig {
  const workerPort = /^\d{2,5}$/.test(process.env.POIARA_WORKER_PORT ?? "") ? process.env.POIARA_WORKER_PORT : "8787";
  if (phase === PHASE_DEVELOPMENT_SERVER)
    return { devIndicators: false, rewrites: async () => [{ source: "/api/:path*", destination: `http://127.0.0.1:${workerPort}/api/:path*` }] };
  return { devIndicators: false, output: "export", env: { POIARA_RELEASE: release }, images: { unoptimized: true } };
}
