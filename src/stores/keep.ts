/**
 * Saved text this release can't read: nothing writes over it before a copy is made. Typed without DOM names, like
 * ./kit.ts, because src/model/store.ts imports it.
 */
import { create } from "zustand";

type StorageLike = { getItem(k: string): string | null; setItem(k: string, v: string): void };

/** At most this many copies per key, so that they can't fill the browser's storage. The earlier ones stay. */
const COPIES = 3;

/**
 * Call before writing over `raw`, the text now under `key`. False when it isn't safe to: there is no copy, and no room
 * for one.
 */
export function keepRaw(key: string, raw: string): boolean {
  const storage = (globalThis as { localStorage?: StorageLike | null }).localStorage;
  if (!storage) return true;
  for (let n = 1; n <= COPIES; n++) {
    const copy = n === 1 ? `${key}.unread` : `${key}.unread.${n}`;
    const held = storage.getItem(copy);
    if (held === raw) return true;
    if (held !== null) continue;
    try {
      storage.setItem(copy, raw);
      return true;
    } catch {
      return false;
    }
  }
  return true;
}

/** What to tell the person about projects that were kept but can't be opened, or null. */
export const useKept = create<{ text: string | null }>()(() => ({ text: null }));

export const KEPT_LIST = "Your saved projects couldn't be read. A copy is kept in this browser.";
export const keptText = (n: number): string | null =>
  n === 0 ? null : n === 1 ? "One of your projects can't be opened here. It is kept in this browser." : `${n} of your projects can't be opened here. They are kept in this browser.`;
