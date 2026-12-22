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

/** localStorage, or null where there is none or the browser blocks it. */
function storage(): Storage | null {
  try {
    return typeof localStorage === "undefined" || !localStorage ? null : localStorage;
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
  if (typeof window !== "undefined" && typeof window.addEventListener === "function")
    window.addEventListener("storage", (e) => {
      // key null: the other tab cleared everything
      if (e.key !== null && e.key !== key) return;
      store.setState({ data: e.key === null ? initial : parse(e.newValue) });
    });
  return store;
}
