import type { ProjectDoc, ShellParams } from "./project";

export type Readiness = "draft" | "invalid" | "experimental" | "tested";

/** A body style + sorted enabled-feature ids + sorted part ids that a real build has passed. */
export type TestedConfig = {
  styleId: string;
  features: string[];
  parts: string[];
  /** The sizes it was built at. With them, a design matches only at exactly the same sizes. Colour is not one. */
  params?: Omit<ShellParams, "color">;
  /** The build behind the entry: when, what was noted, and the library template and version it was made from. */
  evidence?: { builtOn: string; notes: string; templateId: string; templateVersion: number };
};

/**
 * Shipped empty. The owner adds an entry in a reviewed commit after a real build passes. An entry does not record the
 * wiring: a design with the same parts on other pins would match it. Settle that before the first entry
 * (docs/superpowers/v1/handoff/a.md, "Review round").
 */
export const TESTED_CONFIGS: TestedConfig[] = [];

export const READINESS_COPY: Record<Readiness, string> = {
  experimental: "Experimental — this combination hasn't been built and tested yet. The part sizes, print and wiring come from Poiara's catalogue, not from a finished build; check fit as you go.",
  invalid: "Not ready — fix the issues listed on the Export tab first.",
  draft: "Draft — describe your bot to start.",
  tested: "Tested — this combination has been built and checked.",
};

export const READINESS_LABEL: Record<Readiness, string> = { draft: "Draft", invalid: "Not ready", experimental: "Experimental", tested: "Tested" };

const same = (a: string[], b: string[]) => a.length === b.length && a.every((x, i) => x === b[i]);

const sameSizes = (want: TestedConfig["params"], have: ShellParams) => !want || (Object.keys(want) as (keyof typeof want)[]).every((k) => want[k] === have[k]);

/** Draft (no parts) > Invalid (fit issue or export blocker) > Tested (exact TESTED_CONFIGS match) > Experimental. */
export function readinessOf(doc: ProjectDoc, issues: unknown[], blockers: unknown[], tested: TestedConfig[] = TESTED_CONFIGS): Readiness {
  if (!doc.parts.length) return "draft";
  if (issues.length || blockers.length) return "invalid";
  const features = doc.features.filter((f) => f.enabled).map((f) => f.id).sort();
  const parts = doc.parts.map((p) => p.partId).sort();
  const matches = (t: TestedConfig) =>
    t.styleId === doc.shell.styleId && same([...t.features].sort(), features) && same([...t.parts].sort(), parts) && sameSizes(t.params, doc.shell.params);
  return tested.some(matches) ? "tested" : "experimental";
}
