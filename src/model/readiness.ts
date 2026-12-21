import type { ProjectDoc } from "./project";

export type Readiness = "draft" | "invalid" | "experimental" | "tested";

/** A body style + sorted enabled-feature ids + sorted part ids that a real build has passed. */
export type TestedConfig = { styleId: string; features: string[]; parts: string[] };

/** Shipped empty. The owner adds an entry in a reviewed commit after a real build passes. */
export const TESTED_CONFIGS: TestedConfig[] = [];

export const READINESS_COPY: Record<Readiness, string> = {
  experimental: "Experimental — this combination hasn't been built and tested yet. The parts, print and wiring come from datasheets; check fit as you go.",
  invalid: "Not ready — fix the issues on the Bot tab first.",
  draft: "Draft — describe your bot to start.",
  tested: "Tested — this combination has been built and checked.",
};

export const READINESS_LABEL: Record<Readiness, string> = { draft: "Draft", invalid: "Not ready", experimental: "Experimental", tested: "Tested" };

const same = (a: string[], b: string[]) => a.length === b.length && a.every((x, i) => x === b[i]);

/** Draft (no parts) > Invalid (fit issue or export blocker) > Tested (exact TESTED_CONFIGS match) > Experimental. */
export function readinessOf(doc: ProjectDoc, issues: unknown[], blockers: unknown[], tested: TestedConfig[] = TESTED_CONFIGS): Readiness {
  if (!doc.parts.length) return "draft";
  if (issues.length || blockers.length) return "invalid";
  const features = doc.features.filter((f) => f.enabled).map((f) => f.id).sort();
  const parts = doc.parts.map((p) => p.partId).sort();
  return tested.some((t) => t.styleId === doc.shell.styleId && same([...t.features].sort(), features) && same([...t.parts].sort(), parts)) ? "tested" : "experimental";
}
