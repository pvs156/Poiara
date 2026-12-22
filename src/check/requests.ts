/** The "What you asked for" rows, from the requirements of the design as it is now. Pure. */
import { deriveFor } from "@/derive/design";
import { EXCLUSIONS, resolveFeatures } from "@/derive/resolve";
import type { Check, CheckFix } from "@/feasibility/types";
import type { ProjectDoc } from "@/model/project";
import { exclusionsOf, type ExclusionId } from "@/model/v1/brief";
import { requirementsOf, type Requirement } from "./requirements";

/** Takes out what goes against the exclusions: the features, their parts and wires, and what a rule would do with them. */
export function honourExclusions(doc: ProjectDoc): Partial<ProjectDoc> {
  const excluded = exclusionsOf(doc);
  const { features } = resolveFeatures(doc.features.filter((f) => f.enabled).map((f) => f.id), excluded);
  const change = deriveFor(doc, features, doc.shell.styleId);
  // FixButton says so and changes nothing.
  if (!features.length || change.refusals.length) throw new Error(change.refusals.join(" ") || "Nothing would be left.");
  if (!doc.behavior) return change.patch;
  const rules = doc.behavior.rules.map((r) => {
    const left = r.do.filter((a) => !(a.kind === "sound" && excluded.includes("sound")) && !(a.kind === "nod" && excluded.includes("motion")));
    return left.length === r.do.length ? r : left.length ? { ...r, do: left } : { ...r, on: false };
  });
  return { ...change.patch, behavior: { ...doc.behavior, rules } };
}

function fixFor(r: Requirement, doc: ProjectDoc): CheckFix {
  switch (r.kind) {
    case "exclusion":
      return { label: `Make it ${EXCLUSIONS[r.id.slice("exclude.".length) as ExclusionId].name} again`, patch: honourExclusions };
    case "rule":
      return { label: "Edit this rule", tab: "behavior", ruleId: r.id.slice("rule.".length) };
    case "feature":
      return { label: "Go to Bot", tab: "bot" };
    case "unsupported": {
      // By its words, not its place: the list may have changed by the time the button is pressed.
      const text = doc.unsupported[Number(r.id.slice("unsupported.".length))];
      return { label: "Drop this request", patch: (d) => ({ unsupported: d.unsupported.filter((u) => u !== text) }) };
    }
  }
}

const STATUS = { met: "pass", broken: "fail", unsupported: "fail", draft: "unknown", conflict: "unknown" } as const;

/** One row for each request. Without parts only the open ones: an empty design must not collect passes. */
export function requestChecks(doc: ProjectDoc): Check[] {
  return requirementsOf(doc)
    .filter((r) => doc.parts.length > 0 || r.status !== "met")
    .map((r): Check => ({
      id: `f.${r.id}`,
      group: "requirements",
      label: r.label,
      status: STATUS[r.status],
      detail: r.status === "unsupported" ? "Not supported; it is left out." : r.detail,
      // The origin is known only for what is kept in the brief with it.
      ...((r.kind === "exclusion" || r.kind === "rule") && r.origin ? { asked: { origin: r.origin, ...(r.said ? { said: r.said } : {}) } } : {}),
      ...(r.kind === "exclusion" ? { blocks: true } : {}),
      ...(r.status === "met" ? {} : { fix: fixFor(r, doc) }),
    }));
}
