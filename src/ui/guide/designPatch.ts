/** Writing to a design by its id, whichever design is open by then, and the guide's reaction to an install. */
import { useProject } from "@/model/store";
import { currentId } from "@/stores/history";
import type { ProjectDoc } from "@/model/project";
import { invalidateAfterInstall } from "@/commission/afterInstall";

/**
 * Applies `make(doc)` to the design `designId`. The store's `set` only reaches the open design; another one is replaced in
 * the list, marked changed the way `markInstalled` marks it. Nothing happens for a design that is gone, or an empty patch.
 */
export function patchDesign(designId: string, make: (doc: ProjectDoc) => Partial<ProjectDoc>, at = new Date().toISOString()): void {
  const id = currentId(designId); // the account may have given it a new one meanwhile
  const s = useProject.getState();
  const design = s.designs.find((d) => d.id === id);
  if (!design) return;
  const patch = make(design.doc);
  if (!Object.keys(patch).length) return;
  if (id === s.openId) return s.set(patch);
  s.apply({ openId: s.openId, designs: s.designs.map((d) => (d.id === id ? { ...d, doc: { ...d.doc, ...patch }, updatedAt: at, dirty: true } : d)) });
}

/** An install finished: what the bot answered before it, and the Test step, need rechecking, on the design it was for. */
export function onInstalled(payload: { designId: string; at: string; revision?: string }): void {
  patchDesign(payload.designId, (doc) => invalidateAfterInstall(doc, payload.revision), payload.at);
}
