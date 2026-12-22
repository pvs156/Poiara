/** Stream H filled in: swapped parts clear their guide ticks, and the guide reacts to an install. */
import type { PartId } from "@/model/ids";
import type { ProjectDoc } from "@/model/project";
import type { StreamExt } from "@/ui/ext/types";
import type { PackContributor } from "@/export/contrib/types";
import type { CheckProvider } from "@/feasibility/types";
import { mark } from "./mark";

export const installs: string[] = [];

export const invalidateFor = (doc: ProjectDoc, partIds: PartId[]): Partial<Pick<ProjectDoc, "guide" | "commission">> =>
  partIds.length ? { guide: { ...doc.guide, completed: doc.guide.completed.filter((id) => !id.startsWith("wire")) }, commission: undefined } : {};

export const ext: StreamExt = {
  slots: { "guide.top": mark("h:guide.top"), "guide.install": mark("h:not-the-owner") },
  on: { "install:succeeded": (p) => void installs.push(p.firmwareVersion) },
};
export const pack: PackContributor = { files: () => [] };
export const checks: CheckProvider[] = [
  ({ doc }) => [{ id: "h.commission", group: "wiring", label: "Checks on the bot", status: doc.commission ? "pass" : "unknown", detail: doc.commission ? "You ran the checks on your bot." : "Not run yet." }],
];
