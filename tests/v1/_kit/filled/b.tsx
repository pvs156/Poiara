/** Stream B filled in: a checkpoint that saves, Undo and History in the top bar, a guide banner, a mount and a listener. */
import type { CheckpointReason } from "@/stores/checkpoint";
import type { StreamExt } from "@/ui/ext/types";
import type { PackContributor } from "@/export/contrib/types";
import type { CheckProvider } from "@/feasibility/types";
import { button, mark } from "./mark";

const saved = new Set<string>();
export const downloads: string[] = [];

export const checkpoint = (reason: CheckpointReason, label?: string): string | null => {
  const id = `v-${saved.size + 1}-${reason}${label ? "-labelled" : ""}`;
  saved.add(id);
  return id;
};
export const restoreVersion = (versionId: string): boolean => saved.has(versionId);

export const ext: StreamExt = {
  topbar: [
    { id: "undo", Item: button("Undo") },
    { id: "history", Item: button("History") },
  ],
  slots: { "guide.top": mark("b:guide.top"), "parts.top": mark("b:parts.top"), "export.top": mark("b:export.top") },
  mount: function HistoryKeys() {
    return null;
  },
  on: { "pack:downloaded": (p) => void downloads.push(p.revision), "install:succeeded": () => {}, "parts:bought": () => {} },
};
export const pack: PackContributor = { files: () => [] };
export const checks: CheckProvider[] = [];
