/**
 * What must be checked again after parts were swapped or replaced: the patch that clears those parts' wire-step
 * ticks and marks their checks for a recheck. Pure. Owner: stream H. This first version clears nothing.
 */
import type { PartId } from "@/model/ids";
import type { ProjectDoc } from "@/model/project";

export const invalidateFor: (doc: ProjectDoc, partIds: PartId[]) => Partial<Pick<ProjectDoc, "guide" | "commission">> = () => ({});
