/** What My Workshop can be asked to open in "Parts I have": the strings passed to openWorkshop(). */
import { getPart } from "@/catalog/parts";
import type { OwnedItem } from "@/inventory/types";
import { PART_IDS, type PartId } from "@/model/ids";

export const addRequest = (partId: PartId) => `parts:${partId}`;
export const editRequest = (itemId: string) => `parts:edit:${itemId}`;

export type FormTarget = { mode: "add"; partId?: PartId } | { mode: "edit"; id: string };

/** The form a request opens, or null for the plain list: another section's request, or a part that cannot be recorded or is gone. */
export function targetOf(request: string | null, items: OwnedItem[]): FormTarget | null {
  if (request?.startsWith("parts:edit:")) {
    const id = request.slice("parts:edit:".length);
    return items.some((i) => i.id === id) ? { mode: "edit", id } : null;
  }
  const partId = PART_IDS.find((id) => request === addRequest(id));
  return partId && getPart(partId).approved ? { mode: "add", partId } : null;
}
