/** Item 5, behaviours 1 and 4: adding, changing and removing owned parts, and reading what was saved. */
import { describe, it, expect, afterEach, vi } from "vitest";
import { MAX_OWNED_ITEMS, type OwnedItem } from "@/inventory/types";
import { addItem, readInventory, removeItem, updateItem, type OwnedDraft } from "@/inventory/model";
import { fakeBrowser, type FakeBrowser } from "../_kit/browser";
import { AT, owned } from "./items";

const LATER = "2026-12-22T09:00:00.000Z";
const draft: OwnedDraft = { partId: "esp32s3-devkitc1", variant: { memory: "N8R8", usb: "usb-c-two" }, qty: 2, checked: true, note: "  in the drawer  " };

describe("add, update and remove", () => {
  it("adds an owned part with its id and times, and a trimmed note", () => {
    const s = addItem({ items: [] }, draft, { id: "a", now: AT });
    expect(s.items).toEqual([{ id: "a", partId: "esp32s3-devkitc1", variant: { memory: "N8R8", usb: "usb-c-two" }, qty: 2, checked: true, note: "in the drawer", addedAt: AT, updatedAt: AT }]);
  });
  it("leaves out an empty note", () => {
    expect("note" in addItem({ items: [] }, { ...draft, note: "  " }, { id: "a", now: AT }).items[0]).toBe(false);
  });
  it("updates one part, keeps its id and the day it was added, and can clear its note", () => {
    const before = { items: [owned("servo-sg90", { id: "s" }), ...addItem({ items: [] }, draft, { id: "a", now: AT }).items] };
    const after = updateItem(before, "a", { ...draft, qty: 1, checked: false, note: "" }, LATER);
    expect(after.items[0]).toBe(before.items[0]);
    expect(after.items[1]).toEqual({ id: "a", partId: "esp32s3-devkitc1", variant: draft.variant, qty: 1, checked: false, addedAt: AT, updatedAt: LATER });
  });
  it("removes one part and leaves the rest", () => {
    const items = [owned("servo-sg90", { id: "s" }), owned("power-hub", { id: "h" })];
    expect(removeItem({ items }, "s").items).toEqual([items[1]]);
  });
  it("a part that is no longer there changes nothing", () => {
    const s = { items: [owned("servo-sg90")] };
    expect(updateItem(s, "gone", draft, LATER)).toEqual(s);
    expect(removeItem(s, "gone")).toEqual(s);
  });
  it("refuses what could not be read back: a quantity below 1, half a part, a part new designs do not use, a full list", () => {
    const s = { items: [] };
    for (const bad of [{ ...draft, qty: 0 }, { ...draft, qty: 1.5 }, { ...draft, qty: NaN }, { ...draft, partId: "oled-1.3-sh1106" as const }]) expect(addItem(s, bad, { id: "a", now: AT })).toBe(s);
    const full = { items: Array.from({ length: MAX_OWNED_ITEMS }, () => owned("power-hub")) };
    expect(addItem(full, draft, { id: "a", now: AT })).toBe(full);
    const one = { items: [owned("power-hub", { id: "h" })] };
    expect(updateItem(one, "h", { ...draft, qty: 0 }, LATER)).toBe(one);
  });
});

describe("reading what was saved", () => {
  it("drops a bad row and keeps the good ones", () => {
    const good = [owned("esp32s3-devkitc1", { id: "a" }), owned("screws-m2x8", { id: "b", qty: 4 })];
    const raw = { items: [good[0], { ...good[0], id: "c", qty: 0 }, { ...good[0], id: "d", partId: "warp-core" }, null, 7, { ...good[0], id: "e", variant: { memory: 8 } }, good[1]] };
    expect(readInventory(JSON.parse(JSON.stringify(raw))).items).toEqual(good);
  });
  it("drops a part new designs do not use, and a second row with an id already taken", () => {
    const a = owned("servo-sg90", { id: "a" });
    expect(readInventory({ items: [a, { ...a, qty: 5 }, { ...a, id: "o", partId: "oled-1.3-sh1106" }] }).items).toEqual([a]);
  });
  it("reads anything that is not an inventory as an empty one", () => {
    for (const raw of [null, undefined, 3, "x", [], {}, { items: "x" }]) expect(readInventory(raw)).toEqual({ items: [] });
  });
});

describe("the store", () => {
  let browser: FakeBrowser;
  afterEach(() => {
    browser.restore();
    vi.resetModules();
  });
  const load = async () => {
    vi.resetModules();
    return (await import("@/stores/inventory")).useInventory;
  };
  it("keeps one list under poiara.inventory.v1 that survives a reload", async () => {
    browser = fakeBrowser();
    (await load()).getState().setData((s) => addItem(s, draft, { id: "a", now: AT }));
    expect([...browser.values.keys()]).toEqual(["poiara.inventory.v1"]);
    expect((await load()).getState().data.items.map((i: OwnedItem) => [i.id, i.qty, i.checked])).toEqual([["a", 2, true]]);
  });
  it("corrupt storage: bad rows dropped, good rows kept, no crash", async () => {
    const good = owned("servo-sg90", { id: "good" });
    browser = fakeBrowser({ "poiara.inventory.v1": JSON.stringify({ items: ["junk", { id: 1 }, good] }) });
    expect((await load()).getState().data.items).toEqual([good]);
    browser.values.set("poiara.inventory.v1", "{not json");
    expect((await load()).getState().data.items).toEqual([]);
  });
});
