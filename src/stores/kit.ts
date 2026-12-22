/**
 * The one way to make a browser store that lives outside the design: its own localStorage key, validated on the way
 * in, shared between tabs. None of these stores is synced to the account or written into a project file.
 * Never import this folder from a pure folder or from the Worker (tests/worker/bundle.test.ts, tests/v1/foundation/purity.test.ts).
 */
import { create, type StoreApi, type UseBoundStore } from "zustand";
import type { z } from "zod";

export type LocalStoreState<T> = {
  data: T;
  /** Replaces the data and saves it. Takes the next value, or a function of the current one. */
  setData: (next: T | ((prev: T) => T)) => void;
  /** Why the last save failed, in plain words, or null. The change is still in memory: show this, never "saved". */
  writeError: string | null;
};
export type LocalStore<T> = UseBoundStore<StoreApi<LocalStoreState<T>>>;

export const WRITE_ERROR = "Couldn't save this in your browser (its storage is full or blocked). Your change stays only until you close this tab.";

// Typed without the DOM lib: the Worker's type check compiles this file once src/model/store.ts imports a store
// from this folder (tests/v1/foundation/workerTypes.test.ts). Use no DOM name here: reach the browser through `host`.
type StorageLike = { getItem(k: string): string | null; setItem(k: string, v: string): void };
type StorageEventLike = { key: string | null; newValue: string | null };
type Host = { localStorage?: StorageLike | null; addEventListener?: (type: "storage", fn: (e: StorageEventLike) => void) => void };
/** The browser's window, also the global object there. In node and in tests, `window` when one is set up. */
const host = (): Host => {
  const g = globalThis as Host & { window?: Host };
  return g.window ?? g;
};

/** localStorage, or null where there is none or the browser blocks it. */
function storage(): StorageLike | null {
  try {
    return (globalThis as Host).localStorage ?? null;
  } catch {
    return null;
  }
}

/**
 * A store under one localStorage key.
 * - Reading validates with `schema`; anything it refuses falls back to `initial`. Use softArray / softRecord inside
 *   the schema so one bad row is dropped alone.
 * - Another tab's write is taken through the `storage` event, validated the same way, and not written back.
 * - Without localStorage it works in memory.
 * - A failed write sets `writeError` instead of failing silently.
 */
export function createLocalStore<T>(opts: { key: string; schema: z.ZodType<T>; initial: T }): LocalStore<T> {
  const { key, schema, initial } = opts;
  const parse = (raw: string | null | undefined): T => {
    if (raw === null || raw === undefined) return initial;
    try {
      const parsed = schema.safeParse(JSON.parse(raw));
      return parsed.success ? parsed.data : initial;
    } catch {
      return initial;
    }
  };
  const read = (): T => {
    try {
      return parse(storage()?.getItem(key));
    } catch {
      return initial;
    }
  };
  const store = create<LocalStoreState<T>>()((set, get) => ({
    data: read(),
    writeError: null,
    setData: (next) => {
      const data = typeof next === "function" ? (next as (prev: T) => T)(get().data) : next;
      let writeError: string | null = null;
      try {
        storage()?.setItem(key, JSON.stringify(data));
      } catch {
        writeError = WRITE_ERROR;
      }
      set({ data, writeError });
    },
  }));
  const w = host();
  if (typeof w.addEventListener === "function")
    w.addEventListener("storage", (e) => {
      // key null: the other tab cleared everything
      if (e.key !== null && e.key !== key) return;
      store.setState({ data: e.key === null ? initial : parse(e.newValue) });
    });
  return store;
}
