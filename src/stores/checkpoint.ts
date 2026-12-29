/**
 * Saving and restoring a version of the open design, for streams that are about to change it. Owner: stream B.
 * Callers must work when these return null / false: nothing was saved, or there was nothing to put back.
 */
import { openSource } from "@/model/designs";
import { useProject } from "@/model/store";
import { sameDesign } from "@/history/version";
import type { Version } from "@/history/types";
import { findVersion, saveAuto } from "./history";

export type CheckpointReason = "before-substitution" | "before-regeneration" | "before-template-reset" | "before-restore" | "before-import";

const LABEL: Record<CheckpointReason, string> = {
  "before-substitution": "Before swapping a part",
  "before-regeneration": "Before rebuilding the design",
  "before-template-reset": "Before going back to the template",
  "before-restore": "Before restoring a version",
  "before-import": "Before opening a project file",
};

/** Saves the open design now. Returns the new version's id, or null when nothing was saved (it is empty, or the browser refused). */
export function checkpoint(reason: CheckpointReason, label?: string, keep?: string[]): string | null {
  return saveAuto(openSource(useProject.getState()), label?.trim() || LABEL[reason], keep);
}

/** What the version saved just before a restore is called. */
const restoreLabel = (v: Pick<Version, "kind" | "label">) => `Before restoring ${v.kind === "auto" ? "an earlier version" : v.label}`;

/**
 * Puts that version's design back if its design is open, after saving what is there now. Only the design changes: the
 * guide, the install, the layout, purchases and everything else stay. False when there is nothing to do.
 */
export function restoreVersion(versionId: string): boolean {
  const v = findVersion(versionId);
  const now = openSource(useProject.getState());
  if (!v || v.designId !== now.id || sameDesign(v.snapshot, now.doc)) return false;
  checkpoint("before-restore", restoreLabel(v), [v.id]);
  useProject.getState().restore(v);
  return true;
}
