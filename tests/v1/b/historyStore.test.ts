import { describe, it, expect, afterEach, beforeEach, vi } from "vitest";
import { capture } from "@/history/version";
import type { Version } from "@/history/types";
import type { ProjectDoc } from "@/model/project";
import { designWith, saved } from "../_kit/docs";
import { fakeBrowser, type FakeBrowser } from "../_kit/browser";

const KEY = "poiara.history.v1";
const doc = designWith(["clock", "face"], "rounded-cube", "a clock");
const wide = (width: number): ProjectDoc => ({ ...doc, shell: { ...doc.shell, params: { ...doc.shell.params, width } } });
const design = (d: ProjectDoc = doc) => ({ id: "d-1", doc: d, name: "a clock" });

let browser: FakeBrowser;
beforeEach(() => {
  vi.resetModules();
  vi.useFakeTimers({ now: new Date("2026-12-21T10:00:00.000Z") });
  browser = fakeBrowser();
});
afterEach(() => {
  browser.restore();
  vi.useRealTimers();
});
const load = () => import("@/stores/history");
const later = (ms: number) => vi.setSystemTime(Date.now() + ms);

describe("saving a named version", () => {
  it("stores it newest first, trims the name, and survives a reload", async () => {
    const h = await load();
    const a = h.saveNamed(design(), "  Clock ");
    const b = h.saveNamed(design(wide(140)), "Wide");
    expect(h.versionsOf("d-1").map((v) => [v.id, v.label, v.kind])).toEqual([[b, "Wide", "named"], [a, "Clock", "named"]]);
    vi.resetModules();
    expect((await load()).versionsOf("d-1").map((v) => v.label)).toEqual(["Wide", "Clock"]);
  });
  it("needs a name and a design with something in it", async () => {
    const h = await load();
    expect(h.saveNamed(design(), "  ")).toBeNull();
    expect(h.saveNamed(design({ ...doc, parts: [], features: [] }), "Empty")).toBeNull();
    expect(h.versionsOf("d-1")).toEqual([]);
  });
  it("a write failure sets the visible error and returns null, so nobody says it was saved", async () => {
    const h = await load();
    browser.failWrites(true);
    expect(h.saveNamed(design(), "Clock")).toBeNull();
    expect(h.useHistory.getState().writeError).toMatch(/Couldn't save/);
    browser.failWrites(false);
    expect(h.saveNamed(design(), "Clock again")).toBeTruthy();
    expect(h.useHistory.getState().writeError).toBeNull();
  });
  it("a refused one is not in the list, however often it is tried, and is not stored later", async () => {
    const h = await load();
    h.saveNamed(design(), "First");
    browser.failWrites(true);
    h.saveNamed(design(wide(140)), "Clock");
    h.saveNamed(design(wide(140)), "Clock");
    expect(h.versionsOf("d-1").map((v) => v.label)).toEqual(["First"]);
    browser.failWrites(false);
    h.saveNamed(design(wide(140)), "Clock");
    vi.resetModules();
    expect((await load()).versionsOf("d-1").map((v) => v.label)).toEqual(["Clock", "First"]);
  });
  it("refuses past the most a design can hold instead of losing an old one on the next load", async () => {
    const h = await load();
    const many: Version[] = Array.from({ length: h.MAX_KEPT }, (_, i) => capture(doc, { id: `v-${i}`, designId: "d-1", createdAt: "2026-01-01T00:00:00.000Z", kind: "named", label: `n${i}`, designName: "x" }));
    h.useHistory.getState().setData({ byDesign: { "d-1": many } });
    expect(h.saveNamed(design(), "One more")).toBeNull();
    expect(h.useHistory.getState().writeError).toMatch(/Delete some/);
    expect(h.versionsOf("d-1")).toHaveLength(h.MAX_KEPT);
  });
});

describe("reading back", () => {
  it("skips one corrupt version and loads the rest", async () => {
    const v = (id: string) => saved(capture(doc, { id, designId: "d-1", createdAt: "2026-12-20T10:00:00.000Z", kind: "named", label: id, designName: "x" }));
    browser.values.set(KEY, JSON.stringify({ byDesign: { "d-1": [v("a"), { ...v("b"), snapshot: { parts: "??" } }, null, v("c")] } }));
    expect((await load()).versionsOf("d-1").map((x) => x.id)).toEqual(["a", "c"]);
  });
});

describe("automatic versions", () => {
  it("are taken once per change, not when the newest version already holds this design", async () => {
    const h = await load();
    h.saveNamed(design(), "Clock");
    h.saveBefore(design(), "Before adding a thing", false);
    expect(h.versionsOf("d-1")).toHaveLength(1);
    h.saveBefore(design(wide(140)), "Before adding a thing", false);
    expect(h.versionsOf("d-1").map((v) => [v.kind, v.label])[0]).toEqual(["auto", "Before adding a thing"]);
  });
  it("skip an empty design", async () => {
    const h = await load();
    h.saveBefore(design({ ...doc, parts: [], features: [] }), "x", false);
    expect(h.versionsOf("d-1")).toEqual([]);
  });
  it("a long drag makes one, from before its first step; a drag after a pause makes another", async () => {
    const h = await load();
    for (let i = 0; i < 100; i++, later(100)) h.saveBefore(design(wide(120 + i / 10)), "Before changing the width", true);
    expect(h.versionsOf("d-1").map((v) => v.snapshot.shell.params.width)).toEqual([120]);
    later(2001);
    h.saveBefore(design(wide(150)), "Before changing the width", true);
    expect(h.versionsOf("d-1").map((v) => v.snapshot.shell.params.width)).toEqual([150, 120]);
  });
  it("a drag makes none within 2 s of the last one, however that was made", async () => {
    const h = await load();
    h.saveBefore(design(wide(120)), "Before adding a thing", false);
    later(1500);
    h.saveBefore(design(wide(130)), "Before changing the width", true);
    expect(h.versionsOf("d-1")).toHaveLength(1);
  });
  it("a drag that starts within 2 s of another version never saves a design from the middle of the drag", async () => {
    const h = await load();
    h.saveBefore(design(wide(120)), "Before adding a thing", false);
    later(1000);
    for (let i = 0; i < 30; i++, later(100)) h.saveBefore(design(wide(130 + i)), "Before changing the width", true);
    expect(h.versionsOf("d-1").map((v) => v.snapshot.shell.params.width)).toEqual([120]);
    later(2001);
    h.saveBefore(design(wide(160)), "Before changing the width", true);
    expect(h.versionsOf("d-1").map((v) => v.snapshot.shell.params.width)).toEqual([160, 120]);
  });
  it("one asked for by name while the browser refuses to save is tried again, not added again", async () => {
    const h = await load();
    browser.failWrites(true);
    expect([h.saveAuto(design(), "Before a swap"), h.saveAuto(design(), "Before a swap")]).toEqual([null, null]);
    expect(h.versionsOf("d-1")).toHaveLength(1);
    browser.failWrites(false);
    expect(h.saveAuto(design(), "Before a swap")).toBe(h.versionsOf("d-1")[0].id);
    expect(h.versionsOf("d-1")).toHaveLength(1);
    expect(browser.values.get(KEY)).toContain("Before a swap");
  });
  it("keep the 20 newest per design; named and pinned ones all stay", async () => {
    const h = await load();
    h.saveNamed(design(), "Keep");
    h.pin("printed", design(wide(119)), "2026-12-21T10:00:00.000Z");
    for (let i = 0; i < 30; i++) h.saveBefore(design(wide(120 + i)), `auto ${i}`, false);
    const list = h.versionsOf("d-1");
    expect(list.filter((v) => v.kind === "auto").map((v) => v.label)).toEqual(Array.from({ length: 20 }, (_, i) => `auto ${29 - i}`));
    expect(list.filter((v) => v.kind !== "auto").map((v) => v.label)).toEqual(["Exported for printing", "Keep"]);
  });
  it("a clock set back does not stop them", async () => {
    const h = await load();
    h.saveBefore(design(wide(120)), "a", true);
    later(-3_600_000);
    h.saveBefore(design(wide(130)), "b", true);
    expect(h.versionsOf("d-1")).toHaveLength(2);
  });
});

describe("pinned versions", () => {
  it("one per revision per kind; doing it again makes it the latest and keeps the person's label", async () => {
    const h = await load();
    h.pin("printed", design(), "2026-12-21T10:00:00.000Z");
    const id = h.versionsOf("d-1")[0].id;
    h.renameVersion("d-1", id, "First print");
    h.pin("printed", design(wide(140)), "2026-12-21T11:00:00.000Z");
    h.pin("installed", design(), "2026-12-21T11:30:00.000Z");
    h.pin("printed", design(), "2026-12-21T12:00:00.000Z");
    const printed = h.versionsOf("d-1").filter((v) => v.kind === "printed");
    expect(printed.map((v) => [v.label, v.createdAt])).toEqual([["First print", "2026-12-21T12:00:00.000Z"], ["Exported for printing", "2026-12-21T11:00:00.000Z"]]);
    expect(printed[0].id).toBe(id);
    expect(h.versionsOf("d-1").filter((v) => v.kind === "installed")).toHaveLength(1);
  });
});

describe("rename, delete, move, forget", () => {
  it("renaming an automatic version makes it a named one, so it is never pruned", async () => {
    const h = await load();
    h.saveBefore(design(), "Before", false);
    const { id } = h.versionsOf("d-1")[0];
    h.renameVersion("d-1", id, "Good one");
    expect(h.versionsOf("d-1")[0]).toMatchObject({ id, kind: "named", label: "Good one" });
    h.renameVersion("d-1", id, "   ");
    expect(h.versionsOf("d-1")[0].label).toBe("Good one");
    h.deleteVersion("d-1", id);
    expect(h.versionsOf("d-1")).toEqual([]);
  });
  it("history follows a new design id, and an event still carrying the old one finds it", async () => {
    const h = await load();
    h.saveNamed(design(), "Clock");
    h.moveHistory("d-1", "d-9");
    expect(h.versionsOf("d-1")).toEqual([]);
    expect(h.versionsOf("d-9")).toMatchObject([{ label: "Clock", designId: "d-9" }]);
    expect(h.currentId("d-1")).toBe("d-9");
    expect(h.currentId("other")).toBe("other");
    h.forgetHistory("d-9");
    expect(h.useHistory.getState().data.byDesign).toEqual({});
  });
});

describe("making room for the designs themselves", () => {
  it("drops automatic versions, oldest first, and says whether it could", async () => {
    const h = await load();
    h.saveNamed(design(), "Keep");
    for (let i = 0; i < 10; i++) h.saveBefore(design(wide(120 + i)), `auto ${i}`, false);
    expect(h.dropAutomatic(5)).toBe(true);
    expect(h.versionsOf("d-1").map((v) => v.label)).toEqual(["auto 9", "auto 8", "auto 7", "auto 6", "auto 5", "Keep"]);
    expect(h.dropAutomatic(5)).toBe(false);
  });
  it("never drops one a design still points at", async () => {
    const h = await load();
    h.saveBefore(design(wide(100)), "Before swapping a part", false);
    const id = h.versionsOf("d-1")[0].id;
    for (let i = 0; i < 8; i++) h.saveBefore(design(wide(120 + i)), `auto ${i}`, false);
    expect(h.dropAutomatic(0, [id])).toBe(true);
    expect(h.versionsOf("d-1").map((v) => v.id)).toEqual([id]);
  });
  it("keeps them in memory when the storage takes nothing at all", async () => {
    const h = await load();
    for (let i = 0; i < 3; i++) h.saveBefore(design(wide(120 + i)), `auto ${i}`, false);
    browser.failWrites(true);
    expect(h.dropAutomatic(0)).toBe(false);
    expect(h.versionsOf("d-1")).toHaveLength(3);
  });
});
