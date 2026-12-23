import type { Template } from "@/catalog/templates";
import { templatePatch } from "@/templates/instantiate";
import { useChat } from "@/chat/store";
import { isBuilt } from "@/model/built";
import { displayName } from "@/model/designs";
import { useProject } from "@/model/store";
import { setView } from "../make/view";
import { modelKey, useModel, useUi } from "../state";

/** Nothing would be lost by putting a template here: no parts, no conversation, and no bot was built from it. */
function openDesignIsEmpty(): boolean {
  const { project, openId } = useProject.getState();
  return !project.parts.length && !(useChat.getState().byDesign[openId]?.length ?? 0) && !isBuilt(project);
}

/**
 * What the open design is called as this template. Two designs from one template would look the same in Projects: the
 * later one is "Desk clock 2". It goes in the description, so Undo takes it away with the rest of the template.
 */
function numberedName(t: Template): string {
  const { designs, openId } = useProject.getState();
  if (designs.find((d) => d.id === openId)?.name) return t.name; // its owner's name is the one that shows
  const taken = new Set(designs.filter((d) => d.id !== openId).map(displayName));
  if (!taken.has(t.name)) return t.name;
  let n = 2;
  while (taken.has(`${t.name} ${n}`)) n++;
  return `${t.name} ${n}`;
}

/** Opens a template as a design on a tab. The open design is used only while it is empty; otherwise a new one is added. */
export function openTemplate(t: Template, tab: "bot" | "export"): void {
  const before = modelKey(useProject.getState().project);
  if (!openDesignIsEmpty()) useProject.getState().newDesign();
  useProject.getState().set({ ...templatePatch(t), prompt: numberedName(t) });
  // The builder (Studio.tsx) starts again only when the model's key changes. With the same key the model on show, or
  // the one being built, is already this design's: clearing it would leave the new design waiting for ever.
  if (modelKey(useProject.getState().project) !== before) useModel.getState().set({ pieces: null, status: "idle" });
  const ui = useUi.getState();
  ui.setMode("design");
  ui.setTab(tab);
  // The robot itself, from its outside: the ready designs and anything else that was open over it are closed.
  setView({ shelf: false, inside: false, chosen: false, drawer: null, picking: false, picked: null, building: null });
}
