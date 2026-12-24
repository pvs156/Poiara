/** Parts the builder already owns, and how they match a design. Pure types for src/stores/inventory.ts. Owner: stream D1. */
import { z } from "zod";
import { canBeOwned } from "@/catalog/roles";
import { PART_IDS, type PartId } from "@/model/ids";
import { softArray } from "@/model/v1/soft";

export const OwnedItemSchema = z.object({
  id: z.string().min(1),
  /** Parts that new designs use, and those of older bots: a row somebody saved is never dropped because the parts moved on. */
  partId: z.enum(PART_IDS).refine(canBeOwned),
  /** The builder's answer to each variant question for this part, by question id. */
  variant: z.record(z.string(), z.string()),
  qty: z.number().int().min(1),
  /** "I checked this against the part in my hand." */
  checked: z.boolean(),
  note: z.string().optional(),
  addedAt: z.string(),
  updatedAt: z.string(),
});
export type OwnedItem = z.infer<typeof OwnedItemSchema>;

export const MAX_OWNED_ITEMS = 500;
const firstOfEachId = (items: OwnedItem[]) => items.filter((x, i) => items.findIndex((y) => y.id === x.id) === i);
/** A bad row, or a second one with an id already taken, is dropped alone. */
export const InventoryStateSchema = z.object({ items: softArray(OwnedItemSchema, MAX_OWNED_ITEMS).transform(firstOfEachId) });
export type InventoryState = z.infer<typeof InventoryStateSchema>;
export const EMPTY_INVENTORY: InventoryState = { items: [] };

/** How the owned items cover one line of a design's parts list. `toBuy = required − reuse`. */
export type InventoryMatch = {
  partId: PartId;
  required: number;
  /** Owned, checked by the builder and fitting: these reduce what to buy. */
  reuse: number;
  /** Owned but not checked, or with a "not sure" answer: these do not reduce what to buy. */
  uncertain: number;
  /** Owned and checked, but a variant does not fit. */
  rejected: number;
  toBuy: number;
  reason?: string;
};
