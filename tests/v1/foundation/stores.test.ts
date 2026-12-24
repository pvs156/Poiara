import { describe, it, expect, afterEach, vi } from "vitest";
import { designSnapshot, revisionOf } from "@/model/v1/revision";
import { HistoryStateSchema, VersionSchema, type Version } from "@/history/types";
import { InventoryStateSchema, OwnedItemSchema, type OwnedItem } from "@/inventory/types";
import { WorkshopStateSchema } from "@/print/profile";
import { DeviceRecordSchema, DevicesStateSchema, type DeviceRecord } from "@/devices/types";
import { settingsFor } from "@/firmware/settings";
import { olderWith as designWith, saved } from "../_kit/docs";
import { GOOD } from "../_kit/fields";
import { fakeBrowser, type FakeBrowser } from "../_kit/browser";

const at = "2026-12-21T10:00:00.000Z";
const doc = designWith(["clock", "face"]);
const version: Version = { id: "v-1", designId: "d-1", createdAt: at, kind: "named", label: "Clock", designName: "Desk clock", snapshot: designSnapshot(doc), revision: revisionOf(doc), partsCents: 4210 };
const item: OwnedItem = { id: "i-1", partId: "esp32s3-devkitc1", variant: { memory: "N8R8" }, qty: 1, checked: true, note: "from the drawer", addedAt: at, updatedAt: at };
const settings = settingsFor(doc, { timeZone: "Europe/London" });
const record: DeviceRecord = {
  mac: "A1B2C3D4E5F6",
  nickname: "Desk clock",
  designId: "d-1",
  installed: { revision: revisionOf(doc), snapshot: designSnapshot(doc), settings, firmwareVersion: "abc1234", at },
  overrides: { name: "Clocky", tz: "GMT0BST,M3.5.0/1,M10.5.0", blink: 4, nod: { min: 75, max: 105, every: 0 } },
  backup: { settings, at },
  lastContactAt: at,
  lastRead: null,
};

let browser: FakeBrowser | null = null;
afterEach(() => {
  browser?.restore();
  browser = null;
  vi.resetModules();
});

describe("the shapes the four stores hold", () => {
  it("a version, an owned item and a device record round-trip", () => {
    expect(VersionSchema.parse(saved(version))).toEqual(version);
    expect(OwnedItemSchema.parse(saved(item))).toEqual(item);
    expect(DeviceRecordSchema.parse(saved(record))).toEqual(record);
    expect(WorkshopStateSchema.parse({ printer: saved(GOOD.printer) })).toEqual({ printer: GOOD.printer });
    expect(WorkshopStateSchema.parse({ printer: null })).toEqual({ printer: null });
  });
  it("history: one corrupt version is skipped and the rest load", () => {
    const s = HistoryStateSchema.parse({ byDesign: { "d-1": [saved(version), { ...saved(version), id: "v-2", kind: "sold" }, { ...saved(version), id: "v-3", snapshot: { parts: "none" } }, { ...saved(version), id: "v-4", kind: "installed" }], "d-2": "nope" } });
    expect(s.byDesign["d-1"]!.map((v) => v.id)).toEqual(["v-1", "v-4"]);
    expect("d-2" in s.byDesign).toBe(false);
  });
  it("inventory: one corrupt row is dropped and the rest are kept", () => {
    const s = InventoryStateSchema.parse({ items: [saved(item), { ...saved(item), id: "i-2", qty: 0 }, { ...saved(item), id: "i-3", partId: "warp-core" }, 7, { ...saved(item), id: "i-4" }] });
    expect(s.items.map((i) => i.id)).toEqual(["i-1", "i-4"]);
  });
  it("devices: a record never keeps the device key or the server, a bad record is dropped alone, a bad pending is null", () => {
    const withKey = { ...saved(record), installed: { ...saved(record.installed!), settings: { ...settings, device: "k".repeat(43), server: "https://example.test" } } };
    const s = DevicesStateSchema.parse({ devices: [withKey, { ...saved(record), mac: "not a mac" }, null], pending: { mac: 5 } });
    expect(s.devices).toHaveLength(1);
    expect(JSON.stringify(s)).not.toContain("kkkkkkkk");
    expect(JSON.stringify(s)).not.toContain("example.test");
    expect(s.pending).toBeNull();
    expect(DevicesStateSchema.parse({ devices: [], pending: { mac: "A1B2C3D4E5F6", version: "abc1234", startedAt: at } }).pending).toEqual({ mac: "A1B2C3D4E5F6", version: "abc1234", startedAt: at });
  });
});

describe("the four stores", () => {
  const load = async () => ({
    history: (await import("@/stores/history")).useHistory,
    inventory: (await import("@/stores/inventory")).useInventory,
    workshop: (await import("@/stores/workshop")).useWorkshop,
    devices: (await import("@/stores/devices")).useDevices,
  });

  it("start empty, each under its own key", async () => {
    browser = fakeBrowser();
    const s = await load();
    expect(s.history.getState().data).toEqual({ byDesign: {} });
    expect(s.inventory.getState().data).toEqual({ items: [] });
    expect(s.workshop.getState().data).toEqual({ printer: null });
    expect(s.devices.getState().data).toEqual({ devices: [], pending: null });
    s.history.getState().setData({ byDesign: { "d-1": [version] } });
    s.inventory.getState().setData({ items: [item] });
    s.workshop.getState().setData({ printer: GOOD.printer });
    s.devices.getState().setData({ devices: [record], pending: null });
    expect([...browser.values.keys()].sort()).toEqual(["poiara.devices.v1", "poiara.history.v1", "poiara.inventory.v1", "poiara.workshop.v1"]);
  });
  it("read back what they saved, and survive garbage under every key", async () => {
    browser = fakeBrowser({
      "poiara.history.v1": JSON.stringify({ byDesign: { "d-1": [version] } }),
      "poiara.inventory.v1": JSON.stringify({ items: [item, "junk"] }),
      "poiara.workshop.v1": JSON.stringify({ printer: GOOD.printer }),
      "poiara.devices.v1": JSON.stringify({ devices: [record], pending: null }),
    });
    let s = await load();
    expect(s.history.getState().data.byDesign["d-1"]).toEqual([version]);
    expect(s.inventory.getState().data.items).toEqual([item]);
    expect(s.workshop.getState().data.printer).toEqual(GOOD.printer);
    expect(s.devices.getState().data.devices).toEqual([record]);
    browser.restore();
    vi.resetModules();
    browser = fakeBrowser({ "poiara.history.v1": "{oops", "poiara.inventory.v1": "[]", "poiara.workshop.v1": JSON.stringify({ printer: { name: 1 } }), "poiara.devices.v1": "null" });
    s = await load();
    expect(s.history.getState().data).toEqual({ byDesign: {} });
    expect(s.inventory.getState().data).toEqual({ items: [] });
    expect(s.workshop.getState().data).toEqual({ printer: null });
    expect(s.devices.getState().data).toEqual({ devices: [], pending: null });
  });
  it("none of them touches the saved designs", async () => {
    browser = fakeBrowser({ "poiara.designs.v1": "untouched" });
    const s = await load();
    s.inventory.getState().setData({ items: [item] });
    expect(browser.values.get("poiara.designs.v1")).toBe("untouched");
  });
});
