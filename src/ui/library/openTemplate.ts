import type { Template } from "@/catalog/templates";
import { templatePatch } from "@/templates/instantiate";
import { useChat } from "@/chat/store";
import { isBuilt } from "@/model/built";
import { useProject } from "@/model/store";
import { useModel, useUi } from "../state";

/** Nothing would be lost by putting a template here: no parts, no conversation, and no bot was built from it. */
function openDesignIsEmpty(): boolean {
  const { project, openId } = useProject.getState();
  return !project.parts.length && !(useChat.getState().byDesign[openId]?.length ?? 0) && !isBuilt(project);
}

/** Opens a template as a design on a tab. The open design is used only while it is empty; otherwise a new one is added. */
export function openTemplate(t: Template, tab: "bot" | "export"): void {
  if (!openDesignIsEmpty()) useProject.getState().newDesign(t.name);
  useModel.getState().set({ pieces: null, status: "idle" });
  useProject.getState().set(templatePatch(t));
  const ui = useUi.getState();
  ui.setMode("design");
  ui.setTab(tab);
  ui.setNarrowView("bot");
}
