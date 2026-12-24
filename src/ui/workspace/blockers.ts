import type { Check, CheckFix } from "@/feasibility/types";
import type { Derived } from "../derive";
import type { Tab } from "../state";

/** `fix`: one press puts it right (the check's own patch), wherever the blocker is shown. */
export type Blocker = { text: string; tab: Tab; fix?: CheckFix };

/**
 * What stops an export, each with the tab that fixes it. Replaces the wizard's step gating.
 * `checks` are the feasibility checks (src/feasibility): each "fail" with `blocks: true` is a blocker too, after the
 * core ones. `statusOf` (src/check/status.ts) counts these same blockers. Its text is the check's label and detail, and its tab is the fix's tab, or Check.
 */
export function exportBlockers(d: Pick<Derived, "project" | "enabled" | "issues" | "pinError">, checks: Check[] = []): Blocker[] {
  if (!d.project.parts.length || !d.enabled.length) return [{ text: "Your bot has no parts yet. Pick at least one feature.", tab: "bot" }];
  const out: Blocker[] = [];
  // Too few pins is one problem: when the pin check says so with its figures, it is not listed twice.
  if (d.pinError && !checks.some((c) => c.id === "f.pins" && c.status === "fail" && c.blocks)) out.push({ text: d.pinError, tab: "bot" });
  if (d.issues.length) {
    const more = d.issues.length - 1;
    out.push({ text: `The shape doesn't fit its parts: ${d.issues[0].message}${more ? ` (and ${more} more)` : ""}`, tab: "bot" });
  }
  for (const c of checks) if (c.status === "fail" && c.blocks) out.push({ text: `${c.label}: ${c.detail}`, tab: c.fix?.tab ?? "check", ...(c.fix?.patch ? { fix: c.fix } : {}) });
  return out;
}
