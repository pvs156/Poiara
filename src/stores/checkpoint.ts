/**
 * Saving and restoring a version of the open design, for streams that are about to change it. Owner: stream B.
 * This first version saves nothing: callers must work when it returns null / false.
 */
export type CheckpointReason = "before-substitution" | "before-regeneration" | "before-template-reset" | "before-restore" | "before-import";

/** Saves the open design now. Returns the new version's id, or null when nothing was saved. */
export const checkpoint: (reason: CheckpointReason, label?: string) => string | null = () => null;

/** Puts that version's design back if its design is open. Returns whether it did. */
export const restoreVersion: (versionId: string) => boolean = () => false;
