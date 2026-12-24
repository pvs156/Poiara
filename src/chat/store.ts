/**
 * Chat history per design: this browser only (never synced), the last 50 messages, deleted with its design. Every
 * change starts from what is saved now, so tabs that are open together add to one chat instead of writing over it.
 */
import { create } from "zustand";
import { persist, type PersistStorage } from "zustand/middleware";
import type { IntakeDraft } from "@/intake/draft";
import type { Wants } from "@/intake/summary";
import { keepRaw } from "@/stores/keep";
import type { Edit } from "./edits";
import { addsTo, MAX_MESSAGES, mergeChats, mergeMessages, without, type Chats } from "./merge";
import type { ChatAction } from "./outcome";

export const CHAT_KEY = "poiara.chat.v1";
export { MAX_MESSAGES };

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
  /** How often it was changed since it was said: of two tabs' copies, the one changed more often is right. */
  rev?: number;
};

type ChatState = Chats & {
  push: (designId: string, m: ChatMessage) => void;
  update: (designId: string, id: string, patch: Partial<ChatMessage>) => void;
  clear: (designId: string) => void;
  /** The design's id changed: its messages go with it. */
  move: (from: string, to: string) => void;
};

// Typed without the DOM lib: the Worker's type check compiles this file too (through src/model/store.ts).
type StorageLike = { getItem(k: string): string | null; setItem(k: string, v: string): void; removeItem(k: string): void };
type StorageEventLike = { key: string | null; newValue: string | null };
const local = (): StorageLike | undefined => (globalThis as { localStorage?: StorageLike }).localStorage;

/** The saved text that can't be read, until it has been copied. */
let broken: string | null = null;
/** The chats as they are saved now, by whichever tab. Null when there are none, or they can't be read. */
function saved(): Chats | null {
  let raw: string | null = null;
  try {
    raw = local()?.getItem(CHAT_KEY) ?? null;
    broken = null;
    if (raw === null) return null;
    const state = (JSON.parse(raw) as { state?: { byDesign?: unknown; gone?: unknown } } | null)?.state;
    const byDesign = state?.byDesign;
    if (byDesign && typeof byDesign === "object") return { byDesign: byDesign as Chats["byDesign"], ...(Array.isArray(state?.gone) ? { gone: state.gone as string[] } : {}) };
  } catch {
    // not JSON, or the browser blocks its storage
  }
  broken = raw;
  return null;
}

/** True while taking what another tab saved, when there is nothing to add to it. */
let quiet = false;

const chatStorage: PersistStorage<Chats> = {
  getItem: () => {
    const state = saved();
    return state && { state, version: 0 };
  },
  setItem: (name, value) => {
    if (quiet) return;
    try {
      if (broken !== null && !keepRaw(name, broken)) return;
      broken = null;
      local()?.setItem(name, JSON.stringify(value));
    } catch {
      // storage full or blocked: keep working in memory
    }
  },
  removeItem: (name) => local()?.removeItem(name),
};

export const useChat = create<ChatState>()(
  persist(
    (setState) => {
      /** Changes the chats as they are in this tab and in the browser's storage together. */
      const change = (fn: (now: Chats) => Chats | null) =>
        setState((s) => {
          const theirs = saved();
          const now: Chats = theirs ? mergeChats(s, theirs) : { byDesign: s.byDesign, ...(s.gone ? { gone: s.gone } : {}) };
          return fn(now) ?? (theirs && addsTo(s, now) ? now : s);
        });
      return {
        byDesign: {},
        push: (designId, m) => change((c) => ({ ...c, byDesign: { ...c.byDesign, [designId]: [...(c.byDesign[designId] ?? []), m].slice(-MAX_MESSAGES) } })),
        update: (designId, id, patch) =>
          change((c) => {
            const list = c.byDesign[designId];
            if (!list?.some((m) => m.id === id)) return null;
            return { ...c, byDesign: { ...c.byDesign, [designId]: list.map((m) => (m.id === id ? { ...m, ...patch, rev: (m.rev ?? 0) + 1 } : m)) } };
          }),
        clear: (designId) => change((c) => (designId in c.byDesign ? without(c, designId) : null)),
        move: (from, to) =>
          change((c) => {
            const messages = c.byDesign[from];
            if (from === to || !messages) return null;
            const left = without(c, from);
            return { ...left, byDesign: { ...left.byDesign, [to]: mergeMessages(messages, left.byDesign[to] ?? []) } };
          }),
      };
    },
    { name: CHAT_KEY, storage: chatStorage, partialize: (s) => ({ byDesign: s.byDesign, ...(s.gone?.length ? { gone: s.gone } : {}) }) },
  ),
);

// Another tab saved the chats: take what it has. What it didn't know of yet is saved again with it.
const win = (globalThis as { window?: { addEventListener?(type: "storage", fn: (e: StorageEventLike) => void): void } }).window;
win?.addEventListener?.("storage", (e) => {
  if (e.key !== CHAT_KEY || e.newValue === null) return;
  const theirs = saved();
  if (!theirs) return;
  const all = mergeChats(useChat.getState(), theirs);
  quiet = !addsTo(theirs, all);
  try {
    useChat.setState(all);
  } finally {
    quiet = false;
  }
});
