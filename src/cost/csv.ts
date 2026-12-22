/** parts/bom.csv: the parts list with what everything costs, from the same estimate as the screens. Pure. Owner: stream D1. */
import { bomRows } from "@/derive/selectParts";
import type { ProjectDoc } from "@/model/project";
import { GROUP_LABEL, sourceText, unknownNames } from "./text";
import type { CostEstimate } from "./types";

const HEAD = ["Part", "Group", "Qty", "Acquired", "Pack size", "Packs to buy", "Unit price (US)", "Full (US)", "Remaining (US)", "Price source", "Amazon", "AliExpress", "Notes"];

const cell = (v: string | number) => {
  const s = String(v);
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};
/** A plain number, so a spreadsheet can add the column up. */
const money = (cents: number | null) => (cents === null ? "unknown" : (cents / 100).toFixed(2));

export function costCsv(doc: ProjectDoc, e: CostEstimate): string {
  const parts = bomRows(doc.parts, doc.region ?? "US");
  const lines = e.lines.map((l) => {
    const part = parts.find((r) => r.partId === l.key);
    const notes = [part?.role, l.note].filter(Boolean).join(". ");
    return [l.name, GROUP_LABEL[l.group], l.qtyNeeded, l.qtyAcquired, l.soldBy === "bag" && l.source === "yours" ? `${l.packSize} or more` : l.packSize, l.packsToBuy, money(l.unitCents), money(l.fullCents), money(l.remainingCents), sourceText(l, doc), part?.links[0].url ?? "", part?.links[1].url ?? "", notes];
  });
  const missing = unknownNames(e, "full");
  const total = ["Total", "", "", "", "", "", "", money(e.fullCents), money(e.remainingCents), "", "", "", missing.length ? `Not included: ${missing.join(", ")}` : ""];
  return [HEAD, ...lines, total].map((row) => row.map(cell).join(",")).join("\n");
}
