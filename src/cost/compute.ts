/** How the cost estimate is worked out, in whole US cents. Pure. Owner: stream D1. (estimate.ts exports only its contract.) */
import { extrasFor } from "@/catalog/extras";
import { SPEECH_SERVER_LINE, usesSpeechServer } from "@/catalog/features";
import { PACK_SIZES, PRICE_CHECKED_ON } from "@/catalog/packs";
import { getPart } from "@/catalog/parts";
import { ADAPTER_LINE } from "@/derive/selectParts";
import { matchInventory } from "@/inventory/match";
import type { PartId } from "@/model/ids";
import type { PartLine, ProjectDoc } from "@/model/project";
import type { Costs } from "@/model/v1/costs";
import { acquiredQty } from "@/model/v1/sourcing";
import { MATERIAL_DENSITY_G_CM3, printerOf } from "@/print/profile";
import { unknownNames } from "./text";
import type { CostEstimate, CostInput, CostLine } from "./types";

/** The catalogue facts only the owner can supply (src/catalog/packs.ts). */
export type PriceFacts = { packSizes: Partial<Record<PartId, number>>; checkedOn: string | null };
const FACTS: PriceFacts = { packSizes: PACK_SIZES, checkedOn: PRICE_CHECKED_ON };

const cents = (usd: number) => Math.round(usd * 100);

/** A design never saves the same part twice, but an opened file might: one line per part keeps the keys unique. */
function merged(parts: PartLine[]): PartLine[] {
  const byId = new Map<PartId, PartLine>();
  for (const p of parts) byId.set(p.partId, { ...p, qty: p.qty + (byId.get(p.partId)?.qty ?? 0) });
  return [...byId.values()];
}

function partNote(doc: ProjectDoc, partId: PartId, packSize: number): string | undefined {
  if (packSize > 1) return undefined;
  if (partId === "wires-dupont-ff-20" && doc.pins.length) return `Your wiring uses ${doc.pins.length} wires. Check how many come in a pack before you order.`;
  if (partId === "screws-m2x8") return "Priced per screw. A shop may only sell a full bag.";
  return undefined;
}

/** One thing, bought once, at the builder's own figure. */
const once = (key: string, group: CostLine["group"], name: string, amount: number | null, note?: string): CostLine => ({
  key,
  group,
  name,
  qtyNeeded: 1,
  qtyAcquired: 0,
  packSize: 1,
  packsToBuy: 1,
  unitCents: amount,
  fullCents: amount,
  remainingCents: amount,
  source: amount === null ? "unknown" : "yours",
  ...(note ? { note } : {}),
});
const typed = (usd: number | undefined) => (usd === undefined ? null : cents(usd));

function printLine(doc: ProjectDoc, costs: Costs, volumesMm3: number[] | null): CostLine {
  if (costs.printing === "service") return once("print", "print", "Print service", typed(costs.serviceQuoteUsd), "What the service quotes for the printed pieces.");
  if (costs.printing !== "own") return once("print", "print", "Printing", null, "Choose how you will print the pieces.");
  if (!volumesMm3?.length) return once("print", "print", "Filament", null, "The weight shows once the 3D model is built.");
  const { material } = printerOf(doc);
  const grams = (volumesMm3.reduce((a, v) => a + v, 0) / 1000) * MATERIAL_DENSITY_G_CM3[material];
  const amount = costs.spoolUsd === undefined ? null : cents((grams / 1000) * costs.spoolUsd);
  return once("print", "print", "Filament", amount, `About ${grams < 10 ? grams.toFixed(1) : Math.round(grams)} g of ${material}, from solid volume, not sliced.`);
}

export function computeEstimate({ doc, inventory, pieceVolumesMm3 }: CostInput, facts: PriceFacts = FACTS): CostEstimate {
  const costs = doc.costs ?? {};
  const mine = costs.overrides?.[costs.supplier ?? "amazon"] ?? {};
  const base = { currency: "USD", basis: "US catalogue estimate", checkedOn: facts.checkedOn } as const;
  if (!doc.parts.length) return { ...base, lines: [], fullCents: 0, remainingCents: 0, unknown: [] };

  const parts = merged(doc.parts);
  const matches = matchInventory(parts, inventory);
  const lines: CostLine[] = parts.map(({ partId, qty }, i) => {
    const part = getPart(partId);
    const packSize = facts.packSizes[partId] ?? 1;
    const qtyAcquired = matches[i].reuse + acquiredQty(doc.sourcing, partId);
    const packsToBuy = Math.ceil(Math.max(0, qty - qtyAcquired) / packSize);
    const unitCents = cents(mine[partId] ?? part.price);
    const note = partNote(doc, partId, packSize);
    return {
      key: partId,
      group: part.category === "consumable" && partId !== "adapter-usbc-5v3a" ? "connectors" : "electronics",
      name: partId === "adapter-usbc-5v3a" ? ADAPTER_LINE : part.name,
      qtyNeeded: qty,
      qtyAcquired,
      packSize,
      packsToBuy,
      unitCents,
      fullCents: Math.ceil(qty / packSize) * unitCents,
      remainingCents: packsToBuy * unitCents,
      source: mine[partId] === undefined ? "catalog" : "yours",
      ...(note ? { note } : {}),
    };
  });

  for (const x of extrasFor(doc)) {
    const have = costs.haveExtras?.includes(x.id) ?? false;
    const line = once(x.id, "tools", x.name, typed(mine[x.id]), x.why);
    lines.push(have ? { ...line, qtyAcquired: 1, packsToBuy: 0, remainingCents: 0 } : line);
  }
  lines.push(printLine(doc, costs, pieceVolumesMm3));
  lines.push(once("shipping", "shipping", "Shipping", typed(costs.shippingUsd)));
  lines.push(once("tax", "tax", "Tax", typed(costs.taxUsd)));

  const running = (key: string, name: string, note: string) => lines.push({ ...once(key, "recurring", name, null, note), packsToBuy: 0 });
  running("wifi", "Wi-Fi", "The bot uses your own Wi-Fi.");
  if (usesSpeechServer(doc.features.filter((f) => f.enabled).map((f) => f.id))) running("speech-server", "Poiara's speech server", SPEECH_SERVER_LINE);

  const sum = (k: "fullCents" | "remainingCents") => lines.reduce((a, l) => a + (l[k] ?? 0), 0);
  const estimate: CostEstimate = { ...base, lines, fullCents: sum("fullCents"), remainingCents: sum("remainingCents"), unknown: [] };
  return { ...estimate, unknown: unknownNames(estimate, "full") };
}
