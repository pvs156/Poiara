/** Ways from the chat and the Bot tab to where something is done. */
import { NARROW } from "../shell/useNarrow";
import { useUi, type Jump, type PastVersion, type Tab } from "../state";

export function openTab(tab: Tab): void {
  const ui = useUi.getState();
  ui.setTab(tab);
  // The button that was pressed may be gone: the focus goes to the tab, unless the tab has put it somewhere itself.
  setTimeout(() => {
    const panel = document.getElementById(`panel-${tab}`);
    if (!panel?.contains(document.activeElement)) panel?.focus({ preventScroll: true });
  });
}
export function openRule(to: Jump["to"], ruleId: string, version?: PastVersion): void {
  useUi.getState().setJump({ to, ruleId, ...(version ? { version } : {}) });
  openTab(to === "preview-rule" ? "simulate" : "behavior");
}
/** To the chat, with the cursor in the message box. */
export function openChat(): void {
  // A panel covers the chat on a phone.
  if (window.matchMedia(NARROW).matches) useUi.getState().setTab("bot");
  // The box may only be drawn by the changes above.
  setTimeout(() => document.querySelector<HTMLElement>(".composer textarea")?.focus());
}
