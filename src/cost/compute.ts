/** How the cost estimate is worked out, in whole US cents. Pure. Owner: stream D1. (estimate.ts exports only its contract.) */
import { extrasFor } from "@/catalog/extras";
import { SPEECH_SERVER_LINE, usesSpeechServer } from "@/catalog/features";
import { PACK_SIZES, PRICE_CHECKED_ON, SOLD_BY } from "@/catalog/packs";
import { getPart } from "@/catalog/parts";
import { isCharger } from "@/catalog/roles";
import { ADAPTER_LINE } from "@/derive/selectParts";
import { leftToBuy } from "@/inventory/fit";
import { matchInventory } from "@/inventory/match";
import type { PartId } from "@/model/ids";
import type { PartLine, ProjectDoc } from "@/model/project";
import type { Costs } from "@/model/v1/costs";
import { wiresNeeded } from "@/sourcing/need";
import { acquiredQty } from "@/model/v1/sourcing";
import { MATERIAL_DENSITY_G_CM3, printerOf } from "@/print/profile";
import { unknownNames } from "./text";
import { formatUsd } from "./money";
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

/** What to know about a part sold by the pack or the bag. `priced`: the builder gave a price for a whole one. */
function soldByNote(soldBy: CostLine["soldBy"], qty: number, price: number, priced: boolean): string | undefined {
  if (soldBy === "bag") return priced ? `Counted as one full bag, so pick a bag with at least ${qty} screws.` : `Counted at ${formatUsd(price)} each. Shops often sell only a full bag: type what the bag costs.`;
  if (soldBy !== "pack") return undefined;
  return priced ? undefined : `The US price of ${formatUsd(price)} is far below what a pack costs, so it is not counted.`;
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
    const own = mine[partId];
    const known = facts.packSizes[partId];
    const soldBy = known === undefined ? SOLD_BY[partId] : undefined;
    // Your price for a bag buys one bag, which must hold all this design needs.
    const packSize = known ?? (soldBy === "bag" && own !== undefined ? qty : 1);
    const ordered = acquiredQty(doc.sourcing, partId);
    const qtyAcquired = matches[i].reuse + ordered;
    const packsToBuy = Math.ceil(leftToBuy(matches[i], ordered) / packSize);
    const unitCents = own !== undefined ? cents(own) : soldBy === "pack" ? null : cents(part.price);
    const wires = wiresNeeded(doc, partId);
    const note = wires ? `Your wiring uses ${wires} loose wires. Check how many come in a pack before you order.` : soldByNote(soldBy, qty, cents(part.price), own !== undefined);
    return {
      key: partId,
      group: part.category === "consumable" && !isCharger(partId) ? "connectors" : "electronics",
      name: partId === "adapter-usbc-5v3a" ? ADAPTER_LINE : part.name,
      qtyNeeded: qty,
      qtyAcquired,
      packSize,
      packsToBuy,
      unitCents,
      fullCents: unitCents === null ? null : Math.ceil(qty / packSize) * unitCents,
      // With nothing left to buy, nothing is left to pay, whatever the price.
      remainingCents: packsToBuy === 0 ? 0 : unitCents === null ? null : packsToBuy * unitCents,
      source: own !== undefined ? "yours" : unitCents === null ? "unknown" : "catalog",
      ...(soldBy ? { soldBy } : {}),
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
