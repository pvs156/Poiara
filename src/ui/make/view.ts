/** What is on show beside the chat, for this visit only. */
import { create } from "zustand";
import { allowed } from "@/account/access";
import { useProject } from "@/model/store";
import { useUi } from "../state";
import type { Line } from "./lines";

export type Piece = "screen" | "head" | "neck" | "body";
type View = {
  /** Cut open. */
  inside: boolean;
  /** The person chose what to look at since the last message: nothing moves the view by itself until the next. */
  chosen: boolean;
  drawer: "summary" | "adjust" | null;
  /** The ready designs are open. */
  shelf: boolean;
  picking: boolean;
  /** What the next message is about. */
  picked: Piece | null;
  /** The design whose building steps are in the chat. */
  building: string | null;
  /** By the message that asked for it: what was done, once it is over. */
  did: Record<string, Line[]>;
};
export const useView = create<View>()(() => ({ inside: false, chosen: false, drawer: null, shelf: false, picking: false, picked: null, building: null, did: {} }));
export const setView = (v: Partial<View>): void => useView.setState(v);

/** To the robot, closed or cut open, because the person asked for it. */
export function look(inside: boolean): void {
  useUi.getState().setTab("bot");
  setView({ inside, chosen: true });
}
/** Starts, or goes back to, the building steps in the chat. */
export function startBuilding(): void {
  if (!allowed()) return;
  useUi.getState().setTab("bot");
  setView({ building: useProject.getState().openId, drawer: null, picking: false, picked: null });
}
// Another design starts from its outside.
useProject.subscribe((now, before) => {
  if (now.openId !== before.openId) setView({ inside: false, chosen: false, drawer: null, shelf: false, picking: false, picked: null });
});
