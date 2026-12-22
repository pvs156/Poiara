/** What the shared screens need to render in jsdom: a design in the store, a built model, and the browser bits jsdom lacks. */
import { useProject } from "@/model/store";
import { useChat } from "@/chat/store";
import { modelKey, useModel, useUi } from "@/ui/state";
import type { ProjectDoc } from "@/model/project";
import { FAKE_PIECES } from "./pack";

export function prepareBrowser() {
  const w = window as unknown as { matchMedia?: unknown };
  if (!w.matchMedia) w.matchMedia = () => ({ matches: false, addEventListener() {}, removeEventListener() {} });
  // Downloads go nowhere in a test.
  const u = URL as unknown as { createObjectURL: unknown; revokeObjectURL: unknown };
  u.createObjectURL = () => "blob:test";
  u.revokeObjectURL = () => {};
  HTMLAnchorElement.prototype.click = function () {};
}

/** Opens `doc` as the one design, with its model built, on the given tab. */
export function openDesign(doc: ProjectDoc, tab: Parameters<ReturnType<typeof useUi.getState>["setTab"]>[0] = "bot") {
  prepareBrowser();
  useProject.getState().replace(doc);
  const project = useProject.getState().project;
  useModel.getState().set({ pieces: FAKE_PIECES, builtKey: modelKey(project), status: "ready", error: undefined, stills: {} });
  const ui = useUi.getState();
  ui.setMode("design");
  ui.setTab(tab);
  ui.setNarrowView("bot");
  ui.setChatOpen(true);
  return project;
}

/** The store as a fresh visit finds it: one empty design and no chat. */
export function openNothing() {
  prepareBrowser();
  useProject.getState().reset("");
  useChat.setState({ byDesign: {} });
  useModel.getState().set({ pieces: null, builtKey: undefined, status: "idle", stills: {} });
  const ui = useUi.getState();
  ui.setMode("design");
  ui.setTab("bot");
}

export const texts = (els: Iterable<Element>) => [...els].map((e) => e.textContent ?? "");
