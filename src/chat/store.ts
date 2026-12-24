/** Chat history per design: this browser only (never synced), the last 50 messages, deleted with its design. */
import { create } from "zustand";
import { persist, type PersistStorage } from "zustand/middleware";
import type { IntakeDraft } from "@/intake/draft";
import type { Wants } from "@/intake/summary";
import type { Edit } from "./edits";
import type { ChatAction } from "./outcome";

export const CHAT_KEY = "poiara.chat.v1";
export const MAX_MESSAGES = 50;

export type ChatMessage = {
  id: string;
  role: "user" | "assistant" | "system";
  text: string;
  /** The change notes under a reply. */
  notes?: string[];
  /** Why a change in the reply was refused (word for word): shown apart from the change notes. */
  refused?: string[];
  /** Set when the reply changed the design; see `canUndo` in ./send. */
  undoId?: string;
  /** The design right after that change, as a version in History (src/ui/make/versions.ts). */
  versionId?: string;
  /** That change is no longer in the design: it was undone, or an earlier version was gone back to. */
  undone?: boolean;
  /** Edits waiting for the person's yes (a built design). `wants`: they come from the requirements card. */
  pending?: { edits: Edit[]; wants?: Wants };
  /** Buttons under the reply (see `runAction` in ./send). */
  actions?: ChatAction[];
  /** Claude said this while the design had no parts, so the next message may be an answer to it (see `isFirstMessage`). */
  talk?: boolean;
  /** The requirements card under this message, as far as it has been filled in (read it with IntakeDraftSchema). */
  intake?: IntakeDraft;
};

type ChatState = {
  byDesign: Record<string, ChatMessage[]>;
  push: (designId: string, m: ChatMessage) => void;
  update: (designId: string, id: string, patch: Partial<ChatMessage>) => void;
  clear: (designId: string) => void;
  /** The design's id changed: its messages go with it. */
  move: (from: string, to: string) => void;
};

type Persisted = { byDesign: Record<string, ChatMessage[]> };

// Typed without the DOM lib: the Worker's type check compiles this file too (through src/model/store.ts).
type StorageLike = { getItem(k: string): string | null; setItem(k: string, v: string): void; removeItem(k: string): void };
const local = (): StorageLike | undefined => (globalThis as { localStorage?: StorageLike }).localStorage;

const chatStorage: PersistStorage<Persisted> = {
  getItem: (name) => {
    try {
      const raw = local()?.getItem(name);
      if (!raw) return null;
      const parsed = JSON.parse(raw) as { state?: { byDesign?: unknown } };
      const byDesign = parsed?.state?.byDesign;
      return byDesign && typeof byDesign === "object" ? { state: { byDesign: byDesign as Persisted["byDesign"] }, version: 0 } : null;
    } catch {
      return null; // corrupt: start empty
    }
  },
  setItem: (name, value) => {
    try {
      local()?.setItem(name, JSON.stringify(value));
    } catch {
      // storage full or blocked: keep working in memory
    }
  },
  removeItem: (name) => local()?.removeItem(name),
};

export const useChat = create<ChatState>()(
  persist(
    (setState) => ({
      byDesign: {},
      push: (designId, m) =>
        setState((s) => ({ byDesign: { ...s.byDesign, [designId]: [...(s.byDesign[designId] ?? []), m].slice(-MAX_MESSAGES) } })),
      update: (designId, id, patch) =>
        setState((s) => {
          const list = s.byDesign[designId];
          if (!list?.some((m) => m.id === id)) return s;
          return { byDesign: { ...s.byDesign, [designId]: list.map((m) => (m.id === id ? { ...m, ...patch } : m)) } };
        }),
      clear: (designId) =>
        setState((s) => {
          if (!(designId in s.byDesign)) return s;
          const { [designId]: _gone, ...rest } = s.byDesign;
          return { byDesign: rest };
        }),
      move: (from, to) =>
        setState((s) => {
          if (from === to || !(from in s.byDesign)) return s;
          const { [from]: messages, ...rest } = s.byDesign;
          return { byDesign: { ...rest, [to]: messages } };
        }),
    }),
    { name: CHAT_KEY, storage: chatStorage, partialize: (s) => ({ byDesign: s.byDesign }) },
  ),
);
