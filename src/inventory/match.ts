/** Which owned parts a design can reuse. Pure. Owner: stream D1. This first version reuses nothing. */
import type { PartLine } from "@/model/project";
import type { InventoryMatch, OwnedItem } from "./types";

/** One match per parts line, in the same order. It never changes the parts list. */
export const matchInventory: (parts: PartLine[], items: OwnedItem[]) => InventoryMatch[] = (parts) =>
  parts.map((l) => ({ partId: l.partId, required: l.qty, reuse: 0, uncertain: 0, rejected: 0, toBuy: l.qty }));
