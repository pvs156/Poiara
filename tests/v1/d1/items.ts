/** Owned parts for stream D1's tests: every variant question answered with a choice that fits, unless a test says otherwise. */
import { variantQuestions } from "@/catalog/variants";
import type { OwnedItem } from "@/inventory/types";
import type { PartId } from "@/model/ids";

export const AT = "2026-12-21T10:00:00.000Z";

export const fittingAnswers = (partId: PartId): Record<string, string> => Object.fromEntries(variantQuestions(partId).map((q) => [q.id, q.choices.find((c) => c.fit === "fits")!.id]));

let n = 0;
/** One checked, fitting owned part. */
export function owned(partId: PartId, over: Partial<OwnedItem> = {}): OwnedItem {
  return { id: `own-${++n}`, partId, variant: fittingAnswers(partId), qty: 1, checked: true, addedAt: AT, updatedAt: AT, ...over };
}
