"use client";
import { create } from "zustand";
import { persist, createJSONStorage } from "zustand/middleware";
import type { BuiltPiece } from "@/geometry/build";

/** The workspace tabs on the bot side, in order. */
export const TABS = ["bot", "parts", "wiring", "code", "export"] as const;
export type Tab = (typeof TABS)[number];
export const TAB_LABEL: Record<Tab, string> = { bot: "Bot", parts: "Parts", wiring: "Wiring", code: "Code", export: "Export" };

export type Mode = "design" | "guide";
export type NarrowView = "chat" | "bot";

type UiState = {
  tab: Tab;
  /** The chat panel is open (desktop); remembered. */
  chatOpen: boolean;
  /** Which side shows on a narrow screen. */
  narrowView: NarrowView;
  mode: Mode;
  setTab: (t: Tab) => void;
  setChatOpen: (open: boolean) => void;
  setNarrowView: (v: NarrowView) => void;
  setMode: (m: Mode) => void;
};

const isTab = (x: unknown): x is Tab => typeof x === "string" && (TABS as readonly string[]).includes(x);

/** Open the design tool on the chat, keeping whatever project is saved. */
export function startFresh() {
  const ui = useUi.getState();
  ui.setMode("design");
  ui.setTab("bot");
  ui.setNarrowView("chat");
}

export const useUi = create<UiState>()(
  persist(
    (set) => ({
      tab: "bot",
      chatOpen: true,
      narrowView: "chat",
      mode: "design",
      setTab: (tab) => set({ tab }),
      setChatOpen: (chatOpen) => set({ chatOpen }),
      setNarrowView: (narrowView) => set({ narrowView }),
      setMode: (mode) => set({ mode }),
    }),
    {
      name: "poiara.ui.v1",
      storage: createJSONStorage(() => localStorage),
      partialize: (s) => ({ tab: s.tab, chatOpen: s.chatOpen, mode: s.mode }),
      // Only known fields with valid values: an old wizard `step` is ignored.
      merge: (persisted, current) => {
        const p = (persisted ?? {}) as Partial<Record<keyof UiState, unknown>>;
        return {
          ...current,
          ...(isTab(p.tab) ? { tab: p.tab } : {}),
          ...(typeof p.chatOpen === "boolean" ? { chatOpen: p.chatOpen } : {}),
          ...(p.mode === "design" || p.mode === "guide" ? { mode: p.mode } : {}),
        };
      },
    },
  ),
);

type ModelState = {
  pieces: BuiltPiece[] | null;
  status: "idle" | "building" | "ready" | "error";
  error?: string;
  /** Step id → PNG data URL, captured while the guide is shown; used for the printable guide. */
  stills: Record<string, string>;
  set: (s: Partial<Omit<ModelState, "set">>) => void;
};
export const useModel = create<ModelState>()((set) => ({ pieces: null, status: "idle", stills: {}, set: (s) => set(s) }));

/** How long the growth note stays up. */
export const GROWTH_NOTE_MS = 5000;

type GrowthNoteState = { note: string | null; show: (note: string) => void };
let growthTimer: ReturnType<typeof setTimeout> | undefined;
/** "Body grew …" after a manual feature, body or Grow-to-fit change: shown under the body picker for 5 s. Not saved. */
export const useGrowthNote = create<GrowthNoteState>()((set) => ({
  note: null,
  show: (note) => {
    clearTimeout(growthTimer);
    set({ note });
    growthTimer = setTimeout(() => set({ note: null }), GROWTH_NOTE_MS);
  },
}));
