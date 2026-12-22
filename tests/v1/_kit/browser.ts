/** A stand-in for the browser's localStorage and `storage` event, for store tests that run in node. */
type StorageListener = (e: { key: string | null; newValue: string | null }) => void;

export type FakeBrowser = {
  values: Map<string, string>;
  /** Makes every later setItem throw, as a full or blocked storage does. */
  failWrites: (on: boolean) => void;
  /** What another tab's write looks like to this one. */
  otherTabWrote: (key: string | null, newValue: string | null) => void;
  restore: () => void;
};

export function fakeBrowser(initial: Record<string, string> = {}): FakeBrowser {
  const g = globalThis as Record<string, unknown>;
  const before = { localStorage: Object.getOwnPropertyDescriptor(g, "localStorage"), window: Object.getOwnPropertyDescriptor(g, "window") };
  const values = new Map(Object.entries(initial));
  const listeners: StorageListener[] = [];
  let failing = false;
  const localStorage = {
    getItem: (k: string) => values.get(k) ?? null,
    setItem: (k: string, v: string) => {
      if (failing) throw new DOMException("The quota has been exceeded.", "QuotaExceededError");
      values.set(k, v);
    },
    removeItem: (k: string) => void values.delete(k),
    clear: () => values.clear(),
  };
  Object.defineProperty(g, "localStorage", { value: localStorage, configurable: true, writable: true });
  Object.defineProperty(g, "window", {
    value: { addEventListener: (type: string, fn: StorageListener) => type === "storage" && listeners.push(fn), removeEventListener: () => {} },
    configurable: true,
    writable: true,
  });
  return {
    values,
    failWrites: (on) => (failing = on),
    otherTabWrote: (key, newValue) => {
      if (key !== null) {
        if (newValue === null) values.delete(key);
        else values.set(key, newValue);
      }
      for (const fn of listeners) fn({ key, newValue });
    },
    restore: () => {
      for (const k of ["localStorage", "window"] as const) {
        const d = before[k];
        if (d) Object.defineProperty(g, k, d);
        else delete g[k];
      }
    },
  };
}
