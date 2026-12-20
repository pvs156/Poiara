/**
 * Fails the build if any static file is too big for Cloudflare (25 MiB per file; we keep a 1 MiB margin).
 * Usage: tsx scripts/check-asset-sizes.ts out [limitBytes]
 */
import { readdirSync, statSync } from "node:fs";
import { join, relative } from "node:path";

export const CLOUDFLARE_FILE_LIMIT = 24 * 1024 * 1024;

export function oversized(dir: string, limitBytes: number): { file: string; bytes: number }[] {
  const out: { file: string; bytes: number }[] = [];
  const walk = (d: string) => {
    for (const name of readdirSync(d)) {
      const p = join(d, name);
      const s = statSync(p);
      if (s.isDirectory()) walk(p);
      else if (s.size > limitBytes) out.push({ file: relative(dir, p), bytes: s.size });
    }
  };
  walk(dir);
  return out;
}

if (process.argv[1]?.endsWith("check-asset-sizes.ts")) {
  const dir = process.argv[2] ?? "out";
  const limit = Number(process.argv[3] ?? CLOUDFLARE_FILE_LIMIT);
  const big = oversized(dir, limit);
  for (const f of big) console.error(`Too big for Cloudflare: ${f.file} is ${(f.bytes / 1048576).toFixed(1)} MiB (limit ${(limit / 1048576).toFixed(0)} MiB)`);
  if (big.length) process.exit(1);
  console.log(`All files in ${dir} are under ${(limit / 1048576).toFixed(0)} MiB.`);
}
