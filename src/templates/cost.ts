/** The cost line on a library card. Pure. Owner: stream A. */
import type { Template } from "@/catalog/templates";
import { estimateCost, formatUsd } from "@/cost/estimate";
import type { CostEstimate, CostInput } from "@/cost/types";
import { instantiateTemplate } from "./instantiate";

const LEFT_OUT = "excludes printer, filament, tools, shipping and tax";

/**
 * "about $40.60 in parts — US catalogue estimate; excludes …". Only the electronics and the connectors are counted,
 * whatever else the estimate has lines for. A part with no price is named, never counted as 0.
 */
export function partsCost(t: Template, estimate: (input: CostInput) => CostEstimate = estimateCost): string {
  const est = estimate({ doc: instantiateTemplate(t), inventory: [], pieceVolumesMm3: null });
  const parts = est.lines.filter((l) => l.group === "electronics" || l.group === "connectors");
  const priced = parts.filter((l) => l.fullCents !== null);
  const missing = parts.filter((l) => l.fullCents === null).map((l) => l.name);
  if (!priced.length) return `parts price not known yet — ${LEFT_OUT}`;
  const total = formatUsd(priced.reduce((a, l) => a + (l.fullCents ?? 0), 0));
  return `about ${total} in parts — ${est.basis}; ${LEFT_OUT}${missing.length ? `. Not counted, no price yet: ${missing.join(", ")}` : ""}`;
}
