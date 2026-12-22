/** Writes the contributors' files into the pack, each stream held to its own paths. Pure (no store, no UI). */
import type JSZip from "jszip";
import { STREAM_IDS, type StreamId } from "@/model/v1/streams";
import type { StreamContributor } from "./index";
import type { PackContext } from "./types";

/**
 * The paths each stream may write. A path ending in "/" is a folder: anything inside it. Streams A, B, C, H and I
 * write nothing in V1 (H owns guide.html through src/guide/offlineHtml.ts; the firmware folder stays addFirmware's).
 */
export const PACK_PATHS: Record<StreamId, string[]> = {
  a: [],
  b: [],
  c: [],
  d1: ["parts/bom.csv", "parts/COSTS.txt"],
  d2: ["parts/shopping-checklist.html"],
  e: ["print/"],
  f: ["FEASIBILITY.txt"],
  g: ["behavior/", "sim/"],
  h: [],
  i: [],
};

export function mayWrite(stream: StreamId, path: string): boolean {
  if (!path || path.startsWith("/") || path.endsWith("/") || path.split("/").some((seg) => seg === "" || seg === "." || seg === "..")) return false;
  return PACK_PATHS[stream].some((allowed) => (allowed.endsWith("/") ? path.startsWith(allowed) : path === allowed));
}

export class PackPathError extends Error {
  constructor(public stream: StreamId, public path: string) {
    super(`Stream ${stream}'s pack contributor may not write "${path}". It may write: ${PACK_PATHS[stream].join(", ") || "nothing"}.`);
    this.name = "PackPathError";
  }
}

const inTests = () => typeof process !== "undefined" && process.env.NODE_ENV === "test";

/**
 * Adds every contributor's files to `zip`, in stream order, after the core files: a file with the path of a core
 * file replaces it. Returns one line per contributor that was left out.
 * - A contributor that throws (or rejects) is skipped and named; the pack is still made.
 * - A path outside the stream's own is a programming error: with `strict` (the default in tests) it throws
 *   PackPathError; otherwise that contributor is skipped and named. Either way none of its files are written.
 */
export async function addContributions(zip: JSZip, ctx: PackContext, contributors: StreamContributor[], opts: { strict?: boolean } = {}): Promise<string[]> {
  const strict = opts.strict ?? inTests();
  const errors: string[] = [];
  for (const stream of STREAM_IDS)
    for (const c of contributors.filter((x) => x.stream === stream)) {
      try {
        const files = await c.pack.files(ctx);
        const bad = files.find((f) => !mayWrite(stream, f.path));
        if (bad) throw new PackPathError(stream, bad.path);
        for (const f of files) zip.file(f.path, f.data);
      } catch (err) {
        if (err instanceof PackPathError && strict) throw err;
        errors.push(`Stream ${stream}: ${err instanceof Error ? err.message : String(err)}`);
      }
    }
  return errors;
}
