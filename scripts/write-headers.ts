/**
 * Writes out/_headers, which Cloudflare reads with the site's files: npx tsx scripts/write-headers.ts <out>
 * It runs after `next build`, because the Content-Security-Policy names every inline script of a page by its hash.
 * The API's replies get theirs in worker/src/index.ts.
 */
import { createHash } from "node:crypto";
import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";

/** Cloudflare ignores the rest of a longer line, which would quietly take the policy away. */
export const LINE_LIMIT = 2000;

/** Every page under `dir` by the address Cloudflare serves it at, with its inline scripts, once each. */
export function pageScripts(dir: string): Record<string, string[]> {
  const pages = readdirSync(dir, { recursive: true, encoding: "utf8" }).filter((f) => f.endsWith(".html")).sort();
  return Object.fromEntries(pages.map((page) => [`/${page.replace(/(^|\/)index\.html$|\.html$/, "")}`, inlineScripts(dir, page)]));
}

function inlineScripts(dir: string, page: string): string[] {
  const found = new Set<string>();
  for (const [, attrs, code] of readFileSync(join(dir, page), "utf8").matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/g))
    if (!/\bsrc=/.test(attrs) && !/\btype="application\/(ld\+)?json"/.test(attrs)) found.add(code);
  return [...found];
}

const policy = (parts: Record<string, string[]>) => Object.entries(parts).map(([k, v]) => [k, ...v].join(" ")).join("; ");
const SELF = "'self'";

/** Each page's rule names its own inline scripts only: all of them together don't fit on one line. None is in the
 * rule for every address: Cloudflare joins the two at "/", even with "!", and a browser then obeys the stricter. */
export function headersFile(pages: Record<string, string[]>): string {
  const hashes = (scripts: string[]) => scripts.map((s) => `'sha256-${createHash("sha256").update(s).digest("base64")}'`);
  const page = (scripts: string[]) => policy({
    "default-src": [SELF],
    "script-src": [SELF, ...hashes(scripts)],
    // React and the 3D labels write style attributes.
    "style-src": [SELF, "'unsafe-inline'"],
    // data: the guide's stills. blob: what the 3D view makes.
    "img-src": [SELF, "data:", "blob:"],
    "font-src": [SELF],
    "connect-src": [SELF],
    "worker-src": [SELF],
    "object-src": ["'none'"],
    "base-uri": ["'none'"],
    "form-action": [SELF],
    "frame-ancestors": ["'none'"],
  });
  // A policy on a script file counts only when that file runs as a worker: here, the 3D builder. Its CAD engine is
  // WebAssembly that makes small functions from text as it starts.
  const worker = policy({ "default-src": ["'none'"], "script-src": [SELF, "'unsafe-eval'", "'wasm-unsafe-eval'"], "connect-src": [SELF] });
  const file = `# Written by scripts/write-headers.ts after each build.

/*
  X-Content-Type-Options: nosniff
  X-Frame-Options: DENY
  Referrer-Policy: strict-origin-when-cross-origin
  Permissions-Policy: serial=(self), publickey-credentials-get=(self), publickey-credentials-create=(self), camera=(), microphone=(), geolocation=(), payment=()

${Object.entries(pages)
  .map(([path, scripts]) => `${path}\n  Content-Security-Policy: ${page(scripts)}\n`)
  .join("\n")}
/_next/static/*
  ! Cache-Control
  Content-Security-Policy: ${worker}
  Cache-Control: public, max-age=31536000, immutable

/version.json
  ! Cache-Control
  Cache-Control: no-store
`;
  const long = file.split("\n").find((l) => l.length >= LINE_LIMIT);
  if (long) throw new Error(`A line of _headers is over Cloudflare's 2,000 characters: ${long.slice(0, 60)}…`);
  return file;
}

export function writeHeaders(dir: string): void {
  writeFileSync(join(dir, "_headers"), headersFile(pageScripts(dir)));
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const dir = process.argv[2] ?? "out";
  writeHeaders(dir);
  console.log(`Wrote ${join(dir, "_headers")}`);
}
