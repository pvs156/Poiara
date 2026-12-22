/** parts/COSTS.txt: the estimate in words, from the same figures as the screens and bom.csv. Pure. Owner: stream D1. */
import { COUNTRIES } from "@/catalog/regions";
import type { ProjectDoc } from "@/model/project";
import { allowanceOf, allowanceText } from "./allowance";
import { formatUsd } from "./money";
import { FULL_MEANS, GROUPS, GROUP_LABEL, REMAINING_MEANS, RUNNING_MEANS, basisLine, headline, SUPPLIER_NAME, sourceText, unknownNames } from "./text";
import type { CostEstimate, CostLine } from "./types";

const money = (cents: number | null) => (cents === null ? "unknown" : formatUsd(cents));

function lineText(l: CostLine, doc: ProjectDoc): string {
  const note = l.note ? ` ${l.note}` : "";
  if (l.group === "recurring") return `- ${l.name}.${note}`;
  const counts = l.qtyNeeded > 1 || l.qtyAcquired > 0 ? ` (need ${l.qtyNeeded}, have or ordered ${l.qtyAcquired})` : "";
  if (l.source === "unknown") return `- ${l.name}: price unknown${l.qtyAcquired ? ", and you have or ordered it" : ""}.${note}`;
  return `- ${l.name}${counts}: full ${money(l.fullCents)}, remaining ${money(l.remainingCents)}. ${sourceText(l, doc)}.${note}`;
}

export function costsText(doc: ProjectDoc, e: CostEstimate, designName: string): string {
  const region = doc.region ?? "US";
  const title = `What it costs: ${designName.replace(/\s+/g, " ").trim()}`;
  const missing = unknownNames(e, "full");
  const usd = doc.intake?.budgetUsd;
  const budget = typeof usd === "number" ? allowanceOf(e, usd) : null;
  return [
    title,
    "=".repeat(title.length),
    "",
    headline(e),
    "",
    "Currency: US dollars (USD)",
    `Buying in: ${COUNTRIES.find((c) => c.code === region)?.name ?? region}`,
    `Prices from: ${SUPPLIER_NAME[doc.costs?.supplier ?? "amazon"]}, where you typed your own. Every other part has the US reference price, or none.`,
    `Basis: ${basisLine(e, region)}`,
    "",
    `Full replacement: ${formatUsd(e.fullCents)}`,
    `  ${FULL_MEANS}`,
    `Remaining: ${formatUsd(e.remainingCents)}`,
    `  ${REMAINING_MEANS}`,
    `Not in these totals: ${missing.length ? missing.join(", ") : "nothing is missing except running costs"}`,
    ...(budget ? ["", `Your budget: ${allowanceText(budget)}`, ...(budget.unpriced.length ? [`  Still to pay for, without a price: ${budget.unpriced.join(", ")}`] : [])] : []),
    ...GROUPS.flatMap((g) => {
      const lines = e.lines.filter((l) => l.group === g);
      return lines.length ? ["", g === "recurring" ? `${GROUP_LABEL[g]}. ${RUNNING_MEANS}` : GROUP_LABEL[g], ...lines.map((l) => lineText(l, doc))] : [];
    }),
    "",
  ].join("\n");
}
