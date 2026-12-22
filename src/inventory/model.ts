/** Adding, changing and removing owned parts. Pure: the caller brings the id and the time. Owner: stream D1. */
import { EMPTY_INVENTORY, InventoryStateSchema, MAX_OWNED_ITEMS, OwnedItemSchema, type InventoryState, type OwnedItem } from "./types";

/** What the builder fills in; the id and the times are added on save. */
export type OwnedDraft = Pick<OwnedItem, "partId" | "variant" | "qty" | "checked"> & { note?: string };

function itemFrom(draft: OwnedDraft, rest: Pick<OwnedItem, "id" | "addedAt" | "updatedAt">): OwnedItem | null {
  const { partId, variant, qty, checked } = draft;
  const note = draft.note?.trim();
  // Checked with the schema the store reads with, so nothing is saved that a reload would drop.
  const parsed = OwnedItemSchema.safeParse({ partId, variant, qty, checked, ...(note ? { note } : {}), ...rest });
  return parsed.success ? parsed.data : null;
}

export const isFull = (s: InventoryState): boolean => s.items.length >= MAX_OWNED_ITEMS;

/** Returns the same state when the draft is not valid or the list is full. */
export function addItem(s: InventoryState, draft: OwnedDraft, at: { id: string; now: string }): InventoryState {
  const item = isFull(s) ? null : itemFrom(draft, { id: at.id, addedAt: at.now, updatedAt: at.now });
  return item ? { items: [...s.items, item] } : s;
}

/** Keeps the id and the day it was added. Returns the same state when the draft is not valid or the part is gone. */
export function updateItem(s: InventoryState, id: string, draft: OwnedDraft, now: string): InventoryState {
  const old = s.items.find((i) => i.id === id);
  const item = old && itemFrom(draft, { id, addedAt: old.addedAt, updatedAt: now });
  return item ? { items: s.items.map((i) => (i.id === id ? item : i)) } : s;
}

export function removeItem(s: InventoryState, id: string): InventoryState {
  return { items: s.items.filter((i) => i.id !== id) };
}

/** Reads a saved inventory: a bad row is dropped, the rest are kept, and anything else is an empty list. */
export function readInventory(raw: unknown): InventoryState {
  const parsed = InventoryStateSchema.safeParse(raw);
  return parsed.success ? parsed.data : EMPTY_INVENTORY;
}
