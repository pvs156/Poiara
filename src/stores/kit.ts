/**
 * The one way to make a browser store that lives outside the design: its own localStorage key, validated on the way
 * in, shared between tabs. None of these stores is synced to the account or written into a project file.
 * Never import this folder from a pure folder or from the Worker (tests/worker/bundle.test.ts, tests/v1/foundation/purity.test.ts).
 */
import { create, type StoreApi, type UseBoundStore } from "zustand";
import type { z } from "zod";
import { noteRefusals, type Refusals } from "@/model/v1/soft";
import { keepRaw } from "./keep";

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

type Fields = Record<string, unknown>;
const isObject = (v: unknown): v is Fields => typeof v === "object" && v !== null && !Array.isArray(v);

/** Something another release saved that this one can't read, and where it was: the names on the way to it, and whether it was in a list there. */
type Lost = { path: string[]; row: boolean; value: unknown };
/** What reading `raw` as `data` left out: rows and named entries that were dropped, and a field that reads as null instead. */
function lostIn(raw: unknown, data: unknown, { lists, dropped }: Refusals): Lost[] {
  if (!isObject(raw)) return [];
  const within = (list: unknown, path: string[]): Lost[] => {
    if (Array.isArray(list)) return list.filter((v) => dropped.has(v)).map((value) => ({ path, row: true, value }));
    return Object.entries(list as Fields).flatMap(([k, v]) => (dropped.has(v) ? [{ path: [...path, k], row: false, value: v }] : lists.has(v) ? within(v, [...path, k]) : []));
  };
  return Object.entries(raw).flatMap(([k, v]) => (lists.has(v) ? within(v, [k]) : isObject(v) && isObject(data) && data[k] === null ? [{ path: [k], row: false, value: v }] : []));
}
const idOf = (v: unknown) => (isObject(v) ? (v.id ?? v.mac) : undefined);
const at = (data: unknown, path: string[]): unknown => path.reduce<unknown>((o, k) => (isObject(o) ? o[k] : undefined), data);
/** False once this release has put something of its own in its place. */
const isMissing = (data: unknown, { path, row, value }: Lost): boolean => {
  const now = at(data, path);
  return row ? idOf(value) === undefined || !Array.isArray(now) || !now.some((r) => idOf(r) === idOf(value)) : now === undefined || now === null;
};
/** `data` with what was lost back in its place, for saving. */
function withLost(data: unknown, lost: Lost[]): unknown {
  if (!lost.length) return data;
  const all = structuredClone(data) as Fields;
  for (const { path, row, value } of lost) {
    let o = all;
    for (const k of path.slice(0, -1)) o = (o[k] ??= {}) as Fields;
    const last = path[path.length - 1];
    if (row) ((o[last] ??= []) as unknown[]).push(value);
    else o[last] = value;
  }
  return all;
}

/**
 * A store under one localStorage key.
 * - Reading validates with `schema`; anything it refuses falls back to `initial`. Use softArray / softRecord inside
 *   the schema so one bad row is dropped alone.
 * - What it refused stays in the saved text, for a release that can read it. Text that can't be read at all is copied
 *   before it is written over (./keep.ts).
 * - Another tab's write is taken through the `storage` event, validated the same way, and not written back.
 * - Without localStorage it works in memory.
 * - A failed write sets `writeError` instead of failing silently.
 */
export function createLocalStore<T>(opts: { key: string; schema: z.ZodType<T>; initial: T }): LocalStore<T> {
  const { key, schema, initial } = opts;
  let lost: Lost[] = [];
  let broken: string | null = null;
  const parse = (raw: string | null | undefined): T => {
    lost = [];
    broken = null;
    if (raw === null || raw === undefined) return initial;
    try {
      const json: unknown = JSON.parse(raw);
      const { value: parsed, refusals } = noteRefusals(() => schema.safeParse(json));
      if (parsed.success) {
        lost = lostIn(json, parsed.data, refusals);
        return parsed.data;
      }
    } catch {
      // not JSON
    }
    broken = raw;
    return initial;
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
      lost = lost.filter((l) => isMissing(data, l));
      try {
        if (broken !== null && !keepRaw(key, broken)) throw new Error("no room for a copy");
        broken = null;
        storage()?.setItem(key, JSON.stringify(withLost(data, lost)));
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
