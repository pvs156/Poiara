/** The words around the figures, written once so the Parts tab, the Export tab and the build pack say the same. Pure. Owner: stream D1. */
import { getPart } from "@/catalog/parts";
import { buyLinks, type Country } from "@/catalog/regions";
import type { PartId } from "@/model/ids";
import type { ProjectDoc } from "@/model/project";
import { formatUsd } from "./money";
import type { CostEstimate, CostLine } from "./types";

export const GROUPS: CostLine["group"][] = ["electronics", "connectors", "tools", "print", "shipping", "tax", "recurring"];
export const GROUP_LABEL: Record<CostLine["group"], string> = {
  electronics: "Electronics",
  connectors: "Wires and screws",
  tools: "Tools and supplies",
  print: "Printing",
  shipping: "Shipping",
  tax: "Tax",
  recurring: "Running costs",
};

export const FULL_MEANS = "To build it from nothing.";
export const REMAINING_MEANS = "After what you have or ordered.";
export const RUNNING_MEANS = "Not in the totals.";

export type Supplier = "amazon" | "aliexpress";
/** "Amazon.in" or "AliExpress". */
export function storeName(supplier: Supplier, region: Country = "US"): string {
  const [amazon, aliexpress] = buyLinks({ search: "", aliSearch: "" }, region);
  return (supplier === "aliexpress" ? aliexpress : amazon).label;
}

/** Whose price it is, without a country: the price stays as typed when the design's country changes. */
export const SUPPLIER_NAME: Record<Supplier, string> = { amazon: "Amazon", aliexpress: "AliExpress" };

/** Where a line's price comes from. */
export function sourceText(line: CostLine, doc: Pick<ProjectDoc, "costs" | "region">): string {
  if (line.source === "catalog") return "US reference price";
  if (line.source === "unknown") return "Price unknown";
  const perStore = line.group === "electronics" || line.group === "connectors" || line.group === "tools";
  return perStore ? `Your price for ${SUPPLIER_NAME[doc.costs?.supplier ?? "amazon"]}` : "Your figure";
}

/** What kind of money this is, wherever a total shows. */
export function basisLine(e: CostEstimate, region: Country = "US"): string {
  const checked = e.checkedOn ? `prices checked on ${e.checkedOn}` : "prices not yet checked against a store";
  return ["US dollars", e.basis, checked, ...(region === "US" ? [] : ["local price, shipping and import charges not included"])].join(" · ");
}

/** "Small screwdriver" → "small screwdriver", but "USB-C data cable" stays. */
const inSentence = (name: string) => (/^[A-Z][a-z]/.test(name) ? name[0].toLowerCase() + name.slice(1) : name);
/** A line's name inside a list. The wires' own name has commas in it. */
const inList = (l: CostLine) => (l.key === "wires-dupont-ff-20" ? "jumper wires" : inSentence(l.name));
/** Shipping and tax first: nearly every build has them, and nobody can look them up here. */
const ORDER: CostLine["group"][] = ["shipping", "tax", "print", "tools", "electronics", "connectors"];

function unknownLines(e: CostEstimate, total: "full" | "remaining"): CostLine[] {
  const missing = e.lines.filter((l) => (total === "full" ? l.fullCents : l.remainingCents) === null);
  return ORDER.flatMap((g) => missing.filter((l) => l.group === g));
}

/** What that total leaves out because nobody knows its price. Running costs are never in a total, so never here. */
export const unknownNames = (e: CostEstimate, total: "full" | "remaining"): string[] => unknownLines(e, total).map(inList);

/** " + unknown: shipping, tax, printing, tools", or nothing when that total is complete. Tools are named together here; the lists name each. */
export function plusUnknown(e: CostEstimate, total: "full" | "remaining"): string {
  const names = new Set(unknownLines(e, total).map((l) => (l.group === "tools" ? "tools" : inList(l))));
  return names.size ? ` + unknown: ${[...names].join(", ")}` : "";
}

/** "US estimate $38.15 + unknown: shipping, tax, printing, tools": what is left to pay, never without what it leaves out. */
export const headline = (e: CostEstimate): string => `US estimate ${formatUsd(e.remainingCents)}${plusUnknown(e, "remaining")}`;

/** Why the parts table's own column, which always shows the catalogue's US prices, does not add up to the full total. Empty when it does. */
export function tableGap(e: CostEstimate): string {
  const parts = e.lines.filter((l) => l.group === "electronics" || l.group === "connectors");
  const left = parts.filter((l) => l.fullCents === null).map((l) => `Leaves out the ${formatUsd(Math.round(getPart(l.key as PartId).price * 100) * l.qtyNeeded)} above for ${inList(l)}: a pack costs more.`);
  return [...(parts.some((l) => l.source === "yours") ? ["Uses your own prices, not the US prices above."] : []), ...left].join(" ");
}

/** The Export tab's line: both totals. What the full one leaves out is named only when it leaves out more. */
export function bothTotals(e: CostEstimate): string {
  const extra = plusUnknown(e, "full");
  return `Remaining: ${headline(e)}. Full replacement: ${formatUsd(e.fullCents)}${extra === plusUnknown(e, "remaining") ? "" : extra}.`;
}

/** One group's subtotals. A group with no known price says so instead of $0.00. */
export function subtotal(e: CostEstimate, groups: CostLine["group"][]): string {
  const lines = e.lines.filter((l) => groups.includes(l.group));
  const known = lines.filter((l) => l.fullCents !== null);
  if (!known.length) return "Price unknown";
  const sum = (k: "fullCents" | "remainingCents") => formatUsd(known.reduce((a, l) => a + (l[k] ?? 0), 0));
  const missing = lines.length - known.length;
  return `Full ${sum("fullCents")} · Remaining ${sum("remainingCents")}${missing ? ` + ${missing} unknown` : ""}`;
}
