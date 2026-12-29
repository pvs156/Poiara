/** Taking, comparing and putting back versions of a design. Pure. Owner: stream B. */
import { PACK_SIZES, SOLD_BY } from "@/catalog/packs";
import { bomRows } from "@/derive/selectParts";
import { getPart } from "@/catalog/parts";
import { newProject, type PartLine, type ProjectDoc } from "@/model/project";
import { DESIGN_KEYS, designSnapshot, revisionOf, type DesignSnapshot } from "@/model/v1/revision";
import type { Version, VersionKind } from "./types";

/** Automatic versions kept per design; the oldest go first. Every other kind stays until the person deletes it. */
export const AUTO_LIMIT = 20;
/** Versions pinned to something that happened outside the app: files exported, a bot installed, parts bought. */
export const PINNED_KINDS = ["printed", "installed", "bought"] as const satisfies readonly VersionKind[];
export type PinnedKind = (typeof PINNED_KINDS)[number];
export const isPinned = (kind: VersionKind): kind is PinnedKind => (PINNED_KINDS as readonly VersionKind[]).includes(kind);

/** The keys a restore puts back. The layout is recorded once per design and never changed, so it is not one of them. */
const RESTORED_KEYS = DESIGN_KEYS.filter((k) => k !== "layout");

/** A snapshot as a whole doc, for the functions that take one. */
const asDoc = (s: DesignSnapshot): ProjectDoc => ({ ...newProject(""), layout: undefined, ...s });

/** Sold by the pack, at a catalogue price far below what one costs: the cost estimate doesn't count it, so neither does history. */
const unpriced = ({ partId }: Pick<PartLine, "partId">) => SOLD_BY[partId] === "pack" && PACK_SIZES[partId] === undefined;

/** The names of the parts that partsCents leaves out. */
export const notCounted = (parts: Pick<PartLine, "partId">[]): string[] => [...new Set(parts.filter(unpriced).map((l) => getPart(l.partId).name))];

/** The catalogue total for these parts, in US cents: what the Parts tab counts, without the builder's own prices. */
export function partsCents(parts: PartLine[]): number {
  return Math.round(bomRows(parts.filter((l) => !unpriced(l)), "US").reduce((sum, r) => sum + r.total, 0) * 100);
}

export function capture(design: DesignSnapshot | ProjectDoc, meta: Pick<Version, "id" | "designId" | "createdAt" | "kind" | "label" | "designName">): Version {
  const doc = asDoc(design);
  return { ...meta, snapshot: designSnapshot(doc), revision: revisionOf(doc), partsCents: partsCents(doc.parts) };
}

/** `doc` with the snapshot's design in place of its own. Nothing outside the design changes, nor does the layout. */
export function withDesign(doc: ProjectDoc, snapshot: DesignSnapshot): ProjectDoc {
  const from = designSnapshot(asDoc(snapshot));
  const out: Record<string, unknown> = { ...doc };
  for (const k of RESTORED_KEYS) {
    if (from[k] === undefined) delete out[k];
    else out[k] = from[k];
  }
  return out as ProjectDoc;
}

/** The bot as it was in a version, to look at: the design, without the script that was written for the one on show. */
export const asItWas = (doc: ProjectDoc, snapshot: DesignSnapshot): ProjectDoc => ({ ...withDesign(doc, snapshot), sim: undefined });

/** Restoring a version: its design, with the firmware status cleared. */
export function restoreInto(doc: ProjectDoc, version: Pick<Version, "snapshot">): ProjectDoc {
  return { ...withDesign(doc, version.snapshot), firmware: { status: "none", files: {} } };
}

/** JSON with sorted keys and undefined left out, so equal values always give equal text. */
export function canonical(v: unknown): string {
  return (
    JSON.stringify(v, (_k, x: unknown) =>
      x && typeof x === "object" && !Array.isArray(x) ? Object.fromEntries(Object.entries(x).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))) : x,
    ) ?? "null"
  );
}

type Design = DesignSnapshot | ProjectDoc;
/** Would restoring one over the other change anything? */
export function sameDesign(a: Design, b: Design): boolean {
  return a === b || RESTORED_KEYS.every((k) => a[k] === b[k] || canonical(a[k]) === canonical(b[k]));
}

/** Whether going from one to the other changes what was bought, wired or printed: parts (not their descriptions), pins or shell. */
export function touchesBuild(a: Design, b: Design): boolean {
  const build = (d: Design) => canonical([d.parts.map((l) => [l.partId, l.qty]), d.pins, d.shell]);
  return build(a) !== build(b);
}

/** No parts and no features: nothing worth a version. */
export function isEmptyDesign(d: Design): boolean {
  return d.parts.length === 0 && !d.features.some((f) => f.enabled);
}

/** The versions a design still points at: the way back from each part swap. */
export const versionsInUse = (d: Pick<Design, "substitutes">): string[] => (d.substitutes ?? []).flatMap((s) => s.checkpoint ?? []);

/**
 * The versions to keep, from a newest-first list: every one that isn't automatic, and at most AUTO_LIMIT automatic
 * ones. `inUse` are ids the design still points at (a part swap's way back): the others go before them.
 */
export function prune(versions: Version[], inUse: string[] = []): Version[] {
  let extra = versions.filter((v) => v.kind === "auto").length - AUTO_LIMIT;
  if (extra <= 0) return versions;
  const drop = new Set<string>();
  for (let i = versions.length - 1; i >= 0 && extra > 0; i--) {
    const v = versions[i];
    if (v.kind !== "auto" || inUse.includes(v.id)) continue;
    drop.add(v.id);
    extra--;
  }
  return versions.filter((v) => !drop.has(v.id));
}
