import { variantQuestions } from "@/catalog/variants";
import type { OwnedItem } from "@/inventory/types";

export const checkedLabel = (i: Pick<OwnedItem, "checked">) => (i.checked ? "Checked by you" : "Not checked");

/** "Memory variant: N8R8 · USB connector: Two USB-C ports". An answer that is missing or unknown reads "Not sure". */
export function answersLine(i: Pick<OwnedItem, "partId" | "variant">): string {
  return variantQuestions(i.partId)
    .map((q) => `${q.label}: ${q.choices.find((c) => c.id === i.variant[q.id])?.label ?? "Not sure"}`)
    .join(" · ");
}
