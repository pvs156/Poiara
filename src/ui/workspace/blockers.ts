import type { Derived } from "../derive";
import type { Tab } from "../state";

export type Blocker = { text: string; tab: Tab };

/** What stops an export, each with the tab that fixes it. Replaces the wizard's step gating. */
export function exportBlockers(d: Pick<Derived, "project" | "enabled" | "issues" | "pinError">): Blocker[] {
  if (!d.project.parts.length || !d.enabled.length) return [{ text: "Your bot has no parts yet. Pick at least one feature.", tab: "bot" }];
  const out: Blocker[] = [];
  if (d.pinError) out.push({ text: d.pinError, tab: "bot" });
  if (d.issues.length) {
    const more = d.issues.length - 1;
    out.push({ text: `The shape doesn't fit its parts: ${d.issues[0].message}${more ? ` (and ${more} more)` : ""}`, tab: "bot" });
  }
  return out;
}
