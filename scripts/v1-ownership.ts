/**
 * Checks that a V1 stream's branch touches only the paths that stream owns (docs/superpowers/v1/ownership.json).
 * Run it before every commit:   npx tsx scripts/v1-ownership.ts <id>
 *
 * It compares everything since the foundation commit: commits on the branch, staged and unstaged edits, and new
 * files not yet added. The foundation commit is the last one that changed docs/superpowers/v1/FOUNDATION;
 * `--base <ref>` or POIARA_V1_BASE names another.
 */
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";

export const STREAMS = ["a", "b", "c", "d1", "d2", "e", "f", "g", "h", "i"] as const;
export type Stream = (typeof STREAMS)[number];
export type Ownership = { marker: string; ignored: string[]; generic: string[]; streams: Record<Stream, string[]>; foundation: string[] };

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

export function loadOwnership(file = path.join(ROOT, "docs/superpowers/v1/ownership.json")): Ownership {
  return JSON.parse(readFileSync(file, "utf8")) as Ownership;
}

/** A pattern as a RegExp: ** is any depth (including none), * is anything within one path segment. */
export function globToRegExp(glob: string): RegExp {
  let re = "";
  for (let i = 0; i < glob.length; i++) {
    const c = glob[i];
    if (c === "*" && glob[i + 1] === "*") {
      re += ".*";
      i++;
    } else if (c === "*") re += "[^/]*";
    else re += c.replace(/[.+?^${}()|[\]\\]/g, "\\$&");
  }
  return new RegExp(`^${re}$`);
}

/** True when the patterns own the path: some pattern matches it and no "!" pattern takes it back out. */
export function matches(patterns: string[], file: string): boolean {
  const hit = (p: string) => globToRegExp(p).test(file);
  return patterns.filter((p) => !p.startsWith("!")).some(hit) && !patterns.filter((p) => p.startsWith("!")).some((p) => hit(p.slice(1)));
}

/** Every pattern a stream owns: its own list, and the generic paths with its id filled in. */
export function patternsFor(o: Ownership, stream: Stream): string[] {
  return [...o.streams[stream], ...o.generic.map((g) => g.replace(/<id>/g, stream))];
}

/** Who owns a path: a stream, "foundation" (frozen, written by the foundation), or null (frozen, as it was). */
export function ownerOf(o: Ownership, file: string): Stream | "foundation" | null {
  const stream = STREAMS.find((s) => matches(patternsFor(o, s), file));
  if (stream) return stream;
  return matches(o.foundation, file) ? "foundation" : null;
}

/** The changed paths this stream does not own, each with who does. */
export function violations(o: Ownership, stream: Stream, changed: string[]): { file: string; owner: string }[] {
  const mine = patternsFor(o, stream);
  return [...new Set(changed)]
    .filter((f) => f && !o.ignored.includes(f) && !matches(mine, f))
    .sort()
    .map((file) => {
      const owner = ownerOf(o, file);
      return { file, owner: owner === null ? "frozen" : owner === "foundation" ? "frozen (foundation)" : `stream ${owner}` };
    });
}

const git = (...args: string[]) => execFileSync("git", args, { cwd: ROOT, encoding: "utf8" }).trim();

/** The foundation commit: the last one that changed the marker file. */
export function foundationCommit(o: Ownership): string {
  const sha = git("log", "-1", "--format=%H", "--", o.marker);
  if (!sha) throw new Error(`No commit has ${o.marker}: this branch does not contain the V1 foundation. Pass --base <ref>.`);
  return sha;
}

/** Everything that differs from `base`: committed, staged, unstaged, and untracked files that are not ignored. */
export function changedSince(base: string): string[] {
  const tracked = git("diff", "--name-only", "--no-renames", base).split("\n");
  const untracked = git("ls-files", "--others", "--exclude-standard").split("\n");
  return [...tracked, ...untracked].filter(Boolean);
}

function main(argv: string[]): number {
  const id = argv.find((a) => !a.startsWith("--") && argv[argv.indexOf(a) - 1] !== "--base");
  if (!id || !(STREAMS as readonly string[]).includes(id)) {
    console.error(`Usage: npx tsx scripts/v1-ownership.ts <id> [--base <ref>]\n<id> is one of: ${STREAMS.join(", ")}`);
    return 2;
  }
  const o = loadOwnership();
  const baseArg = argv.includes("--base") ? argv[argv.indexOf("--base") + 1] : process.env.POIARA_V1_BASE;
  const base = baseArg ? git("rev-parse", "--verify", `${baseArg}^{commit}`) : foundationCommit(o);
  const changed = changedSince(base);
  const bad = violations(o, id as Stream, changed);
  if (bad.length) {
    console.error(`Stream ${id} touches ${bad.length} path${bad.length === 1 ? "" : "s"} it does not own (since ${base.slice(0, 7)}):`);
    for (const v of bad) console.error(`  ${v.file}   (${v.owner})`);
    console.error(`\nEdit only your own paths. If a frozen file is wrong, write docs/superpowers/v1/requests/${id}-NN.md instead.`);
    return 1;
  }
  console.log(`Stream ${id}: ${changed.filter((f) => !o.ignored.includes(f)).length} changed path(s) since ${base.slice(0, 7)}, all its own.`);
  return 0;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) process.exit(main(process.argv.slice(2)));
