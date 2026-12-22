/** What a message came to when the AI could not be reached, and whether sending it again is safe. Pure. */
import { applyEdits, EDITED_KEYS } from "@/chat/edits";
import { planEdits } from "@/chat/plan";
import { chatRules } from "@/chat/rules";
import { FEATURES } from "@/catalog/features";
import { requirementsOf } from "@/check/requirements";
import { STYLES } from "@/geometry/styles";
import type { ProjectDoc } from "@/model/project";

export type Understood = { understood: string[]; open: string[]; conflicts: string[] };

export function understoodOf(doc: ProjectDoc): Understood {
  const reqs = requirementsOf(doc);
  const line = (r: (typeof reqs)[number]) => `${r.label}: ${r.detail}`;
  const parts = doc.parts.length > 0;
  return {
    understood: [
      ...(parts ? [`${STYLES[doc.shell.styleId].name} body`] : []),
      ...reqs.filter((r) => r.status === "met").map((r) => r.label),
      ...doc.features.filter((f) => f.enabled).map((f) => FEATURES[f.id].name),
      ...(doc.printer ? [doc.printer.name] : []),
      ...(typeof doc.intake?.budgetUsd === "number" ? [`$${doc.intake.budgetUsd} budget`] : []),
    ],
    open: reqs.filter((r) => r.status === "draft" || r.status === "unsupported").map(line),
    conflicts: reqs.filter((r) => r.status === "conflict" || r.status === "broken").map(line),
  };
}

/**
 * The same words can go again when they would change nothing here any more: everything in them is in the design, or none
 * of it was understood. "Make it wider" would widen it twice, and a rule that was moved by hand would come back.
 */
export function canRetry(message: string, doc: ProjectDoc): boolean {
  if (!doc.parts.length) return true;
  const { edits, which } = planEdits(message, doc, chatRules(message, doc).edits, "rules");
  if (which || !edits.length) return true;
  const { doc: after, name } = applyEdits(doc, edits);
  return name === undefined && EDITED_KEYS.every((k) => JSON.stringify(after[k]) === JSON.stringify(doc[k]));
}
