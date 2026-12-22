/** Which owned parts a design can reuse. Pure: it reads the parts list and never changes it. Owner: stream D1. */
import type { PartLine } from "@/model/project";
import { classifyItem, type ItemFit } from "./fit";
import type { InventoryMatch, OwnedItem } from "./types";

/** One match per parts line, in the same order. `toBuy = required − reuse`; uncertain and rejected parts never lower it. */
export function matchInventory(parts: PartLine[], items: OwnedItem[]): InventoryMatch[] {
  /** Fitting parts already given to an earlier line of the same part. */
  const used = new Map<string, number>();
  return parts.map(({ partId, qty: required }) => {
    const count = { fits: 0, uncertain: 0, rejected: 0 };
    const reasons: Partial<Record<ItemFit["kind"], string>> = {};
    for (const item of items) {
      if (item.partId !== partId) continue;
      const { kind, reason } = classifyItem(item);
      count[kind] += item.qty;
      reasons[kind] ??= reason;
    }
    const taken = used.get(partId) ?? 0;
    const reuse = Math.min(required, count.fits - taken);
    used.set(partId, taken + reuse);
    const toBuy = required - reuse;
    const reason = toBuy > 0 ? (reasons.uncertain ?? reasons.rejected) : undefined;
    return { partId, required, reuse, uncertain: count.uncertain, rejected: count.rejected, toBuy, ...(reason ? { reason } : {}) };
  });
}
