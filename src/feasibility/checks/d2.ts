/** Stream D2's feasibility checks. Every id starts with "d2.". Owner: stream D2. */
import { getPart } from "@/catalog/parts";
import { partWord } from "@/catalog/substitutes";
import { changeText, purchaseChanges, settledNotes } from "@/sourcing/changes";
import { statusOf } from "@/sourcing/status";
import type { Check, CheckProvider } from "../types";

/** Whether what was bought still fits the design. It never blocks: the design is fine, the shopping is not. */
const purchases: CheckProvider = ({ doc, inventory }) => {
  if (!doc.parts.length) return [];
  const base = { id: "d2.purchases", group: "purchases", label: "Parts you bought", fix: { label: "Open Parts", tab: "parts" } } satisfies Omit<Check, "status" | "detail">;
  if (!Object.keys(doc.sourcing?.lines ?? {}).length)
    return [{ ...base, status: "unknown", detail: "Nothing is marked as ordered yet. Mark parts on the Parts tab as you buy them." }];
  const problems = [
    ...doc.parts.filter((l) => statusOf(doc.sourcing, l.partId) === "mismatch").map((l) => `${getPart(l.partId).name}: the one you received does not match`),
    ...purchaseChanges(doc, inventory).map((c) => `${getPart(c.partId).name}: ${lower(changeText(c).title)}`),
  ];
  if (problems.length) return [{ ...base, status: "fail", detail: `${problems.join("; ")}.` }];
  const notes = settledNotes(doc);
  if (notes.length) return [{ ...base, status: "pass", detail: ["Nothing you bought needs action.", ...notes].join(" ") }];
  return [{ ...base, status: "pass", detail: "Every part you marked as bought is still in this design, in the right number." }];
};

/**
 * The power budget (src/derive/budgets.ts) counts a part without a current figure as drawing nothing. The approved
 * 1.69-inch screen has none yet (docs/superpowers/v1/requests/d2-01.md): while one is in the design, say so.
 */
const powerFigure: CheckProvider = ({ doc }) => {
  const missing = doc.parts.filter((l) => getPart(l.partId).pins.some((p) => p.kind === "power") && !getPart(l.partId).power).map((l) => partWord(l.partId));
  if (!missing.length) return [];
  return [{ id: "d2.power-figure", group: "power", label: "Missing current figure", status: "unknown", detail: `There is no current figure for the ${missing.join(" and the ")} yet, so Poiara's power total leaves it out.` }];
};

const lower = (s: string) => s[0].toLowerCase() + s.slice(1);

export const checks: CheckProvider[] = [purchases, powerFigure];
