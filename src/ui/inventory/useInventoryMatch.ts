"use client";
import { matchInventory } from "@/inventory/match";
import type { InventoryMatch, OwnedItem } from "@/inventory/types";
import type { PartId } from "@/model/ids";
import { useProject } from "@/model/store";
import { useInventory } from "@/stores/inventory";

/** How the builder's own parts cover this part in the open design (null when the design does not use it), and the owned parts themselves. */
export function useInventoryMatch(partId: PartId): { match: InventoryMatch | null; items: OwnedItem[] } {
  const parts = useProject((s) => s.project.parts);
  const items = useInventory((s) => s.data.items);
  return { match: matchInventory(parts, items).find((m) => m.partId === partId) ?? null, items };
}
