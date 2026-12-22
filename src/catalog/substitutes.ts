/**
 * The approved alternatives, one entry per pair of parts. Pure data and one lookup. Owner: stream D2.
 * The list is empty until item 6 adds the owner's approved entry; every part then reads "No approved alternative yet".
 */
import type { PartId } from "@/model/ids";

export type SubstituteOption = {
  from: PartId;
  to: PartId;
  /** What the builder is told it is. It must not read as if anyone had built with it. */
  label: string;
  /** Where the claim that it fits comes from. */
  evidence: "datasheet";
  note: string;
};

export const SUBSTITUTES: SubstituteOption[] = [];

export const NO_SUBSTITUTE = "No approved alternative yet. Buy the exact part above.";

/** The approved alternative to a part, or the reason there is none, in words. */
export function substituteFor(partId: PartId, registry: SubstituteOption[] = SUBSTITUTES): SubstituteOption | string {
  return registry.find((s) => s.from === partId) ?? NO_SUBSTITUTE;
}
