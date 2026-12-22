/** Undoing a swap by re-deriving the design without it, for when its saved version can't be used. Pure. Owner: stream D2. */
import { invalidateFor } from "@/commission/invalidate";
import { deriveFor } from "@/derive/design";
import type { ProjectDoc } from "@/model/project";
import type { Substitute } from "@/model/v1/substitutes";
import { designMark } from "./mark";

/** Whether the design is still exactly as the swap left it, so the version saved before it loses no edits. */
export const unchangedSince = (doc: ProjectDoc, swap: Substitute): boolean => swap.mark !== undefined && swap.mark === designMark(doc);

/**
 * The design without this swap: parts and pins re-derived, the body grown if the old part needs it, every later edit
 * kept. {} when it is refused; `refusals` then says why.
 */
export function switchBackPatch(doc: ProjectDoc, swap: Substitute, invalidate = invalidateFor): { patch: Partial<ProjectDoc>; refusals: string[]; note: string | null } {
  const rest = (doc.substitutes ?? []).filter((s) => s.from !== swap.from);
  const enabled = doc.features.filter((f) => f.enabled).map((f) => f.id);
  const { patch, refusals, note } = deriveFor({ ...doc, substitutes: rest }, enabled, doc.shell.styleId);
  if (refusals.length) return { patch: {}, refusals, note: null };
  const { parts, pins, firmware, shell } = patch;
  return {
    patch: { parts, pins, firmware, ...(shell ? { shell } : {}), substitutes: rest.length ? rest : undefined, ...invalidate(doc, [swap.from, swap.to]) },
    refusals: [],
    note,
  };
}
