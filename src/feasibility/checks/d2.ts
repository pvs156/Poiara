/** Stream D2's feasibility checks. Every id starts with "d2.". Owner: stream D2. */
import { getPart } from "@/catalog/parts";
import { changeText, purchaseChanges } from "@/sourcing/changes";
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
  return [{ ...base, status: "pass", detail: "Every part you marked as bought is still in this design, in the right number." }];
};

const lower = (s: string) => s[0].toLowerCase() + s.slice(1);

export const checks: CheckProvider[] = [purchases];
