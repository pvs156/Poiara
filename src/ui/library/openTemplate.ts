import type { Template } from "@/catalog/templates";
import { templatePatch } from "@/templates/instantiate";
import { useChat } from "@/chat/store";
import { isBuilt } from "@/model/built";
import { displayName } from "@/model/designs";
import { useProject } from "@/model/store";
import { modelKey, useModel, useUi } from "../state";

/** Nothing would be lost by putting a template here: no parts, no conversation, and no bot was built from it. */
function openDesignIsEmpty(): boolean {
  const { project, openId } = useProject.getState();
  return !project.parts.length && !(useChat.getState().byDesign[openId]?.length ?? 0) && !isBuilt(project);
}

/** Two designs from one template would look the same in My bots: the later one is "Desk clock 2". A name its owner gave stays. */
function numberTheName(t: Template) {
  const { designs, openId, rename } = useProject.getState();
  if (designs.find((d) => d.id === openId)?.name) return;
  const taken = new Set(designs.filter((d) => d.id !== openId).map(displayName));
  if (!taken.has(t.name)) return;
  let n = 2;
  while (taken.has(`${t.name} ${n}`)) n++;
  rename(openId, `${t.name} ${n}`);
}

/** Opens a template as a design on a tab. The open design is used only while it is empty; otherwise a new one is added. */
export function openTemplate(t: Template, tab: "bot" | "export"): void {
  const before = modelKey(useProject.getState().project);
  if (!openDesignIsEmpty()) useProject.getState().newDesign(t.name);
  useProject.getState().set(templatePatch(t));
  numberTheName(t);
  // The builder (Studio.tsx) starts again only when the model's key changes. With the same key the model on show, or
  // the one being built, is already this design's: clearing it would leave the new design waiting for ever.
  if (modelKey(useProject.getState().project) !== before) useModel.getState().set({ pieces: null, status: "idle" });
  const ui = useUi.getState();
  ui.setMode("design");
  ui.setTab(tab);
  ui.setNarrowView("bot");
}
