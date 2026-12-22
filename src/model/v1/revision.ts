/**
 * Which keys of a ProjectDoc are "the design", and two short labels for it. Pure. This file may import ./project;
 * ./project never imports this file.
 */
import type { z } from "zod";
import { ProjectDocSchema, type ProjectDoc } from "../project";
import { layoutOf } from "../built";

/** The keys that make up the design. Versions, undo and revisions cover exactly these; a patch to any of them bumps `rev`. */
export const DESIGN_KEYS = ["prompt", "features", "unsupported", "parts", "pins", "shell", "layout", "template", "substitutes", "behavior", "brief"] as const;
export type DesignSnapshot = Pick<ProjectDoc, (typeof DESIGN_KEYS)[number]>;

/** Validates a stored snapshot (history versions, device records). */
export const DesignSnapshotSchema: z.ZodType<DesignSnapshot> = ProjectDocSchema.pick({
  prompt: true,
  features: true,
  unsupported: true,
  parts: true,
  pins: true,
  shell: true,
  layout: true,
  template: true,
  substitutes: true,
  behavior: true,
  brief: true,
});

/** A deep copy of the design keys. A key the design does not have is left out. */
export function designSnapshot(doc: ProjectDoc): DesignSnapshot {
  const out: Record<string, unknown> = {};
  for (const k of DESIGN_KEYS) if (doc[k] !== undefined) out[k] = doc[k];
  return JSON.parse(JSON.stringify(out)) as DesignSnapshot;
}

/** JSON with object keys sorted and undefined left out, so the same design always gives the same text. */
function stable(v: unknown): string {
  if (Array.isArray(v)) return `[${v.map((x) => stable(x === undefined ? null : x)).join(",")}]`;
  if (v && typeof v === "object")
    return `{${Object.keys(v)
      .filter((k) => (v as Record<string, unknown>)[k] !== undefined)
      .sort()
      .map((k) => `${JSON.stringify(k)}:${stable((v as Record<string, unknown>)[k])}`)
      .join(",")}}`;
  return JSON.stringify(v) ?? "null";
}

/** FNV-1a over a string, as 8 hex digits: the same hash as src/guide/progress.ts. */
function hash(s: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h.toString(16).padStart(8, "0");
}

const byText = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);

/** What you buy, print and wire. Order, roles, colour, and when a swap was made are left out. */
function buildFacts(doc: ProjectDoc): unknown {
  const sizes = Object.fromEntries(Object.entries(doc.shell.params).filter(([k]) => k !== "color"));
  return {
    parts: doc.parts.map((l) => `${l.partId}×${l.qty}`).sort(byText),
    pins: doc.pins.map((p) => `${p.partId}.${p.partPin}→${p.boardPin}`).sort(byText),
    style: doc.shell.styleId,
    sizes,
    layout: layoutOf(doc),
    substitutes: (doc.substitutes ?? []).map((s) => `${s.from}→${s.to}`),
  };
}

/**
 * A label for what you buy, print and wire: parts (id, qty), pins, style, sizes without colour, layout, substitutes.
 * "b" + 8 hex. A label and a change detector, not security.
 */
export function buildRevisionOf(doc: ProjectDoc): string {
  return `b${hash(stable(buildFacts(doc)))}`;
}

/** buildRevisionOf's inputs plus the enabled features and the behavior: what gets installed. "r" + 8 hex. */
export function revisionOf(doc: ProjectDoc): string {
  const features = doc.features.filter((f) => f.enabled).map((f) => f.id).sort(byText);
  return `r${hash(stable({ build: buildFacts(doc), features, behavior: doc.behavior ?? null }))}`;
}
