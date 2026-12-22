/** The cost estimate. Pure. Owner: stream D1. This first version is the catalogue sum of the parts. */
import { getPart } from "@/catalog/parts";
import { ADAPTER_LINE } from "@/derive/selectParts";
import type { CostEstimate, CostInput, CostLine } from "./types";

/** "$42.10". Cents are always shown, so every surface matches to the cent. */
export function formatUsd(cents: number): string {
  const sign = cents < 0 ? "-" : "";
  const abs = Math.abs(Math.round(cents));
  return `${sign}$${Math.floor(abs / 100)}.${String(abs % 100).padStart(2, "0")}`;
}

export function estimateCost(input: CostInput): CostEstimate {
  const lines: CostLine[] = input.doc.parts.map((l) => {
    const part = getPart(l.partId);
    const unitCents = Math.round(part.price * 100);
    const cents = unitCents * l.qty;
    return {
      key: l.partId,
      group: part.category === "consumable" ? "connectors" : "electronics",
      name: l.partId === "adapter-usbc-5v3a" ? ADAPTER_LINE : part.name,
      qtyNeeded: l.qty,
      qtyAcquired: 0,
      packSize: 1,
      packsToBuy: l.qty,
      unitCents,
      fullCents: cents,
      remainingCents: cents,
      source: "catalog",
    };
  });
  const total = lines.reduce((a, l) => a + (l.fullCents ?? 0), 0);
  return { currency: "USD", basis: "US catalogue estimate", checkedOn: null, lines, fullCents: total, remainingCents: total, unknown: ["shipping", "tax"] };
}
