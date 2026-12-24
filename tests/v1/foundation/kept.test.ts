/** What a browser store can't read (a newer or an older release wrote it) stays in it through this release's saves. */
import { afterEach, describe, expect, it, vi } from "vitest";
import { capture } from "@/history/version";
import { designWith } from "../_kit/docs";
import { fakeBrowser, type FakeBrowser } from "../_kit/browser";
import { GOOD } from "../_kit/fields";

let browser: FakeBrowser | null = null;
afterEach(() => {
  browser?.restore();
  browser = null;
});
const open = (values: Record<string, unknown>) => {
  vi.resetModules();
  browser = fakeBrowser(Object.fromEntries(Object.entries(values).map(([k, v]) => [k, typeof v === "string" ? v : JSON.stringify(v)])));
};
const stored = (key: string) => JSON.parse(browser!.values.get(key)!);

const owned = (id: string, partId = "servo-sg90") => ({ id, partId, variant: {}, qty: 1, checked: true, addedAt: "2026-12-20", updatedAt: "2026-12-20" });
const version = (id: string, designId = "d-1") => JSON.parse(JSON.stringify(capture(designWith(["clock"]), { id, designId, createdAt: "2026-12-20T10:00:00.000Z", kind: "named", label: id, designName: "x" })));
const strange = (id: string, designId = "d-1") => ({ ...version(id, designId), kind: "from-2031" });

it("an owned part this release doesn't know stays in the list", async () => {
  const KEY = "poiara.inventory.v1";
  open({ [KEY]: { items: [owned("a"), owned("b", "part-from-2031")] } });
  const { useInventory } = await import("@/stores/inventory");
  const { setData } = useInventory.getState();
  setData((d) => ({ items: d.items.map((x) => ({ ...x, qty: 2 })) }));
  setData((d) => ({ items: [...d.items, owned("c") as never] }));
  expect(stored(KEY).items.map((x: { id: string; qty: number }) => [x.id, x.qty])).toEqual([["a", 2], ["c", 1], ["b", 1]]);
  setData({ items: [] });
  expect(stored(KEY).items).toEqual([owned("b", "part-from-2031")]);
  browser!.otherTabWrote(KEY, JSON.stringify({ items: [] }));
  setData({ items: [] });
  expect(stored(KEY).items).toEqual([]); // another tab could read it, and took it out
});

it("a saved version this release can't read stays with its design, also when it is the only one", async () => {
  const KEY = "poiara.history.v1";
  open({ [KEY]: { byDesign: { "d-1": [strange("s-1"), version("v-1")], "d-2": [strange("s-2", "d-2")] } } });
  const h = await import("@/stores/history");
  expect(h.versionsOf("d-1").map((v) => v.id)).toEqual(["v-1"]);
  h.deleteVersion("d-1", "v-1");
  expect(stored(KEY).byDesign).toEqual({ "d-1": [strange("s-1")], "d-2": [strange("s-2", "d-2")] });
});

it("a setting this release can't read stays until another is chosen", async () => {
  const KEY = "poiara.workshop.v1";
  const printer = { name: { from: 2031 } };
  open({ [KEY]: { printer } });
  const { useWorkshop } = await import("@/stores/workshop");
  useWorkshop.getState().setData({ printer: null });
  expect(stored(KEY)).toEqual({ printer });
  useWorkshop.getState().setData({ printer: GOOD.printer });
  expect(stored(KEY)).toEqual({ printer: GOOD.printer });
});

it("a robot installed again here isn't there twice", async () => {
  const KEY = "poiara.devices.v1";
  const mac = "AABBCCDDEEFF";
  open({ [KEY]: { devices: [{ mac, from: 2031 }], pending: null } });
  const { useDevices } = await import("@/stores/devices");
  const again = { mac, nickname: "Robot", designId: null, installed: null, overrides: {}, backup: null, lastContactAt: null, lastRead: null };
  useDevices.getState().setData({ devices: [again], pending: null });
  expect(stored(KEY).devices).toEqual([again]);
});

describe("a store that can't be read at all", () => {
  it.each(["{half", JSON.stringify({ items: "a list from 2031" })])("is copied before it is written over: %s", async (raw) => {
    const KEY = "poiara.inventory.v1";
    open({ [KEY]: raw });
    const { useInventory } = await import("@/stores/inventory");
    expect([...browser!.values.keys()]).toEqual([KEY]);
    useInventory.getState().setData({ items: [] });
    expect(browser!.values.get(`${KEY}.unread`)).toBe(raw);
  });
  it("the chat too", async () => {
    const KEY = "poiara.chat.v1";
    open({ [KEY]: "{half" });
    const { useChat } = await import("@/chat/store");
    useChat.getState().push("d", { id: "m", role: "user", text: "hello" });
    expect(browser!.values.get(`${KEY}.unread`)).toBe("{half");
    expect(stored(KEY).state.byDesign.d).toHaveLength(1);
  });
});
