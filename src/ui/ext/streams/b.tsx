"use client";
/** Stream B's extensions: undo, redo and History in the top bar, the pinned-version note, shortcuts and event listeners. Owner: stream B. */
import type { StreamExt } from "../types";
import { recordPinned } from "@/ui/history/actions";
import { HistoryButton } from "@/ui/history/HistoryDialog";
import { PinnedNote } from "@/ui/history/PinnedNote";
import { HistoryKeys, UndoRedo } from "@/ui/history/UndoRedo";

export const ext: StreamExt = {
  topbar: [
    { id: "undo", Item: UndoRedo },
    { id: "history", Item: HistoryButton },
  ],
  slots: { "parts.top": PinnedNote, "export.top": PinnedNote, "guide.top": PinnedNote },
  mount: HistoryKeys,
  on: {
    "pack:downloaded": (e) => recordPinned("printed", e),
    "install:succeeded": (e) => recordPinned("installed", e),
    "parts:bought": (e) => recordPinned("bought", e),
  },
};
