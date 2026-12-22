/**
 * Applies a design's approved part swaps to a freshly derived parts list. Pure. Owner: stream D2.
 * This is the only way an unapproved part enters a new parts list.
 * Must not import src/derive/design.ts (which calls this).
 */
import type { PartLine } from "@/model/project";
import type { Substitutes } from "@/model/v1/substitutes";

/** Each `from` line becomes its `to` part, in place. Swaps are applied in order; one to a part already in the list is skipped. */
export const applySubstitutes: (parts: PartLine[], substitutes: Substitutes | undefined) => PartLine[] = (parts, substitutes) =>
  (substitutes ?? []).reduce(
    (lines, s) => (lines.some((l) => l.partId === s.to) ? lines : lines.map((l) => (l.partId === s.from ? { ...l, partId: s.to } : l))),
    parts,
  );
