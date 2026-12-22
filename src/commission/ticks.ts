/** Taking ticks back. Pure. */
import type { ProjectDoc } from "@/model/project";
import { isBuilt } from "@/model/built";

/** A stamp no step's fingerprint can equal: the tick is on record, but the step shows as not done. */
export const CLEARED = "cleared";

/**
 * Unticks these steps. A design counts as built once its install step or a later one is ticked, and a built design is
 * never changed on load (src/model/built.ts): when taking a tick away would make it look unbuilt, the tick stays on
 * record with a stamp that matches nothing, so the step still shows as not done. Empty when none of them is ticked.
 */
export function clearTicks(doc: ProjectDoc, ids: string[]): Partial<Pick<ProjectDoc, "guide">> {
  const gone = doc.guide.completed.filter((id) => ids.includes(id) && doc.guide.stamps?.[id] !== CLEARED);
  if (!gone.length) return {};
  const stamps = { ...doc.guide.stamps };
  for (const id of gone) delete stamps[id];
  const guide = { ...doc.guide, completed: doc.guide.completed.filter((id) => !gone.includes(id)), stamps };
  if (!isBuilt(doc) || isBuilt({ ...doc, guide })) return { guide };
  return { guide: { ...doc.guide, stamps: { ...stamps, ...Object.fromEntries(gone.map((id) => [id, CLEARED])) } } };
}
