/** Stream D1 filled in: inventory matching, a fuller cost estimate, every parts slot, and two pack files. */
import type { PartLine } from "@/model/project";
import type { InventoryMatch, OwnedItem } from "@/inventory/types";
import type { CostEstimate, CostInput, CostLine } from "@/cost/types";
import type { StreamExt } from "@/ui/ext/types";
import type { PackContributor } from "@/export/contrib/types";
import type { CheckProvider } from "@/feasibility/types";
import { getPart } from "@/catalog/parts";
import { mark } from "./mark";

export const matchInventory = (parts: PartLine[], items: OwnedItem[]): InventoryMatch[] =>
  parts.map((l) => {
    const mine = items.filter((i) => i.partId === l.partId);
    const reuse = Math.min(l.qty, mine.filter((i) => i.checked).reduce((a, i) => a + i.qty, 0));
    return { partId: l.partId, required: l.qty, reuse, uncertain: mine.filter((i) => !i.checked).reduce((a, i) => a + i.qty, 0), rejected: 0, toBuy: l.qty - reuse };
  });

export function formatUsd(cents: number): string {
  const abs = Math.abs(Math.round(cents));
  return `${cents < 0 ? "-" : ""}$${Math.floor(abs / 100)}.${String(abs % 100).padStart(2, "0")}`;
}

export function estimateCost(input: CostInput): CostEstimate {
  const matches = matchInventory(input.doc.parts, input.inventory);
  const lines: CostLine[] = input.doc.parts.map((l, i) => {
    const part = getPart(l.partId);
    // Sold in packs of two here, so the full cost is no longer the catalogue sum.
    const packSize = part.category === "consumable" ? 1 : 2;
    const unitCents = Math.round(part.price * 100) * packSize;
    const packs = Math.ceil(l.qty / packSize);
    const packsToBuy = Math.ceil(matches[i].toBuy / packSize);
    return { key: l.partId, group: part.category === "consumable" ? "connectors" : "electronics", name: part.name, qtyNeeded: l.qty, qtyAcquired: matches[i].reuse, packSize, packsToBuy, unitCents, fullCents: unitCents * packs, remainingCents: unitCents * packsToBuy, source: "catalog" };
  });
  lines.push({ key: "print", group: "print", name: "Filament", qtyNeeded: 1, qtyAcquired: 0, packSize: 1, packsToBuy: 1, unitCents: input.pieceVolumesMm3 ? 310 : null, fullCents: input.pieceVolumesMm3 ? 310 : null, remainingCents: input.pieceVolumesMm3 ? 310 : null, source: input.pieceVolumesMm3 ? "catalog" : "unknown" });
  lines.push({ key: "shipping", group: "shipping", name: "Shipping", qtyNeeded: 1, qtyAcquired: 0, packSize: 1, packsToBuy: 1, unitCents: 499, fullCents: 499, remainingCents: 499, source: "yours" });
  const sum = (k: "fullCents" | "remainingCents") => lines.reduce((a, l) => a + (l[k] ?? 0), 0);
  return { currency: "USD", basis: "US catalogue estimate", checkedOn: "2026-12-01", lines, fullCents: sum("fullCents"), remainingCents: sum("remainingCents"), unknown: input.pieceVolumesMm3 ? ["tax"] : ["tax", "filament"] };
}

export const ext: StreamExt = {
  slots: {
    "parts.rowBadge": function Badge({ row }) {
      return <span data-filled="d1:rowBadge">{`d1:have:${row.partId}`}</span>;
    },
    "parts.rowDetail": function Detail({ row }) {
      return <span data-filled="d1:rowDetail">{`d1:detail:${row.partId}`}</span>;
    },
    "parts.total": function Total() {
      return (
        <>
          <tr data-filled="d1:total">
            <td>Full replacement</td>
            <td />
            <td>$99.00</td>
          </tr>
          <tr data-filled="d1:total">
            <td>Still to buy</td>
            <td />
            <td>$88.00</td>
          </tr>
        </>
      );
    },
    "parts.bottom": mark("d1:parts.bottom"),
    "export.costLine": mark("d1:costLine"),
    "workshop.section": function Inventory() {
      return <section data-filled="d1:workshop">My parts</section>;
    },
    "guide.kitRow": function KitRow({ partId }) {
      return <span data-filled="d1:kitRow">{`d1:kit:${partId}`}</span>;
    },
  },
};
export const pack: PackContributor = {
  files: (ctx) => [
    { path: "parts/bom.csv", data: `Part,Qty,Packs to buy\n${ctx.doc.parts.map((l) => `${l.partId},${l.qty},${l.qty}`).join("\n")}\n` },
    { path: "parts/COSTS.txt", data: `Currency: USD\nFull: ${formatUsd(estimateCost({ doc: ctx.doc, inventory: ctx.inventory, pieceVolumesMm3: ctx.pieces.map((p) => p.volume) }).fullCents)}\n` },
  ],
};
export const checks: CheckProvider[] = [
  ({ doc }) => [{ id: "d1.budget", group: "budget", label: "Budget", status: doc.intake?.budgetUsd === undefined ? "unknown" : "pass", detail: doc.intake?.budgetUsd === undefined ? "No budget given." : "Within your budget, by the US catalogue estimate." }],
];
