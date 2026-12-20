import type { NextConfig } from "next";
import { PHASE_DEVELOPMENT_SERVER } from "next/constants";

// Production builds are plain static files in out/, served by the Cloudflare Worker (worker/).
// In development, /api/* goes to the same Worker running locally: `npm run worker:dev` (port 8787).
// cacheComponents and partialPrefetching are off: Next doesn't support them with output: "export".
export default function config(phase: string): NextConfig {
  if (phase === PHASE_DEVELOPMENT_SERVER)
    return { devIndicators: false, rewrites: async () => [{ source: "/api/:path*", destination: "http://127.0.0.1:8787/api/:path*" }] };
  return { devIndicators: false, output: "export", images: { unoptimized: true } };
}
