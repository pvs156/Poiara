/** Stream D2 filled in: part specs, swaps that really change the parts list, purchase badges and a shopping checklist. */
import type { PartId } from "@/model/ids";
import type { PartLine } from "@/model/project";
import type { PartSpec } from "@/catalog/partSpecs";
import type { Substitutes } from "@/model/v1/substitutes";
import type { StreamExt } from "@/ui/ext/types";
import type { PackContributor } from "@/export/contrib/types";
import type { CheckProvider } from "@/feasibility/types";
import { mark } from "./mark";

export const partSpec = (id: PartId): PartSpec | null => ({
  mustMatch: [`The listing names ${id}`],
  rejectIf: ["A different connector"],
  solder: id === "esp32s3-devkitc1" ? "may-need" : "none",
  specRev: 2,
  checks: [{ id: "label", text: "The label on the part matches the listing" }],
});

export const applySubstitutes = (parts: PartLine[], substitutes: Substitutes | undefined): PartLine[] => {
  if (!substitutes?.length) return parts;
  return parts.map((l) => {
    const swap = substitutes.find((s) => s.from === l.partId);
    return swap ? { ...l, partId: swap.to } : l;
  });
};

export const ext: StreamExt = {
  slots: {
    "parts.top": mark("d2:parts.top"),
    "parts.rowBadge": function Status({ row }) {
      return <span data-filled="d2:rowBadge">{`d2:status:${row.partId}`}</span>;
    },
    "parts.rowDetail": function Receive({ row }) {
      return <span data-filled="d2:rowDetail">{`d2:receive:${row.partId}`}</span>;
    },
    "guide.kitRow": function KitRow({ partId }) {
      return <span data-filled="d2:kitRow">{`d2:kit:${partId}`}</span>;
    },
  },
};
export const pack: PackContributor = { files: (ctx) => [{ path: "parts/shopping-checklist.html", data: `<!doctype html><title>${ctx.doc.parts.length} parts to buy</title>` }] };
export const checks: CheckProvider[] = [
  ({ doc }) => [{ id: "d2.purchases", group: "purchases", label: "Purchases", status: doc.sourcing ? "pass" : "unknown", detail: doc.sourcing ? "You marked what you ordered." : "Nothing marked as ordered." }],
];
