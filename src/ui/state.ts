"use client";
import { create } from "zustand";
import { persist, createJSONStorage } from "zustand/middleware";
import type { BuiltPiece } from "@/geometry/build";
import type { OpenedDesign } from "@/geometry/inside";
import type { ProjectDoc } from "@/model/project";
import { useProject } from "@/model/store";
import { TAB_IDS, type TabId } from "@/model/v1/tabs";

/** The workspace tabs on the bot side, in order. The ids are fixed in src/model/v1/tabs.ts; "check", "behavior" and
 * "simulate" show only once the stream that owns them registers a panel (src/ui/ext). */
export const TABS = TAB_IDS;
export type Tab = TabId;
export const TAB_LABEL: Record<Tab, string> = { bot: "Bot", parts: "Parts", wiring: "Wiring", check: "Check", behavior: "Behavior", simulate: "Simulate", code: "Code", export: "Export" };

/** The three steps the tabs are shown under. The ids and what each tab holds are unchanged. */
export const TAB_GROUPS: { id: "preview" | "prepare" | "build"; label: string; tabs: Tab[] }[] = [
  { id: "preview", label: "Preview", tabs: ["bot", "behavior", "simulate"] },
  { id: "prepare", label: "Prepare", tabs: ["parts", "wiring", "check"] },
  { id: "build", label: "Build", tabs: ["code", "export"] },
];
export const groupOf = (t: Tab) => TAB_GROUPS.find((g) => g.tabs.includes(t))!;

export type Mode = "design" | "guide";
export type NarrowView = "chat" | "bot";

export type Jump = { to: "edit-rule" | "preview-rule"; ruleId: string };

type UiState = {
  tab: Tab;
  /** The chat panel is open (desktop); remembered. */
  chatOpen: boolean;
  /** Which side shows on a narrow screen. */
  narrowView: NarrowView;
  mode: Mode;
  /** A rule the tab being opened should start from: Behavior opens its editor, Simulate goes to its first moment. The
   * tab that acts on it clears it. Not saved. */
  jump: Jump | null;
  setJump: (j: Jump | null) => void;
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
      jump: null,
      setJump: (jump) => set({ jump }),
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
  /** The `modelKey` of the design `pieces` was built from. */
  builtKey?: string;
  status: "idle" | "building" | "ready" | "error";
  error?: string;
  /** The design cut open with its wires planned, some seconds after `pieces`. `openedKey`: the `wiredKey` it is of. */
  opened: OpenedDesign | null;
  openedKey?: string;
  /** Step id → PNG data URL, captured while the guide is shown; used for the printable guide. Of the open design as it
   * is now: opening another one, or changing what the pictures show, empties it (below). */
  stills: Record<string, string>;
  set: (s: Partial<Omit<ModelState, "set">>) => void;
};
export const useModel = create<ModelState>()((set) => ({ pieces: null, status: "idle", opened: null, stills: {}, set: (s) => set(s) }));

/** What the printable model is built from: the same inputs the builder watches. */
export function modelKey(project: Pick<ProjectDoc, "parts" | "shell" | "layout">): string {
  return JSON.stringify([project.parts, project.shell, project.layout]);
}

/** What the open view is made from: the model, and which pins the wires join. */
export const wiredKey = (project: Pick<ProjectDoc, "parts" | "shell" | "layout" | "pins">): string => `${modelKey(project)}${JSON.stringify(project.pins)}`;

/** The open design cut open, or null while that is not worked out for the design as it is now. */
export function useOpened(): OpenedDesign | null {
  const key = useProject((s) => wiredKey(s.project));
  return useModel((s) => (s.openedKey === key ? s.opened : null));
}

/** Everything a step's picture shows: the model and the wires, of the design that is open. */
type Pictured = Pick<ReturnType<typeof useProject.getState>, "openId" | "project">;
const samePictures = (a: Pictured, b: Pictured): boolean =>
  a.openId === b.openId && (a.project === b.project || (modelKey(a.project) === modelKey(b.project) && JSON.stringify(a.project.pins) === JSON.stringify(b.project.pins)));
useProject.subscribe((now, before) => {
  if (Object.keys(useModel.getState().stills).length && !samePictures(now, before)) useModel.setState({ stills: {} });
});

/** Are the kept pieces the model of this design? `pieces` keeps the last good build, so after an edit it can belong to
 * an older design (while a rebuild is pending or running, after a failed build, or when fit issues stop rebuilds). */
export function modelIsCurrent(m: Pick<ModelState, "status" | "pieces" | "builtKey">, currentKey: string, issueCount: number): boolean {
  return m.status === "ready" && !!m.pieces && m.builtKey === currentKey && issueCount === 0;
}

/** "5 " for the Export line, only while the model is current. */
export function pieceCountPrefix(m: Pick<ModelState, "status" | "pieces" | "builtKey">, currentKey: string, issueCount: number): string {
  return modelIsCurrent(m, currentKey, issueCount) && m.pieces ? `${m.pieces.length} ` : "";
}

/** How long the growth note stays up. */
export const GROWTH_NOTE_MS = 5000;

/** What the growth note's Undo puts back: the shell from before the growth, on that design, at the rev after it. */
export type GrowthUndo = { shell: ProjectDoc["shell"]; rev: number; designId: string };

/** The same rule as the chat's Undo: only while that design is open and nothing has changed it since. */
export function canUndoGrowth(entry: GrowthUndo | null, now: { rev: number; openId: string }): boolean {
  return Boolean(entry && entry.designId === now.openId && entry.rev === now.rev);
}

type GrowthNoteState = {
  note: string | null;
  entry: GrowthUndo | null;
  /** Shows the note after the change has been applied; `before` is the shell it replaced. */
  show: (note: string, before: ProjectDoc["shell"]) => void;
  canUndo: () => boolean;
  /** Puts the shell from before the growth back (one change), and hides the note. */
  undo: () => void;
};
let growthTimer: ReturnType<typeof setTimeout> | undefined;
/** "Body grew …" after a manual feature, body or Grow-to-fit change: shown under the body picker for 5 s, with an
 * Undo while the design hasn't changed since. Not saved. */
export const useGrowthNote = create<GrowthNoteState>()((set, get) => ({
  note: null,
  entry: null,
  show: (note, before) => {
    clearTimeout(growthTimer);
    const { rev, openId } = useProject.getState();
    set({ note, entry: { shell: before, rev, designId: openId } });
    growthTimer = setTimeout(() => set({ note: null, entry: null }), GROWTH_NOTE_MS);
  },
  canUndo: () => canUndoGrowth(get().entry, useProject.getState()),
  undo: () => {
    const { entry } = get();
    if (!entry || !get().canUndo()) return;
    clearTimeout(growthTimer);
    set({ note: null, entry: null });
    useProject.getState().set({ shell: entry.shell });
  },
}));
