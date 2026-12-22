/** The budget and soldering rows. They take their prices and part specs as arguments, so both can be proved before the real ones land. Pure. */
import { getPart } from "@/catalog/parts";
import { partSpec } from "@/catalog/partSpecs";
import { estimateCost, formatUsd } from "@/cost/estimate";
import { unknownNames } from "@/cost/text";
import type { CostEstimate } from "@/cost/types";
import type { Check, CheckContext, CheckFix } from "@/feasibility/types";
import type { ProjectDoc } from "@/model/project";
import { budgetState, type PriceFn } from "./budget";
import { listOf, partList, upper } from "./words";

export const GO_PARTS: CheckFix = { label: "Go to Parts", tab: "parts" };

/** The costs worth a name in the row, as the estimate calls them. The rest are the tools and supplies the cost panel lists. */
const BIG_COSTS = ["shipping", "tax", "printing", "print service", "filament"];
/** What the estimate leaves out: every one by name, or the big ones and a count when there are more than four. */
function leftOut(unknown: string[]): string {
  if (unknown.length <= 4 && unknown.some((u) => BIG_COSTS.includes(u))) return listOf(unknown);
  const big = unknown.filter((u) => BIG_COSTS.includes(u));
  const rest = unknown.length - big.length;
  return listOf([...big, ...(rest ? [`${rest} other ${rest === 1 ? "item" : "items"}`] : [])]);
}

/** What the amount still to pay leaves out. The estimate's own list also has what the builder already has, which costs nothing more. */
function stillUnknown(estimate: CostEstimate): string[] {
  const due = new Set(unknownNames(estimate, "remaining"));
  const have = new Set(unknownNames(estimate, "full").filter((name) => !due.has(name)));
  return estimate.unknown.filter((name) => !have.has(name));
}

export function budgetCheck({ doc, inventory, pieces }: CheckContext, price: PriceFn = estimateCost): Check {
  const base = { id: "f.budget", group: "budget", label: "Budget" } as const;
  const state = budgetState({ doc, inventory, pieceVolumesMm3: pieces ? pieces.map((p) => p.volume) : null }, price);
  if (state.kind === "none") return { ...base, status: "unknown", detail: "You haven't set a budget, so there is nothing to compare the estimate with." };
  const { estimate, budgetCents } = state;
  const cost = `${formatUsd(estimate.remainingCents)} (${estimate.basis})`;
  const unknown = stillUnknown(estimate);
  const left = unknown.length ? `, not counting ${leftOut(unknown)}` : "";
  if (state.kind === "over") return { ...base, status: "fail", detail: `What you still need costs about ${cost}, ${formatUsd(estimate.remainingCents - budgetCents)} over your ${formatUsd(budgetCents)} budget${left}.` };
  return { ...base, status: "pass", detail: `What you still need costs about ${cost}, within your ${formatUsd(budgetCents)} budget${left}.` };
}

/** What the answer to "Can you solder?" means for a part whose pins may come loose. */
const LOOSE_PINS: Record<"yes" | "no" | "unknown" | "unasked", string> = {
  yes: "you said you can solder, so loose pins are fine, but check what the listing says",
  no: "you said you can't solder, so pick a listing that says the pins are already soldered",
  unknown: "you're not sure you can solder, so pick a listing that says the pins are already soldered",
  unasked: "check that the listing says the pins are already soldered",
};

export function solderingCheck(doc: ProjectDoc, spec: typeof partSpec = partSpec): Check {
  const base = { id: "f.soldering", group: "soldering", label: "Soldering" } as const;
  // Wires, screws and the adapter have nothing to solder, so a missing spec says nothing about them.
  const ids = [...new Set(doc.parts.map((l) => l.partId))].filter((id) => getPart(id).category !== "consumable");
  const needs = ids.filter((id) => spec(id)?.solder === "needs");
  const may = ids.filter((id) => spec(id)?.solder === "may-need");
  const noSpec = ids.filter((id) => !spec(id));
  const can = doc.intake?.canSolder;
  const need = `${upper(partList(needs))} ${needs.length === 1 ? "needs" : "need"} soldering`;
  if (needs.length && can === "no") return { ...base, status: "fail", detail: `${need}, and you said you can't solder.`, fix: GO_PARTS };
  if (needs.length && can !== "yes") return { ...base, status: "unknown", detail: `${need}, and ${can === "unknown" ? "you're not sure" : "you haven't said"} whether you can solder.` };
  if (may.length) return { ...base, status: "unknown", detail: `${upper(partList(may))} may come with loose pins: ${LOOSE_PINS[can ?? "unasked"]}.`, fix: GO_PARTS };
  if (noSpec.length) return { ...base, status: "unknown", detail: `Poiara doesn't know whether ${partList(noSpec)} ${noSpec.length === 1 ? "comes" : "come"} with the pins soldered: ${LOOSE_PINS[can ?? "unasked"]}.`, fix: GO_PARTS };
  if (needs.length) return { ...base, status: "pass", detail: `${need}, and you said you can solder.` };
  return { ...base, status: "pass", detail: "The part specs ask for no soldering." };
}
