"use client";
/** Making a swap and undoing it: each reads the open design at the press and changes it in one step. */
import { SUBSTITUTES, partWord } from "@/catalog/substitutes";
import { invalidateFor } from "@/commission/invalidate";
import type { PartId } from "@/model/ids";
import { useProject } from "@/model/store";
import type { Substitute } from "@/model/v1/substitutes";
import { checkpoint, restoreVersion } from "@/stores/checkpoint";
import { previewSubstitute, substitutePatch } from "@/substitution/preview";
import { switchBackPatch, unchangedSince } from "@/substitution/switchBack";

/** Saves a version, then swaps the part. Returns why not, or [] when it is done. */
export function makeSwap(from: PartId): string[] {
  const { project, set } = useProject.getState();
  const preview = previewSubstitute(project, from, SUBSTITUTES, { at: new Date().toISOString() });
  if (preview.refusals.length) return preview.refusals;
  const version = checkpoint("before-substitution", `Before the swap to the ${partWord(preview.option!.to)}`);
  set(substitutePatch(preview, version));
  return [];
}

/**
 * Puts the old part back: the version saved before the swap when the design has not changed since, otherwise (or when
 * that version is gone) a re-derive that keeps every later edit.
 */
export function undoSwap(swap: Substitute): { refusals: string[]; note: string | null } {
  const { project, set } = useProject.getState();
  if (swap.checkpoint && unchangedSince(project, swap) && restoreVersion(swap.checkpoint)) {
    // The parts changed hands again, so their wires and checks need another look.
    const recheck = invalidateFor(useProject.getState().project, [swap.from, swap.to]);
    if (Object.keys(recheck).length) set(recheck);
    return { refusals: [], note: null };
  }
  const { patch, refusals, note } = switchBackPatch(project, swap);
  if (!refusals.length) set(patch);
  return { refusals, note };
}
