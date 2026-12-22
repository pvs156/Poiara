import { describe, it, expect, afterEach, vi } from "vitest";
import { z } from "zod";
import { createLocalStore } from "@/stores/kit";
import { softArray } from "@/model/v1/soft";
import { fakeBrowser, type FakeBrowser } from "../_kit/browser";

const Schema = z.object({ items: softArray(z.object({ id: z.string(), qty: z.number().int().min(1) }), 100) });
type State = z.infer<typeof Schema>;
const initial: State = { items: [] };
const KEY = "poiara.test.v1";
const make = () => createLocalStore<State>({ key: KEY, schema: Schema, initial });

let browser: FakeBrowser | null = null;
afterEach(() => {
  browser?.restore();
  browser = null;
});

describe("createLocalStore", () => {
  it("starts from `initial` when nothing is saved, and has no write error", () => {
    browser = fakeBrowser();
    const s = make().getState();
    expect(s.data).toEqual(initial);
    expect(s.writeError).toBeNull();
  });
  it("reads what was saved, validated", () => {
    browser = fakeBrowser({ [KEY]: JSON.stringify({ items: [{ id: "a", qty: 2 }], extra: true }) });
    expect(make().getState().data).toEqual({ items: [{ id: "a", qty: 2 }] });
  });
  it("a bad value falls back to `initial`: not JSON, the wrong shape, null", () => {
    for (const raw of ["{not json", JSON.stringify({ items: "many" }), "null", "7", JSON.stringify([])]) {
      browser = fakeBrowser({ [KEY]: raw });
      expect(make().getState().data, raw).toEqual(initial);
      browser.restore();
    }
    browser = null;
  });
  it("one bad row is dropped alone when the schema uses softArray", () => {
    browser = fakeBrowser({ [KEY]: JSON.stringify({ items: [{ id: "a", qty: 1 }, { id: "b", qty: 0 }, "junk", { id: "c", qty: 3 }] }) });
    expect(make().getState().data.items.map((i) => i.id)).toEqual(["a", "c"]);
  });
  it("setData saves under its key, with a value or an updater", () => {
    browser = fakeBrowser();
    const store = make();
    store.getState().setData({ items: [{ id: "a", qty: 1 }] });
    expect(JSON.parse(browser.values.get(KEY)!)).toEqual({ items: [{ id: "a", qty: 1 }] });
    store.getState().setData((prev) => ({ items: [...prev.items, { id: "b", qty: 2 }] }));
    expect(store.getState().data.items.map((i) => i.id)).toEqual(["a", "b"]);
    expect(JSON.parse(browser.values.get(KEY)!).items).toHaveLength(2);
    expect([...browser.values.keys()]).toEqual([KEY]);
  });
  it("what it saves is what a fresh store reads back", () => {
    browser = fakeBrowser();
    make().getState().setData({ items: [{ id: "a", qty: 4 }] });
    expect(make().getState().data).toEqual({ items: [{ id: "a", qty: 4 }] });
  });
  it("a failed write sets writeError and keeps the change in memory; the next good write clears it", () => {
    browser = fakeBrowser();
    const store = make();
    browser.failWrites(true);
    store.getState().setData({ items: [{ id: "a", qty: 1 }] });
    expect(store.getState().writeError).toMatch(/save/i);
    expect(store.getState().data.items).toHaveLength(1);
    expect(browser.values.has(KEY)).toBe(false);
    browser.failWrites(false);
    store.getState().setData({ items: [] });
    expect(store.getState().writeError).toBeNull();
  });
  it("takes another tab's write, validated, without writing it back", () => {
    browser = fakeBrowser();
    const store = make();
    const setItem = vi.spyOn(globalThis.localStorage, "setItem");
    browser.otherTabWrote(KEY, JSON.stringify({ items: [{ id: "z", qty: 9 }, { id: "bad", qty: -1 }] }));
    expect(store.getState().data).toEqual({ items: [{ id: "z", qty: 9 }] });
    expect(setItem).not.toHaveBeenCalled();
    browser.otherTabWrote("poiara.other.v1", JSON.stringify({ items: [{ id: "q", qty: 1 }] }));
    expect(store.getState().data.items[0].id).toBe("z");
    browser.otherTabWrote(KEY, "{broken");
    expect(store.getState().data).toEqual(initial);
    browser.otherTabWrote(KEY, JSON.stringify({ items: [{ id: "z", qty: 9 }] }));
    browser.otherTabWrote(null, null); // the other tab cleared all storage
    expect(store.getState().data).toEqual(initial);
  });
  it("works in memory when localStorage is missing, or throws on access", () => {
    const store = make(); // node: no usable localStorage, no window
    store.getState().setData({ items: [{ id: "a", qty: 1 }] });
    expect(store.getState().data.items).toHaveLength(1);
    expect(store.getState().writeError).toBeNull();
    const before = Object.getOwnPropertyDescriptor(globalThis, "localStorage");
    Object.defineProperty(globalThis, "localStorage", { get: () => { throw new Error("blocked"); }, configurable: true });
    try {
      const blocked = make();
      expect(blocked.getState().data).toEqual(initial);
      blocked.getState().setData({ items: [{ id: "b", qty: 1 }] });
      expect(blocked.getState().data.items[0].id).toBe("b");
    } finally {
      if (before) Object.defineProperty(globalThis, "localStorage", before);
      else delete (globalThis as { localStorage?: unknown }).localStorage;
    }
  });
});
