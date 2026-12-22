import { describe, it, expect, afterEach, beforeEach, vi } from "vitest";
import type { ProjectDoc } from "@/model/project";
import { newProject } from "@/model/project";
import { deriveFor, restyle } from "@/derive/design";
import { selectParts } from "@/derive/selectParts";
import { assignPins } from "@/derive/assignPins";
import type { FeatureId } from "@/model/ids";
import { designWith, saved } from "../_kit/docs";
import { GOOD } from "../_kit/fields";
import { fakeBrowser, type FakeBrowser } from "../_kit/browser";

const at = "2026-12-21T10:00:00.000Z";
const clock: ProjectDoc = { ...designWith(["clock", "face"], "rounded-cube", "a clock"), region: "US" };
const listOf = (docs: Record<string, ProjectDoc>, openId = Object.keys(docs)[0]) =>
  JSON.stringify({ state: { designs: Object.entries(docs).map(([id, doc]) => ({ id, name: null, doc, updatedAt: at, baseUpdatedAt: null, dirty: false })), openId }, version: 0 });

let browser: FakeBrowser;
beforeEach(() => {
  vi.resetModules();
  vi.useFakeTimers({ now: new Date(at) });
  browser = fakeBrowser({ "poiara.designs.v1": listOf({ "d-1": clock }) });
});
afterEach(() => {
  browser.restore();
  vi.useRealTimers();
});
const later = (ms: number) => vi.setSystemTime(Date.now() + ms);

async function load() {
  const { useProject } = await import("@/model/store");
  const h = await import("@/stores/history");
  const s = () => useProject.getState();
  const versions = (id = s().openId) => h.versionsOf(id);
  const features = (ids: FeatureId[]) => s().set(deriveFor(s().project, ids, s().project.shell.styleId).patch);
  const width = (w: number) => s().set({ shell: { ...s().project.shell, params: { ...s().project.shell.params, width: w } } });
  return { useProject, h, s, versions, features, width };
}

describe("automatic versions, taken before the change", () => {
  it("a feature change and a body change", async () => {
    const { s, versions, features } = await load();
    features(["clock", "face", "nod"]);
    s().set(restyle(s().project, "retro-tv").patch);
    expect(versions().map((v) => [v.kind, v.label, v.snapshot.features.length])).toEqual([
      ["auto", "Before changing the body to Retro TV", 3],
      ["auto", 'Before adding "Nodding head"', 2],
    ]);
  });
  it("Grow to fit (several sizes at once), even right after a drag", async () => {
    const { s, versions, width } = await load();
    width(140);
    const p = s().project.shell.params;
    s().set({ shell: { ...s().project.shell, params: { ...p, width: p.width * 1.1, depth: p.depth * 1.1 } } });
    expect(versions().map((v) => v.label)).toEqual(["Before resizing the body", "Before changing the width"]);
  });
  it("a slider drag of many steps makes one, holding the size from before it", async () => {
    const { versions, width } = await load();
    for (let i = 1; i <= 60; i++, later(100)) width(110 + i);
    expect(versions()).toHaveLength(1);
    expect(versions()[0].snapshot.shell).toEqual(clock.shell);
  });
  it("a drag right after a feature change: no version from the middle of the drag, and Undo goes back to before it", async () => {
    const { s, versions, features, width } = await load();
    features(["clock", "face", "nod"]);
    const servo = saved(s().project);
    later(1000);
    for (let i = 1; i <= 30; i++, later(100)) width(servo.shell.params.width + i);
    expect(versions().map((v) => v.label)).toEqual(['Before adding "Nodding head"']);
    s().undo();
    expect(saved(s().project)).toEqual(servo);
  });
  it("a chat reply that changes the design, each one, even one size right after another change", async () => {
    const { s, versions } = await load();
    const { sendChat } = await import("@/chat/send");
    let edits: unknown[] = [];
    vi.stubGlobal("fetch", async () => new Response(JSON.stringify({ reply: "Done.", edits })));
    const start = clock.shell.params.width;
    const say = async (e: unknown[]) => ((edits = e), await sendChat("please"));
    await say([{ kind: "set_features", add: ["nod"], remove: [] }]);
    const servo = s().project.shell.params.width;
    later(500);
    await say([{ kind: "set_size", param: "width", value: servo + 5 }]);
    later(500);
    await say([{ kind: "set_size", param: "width", value: servo + 9 }]);
    later(500);
    await say([]);
    vi.unstubAllGlobals();
    expect(versions().map((v) => [v.label, v.snapshot.shell.params.width])).toEqual([
      ["Before changing the width", servo + 5],
      ["Before changing the width", servo],
      ['Before adding "Nodding head"', start],
    ]);
    s().undo();
    expect(s().project.shell.params.width).toBe(servo + 5);
  });
  it("opening a project file, and a reset", async () => {
    const { s, versions } = await load();
    s().replace(saved(designWith(["reminders"], "pod", "a pod")));
    s().reset();
    expect(versions().map((v) => v.label)).toEqual(["Before clearing the design", "Before opening a project file"]);
    expect(versions()[1].snapshot.parts).toEqual(clock.parts);
  });
  it("the chat's Undo is not called a project file", async () => {
    const { s, versions, features } = await load();
    const { restore, snapshotOf } = await import("@/chat/edits");
    const snap = snapshotOf(s().project);
    features(["clock"]);
    s().replace(restore(s().project, snap));
    expect(versions()[0].label).toBe("Before undoing a chat change");
  });
  it("a copy from the account that replaces the design, open or not; the same design again makes none", async () => {
    browser.values.set("poiara.designs.v1", listOf({ "d-1": clock, "d-2": { ...clock, prompt: "second" } }));
    const { s, versions } = await load();
    const other = designWith(["clock"], "pod", "from the account");
    s().apply({ openId: "d-1", designs: s().designs.map((d) => ({ ...d, updatedAt: "2026-12-22T00:00:00.000Z" })) });
    expect(versions("d-1")).toEqual([]);
    s().apply({ openId: "d-1", designs: s().designs.map((d) => ({ ...d, doc: other })) });
    expect(versions("d-1").map((v) => v.label)).toEqual(["Before taking the account's copy"]);
    expect(versions("d-2")[0].snapshot.prompt).toBe("second");
  });
  it("another tab's copy of the design", async () => {
    const { s, versions } = await load();
    s().set({ guide: { completed: [], current: 0 } });
    browser.otherTabWrote("poiara.designs.v1", listOf({ "d-1": { ...clock, prompt: "theirs" } }));
    expect(s().project.prompt).toBe("theirs");
    expect(versions().map((v) => v.label)).toEqual(["Before a change in another tab"]);
  });
  it("a load-time upgrade keeps the design as it was saved, once however often the page loads", async () => {
    const parts = selectParts(["clock", "face"]).map((l) => (l.partId === "ips-2.4-st7789" ? { ...l, partId: "oled-1.3-sh1106" as const } : l));
    const old: ProjectDoc = { ...clock, parts, pins: assignPins(parts) };
    const cases: Record<string, string>[] = [{ "poiara.designs.v1": listOf({ "d-1": old }) }, { "poiara.project.v1": JSON.stringify({ state: { project: old }, version: 0 }) }];
    for (const raw of cases) {
      browser.restore();
      browser = fakeBrowser(raw);
      vi.resetModules();
      const first = await load();
      expect(first.s().project.parts.some((l) => l.partId === "oled-1.3-sh1106")).toBe(false);
      expect(first.versions().map((v) => v.label)).toEqual(["Before Poiara updated its parts"]);
      expect(first.versions()[0].snapshot.parts).toEqual(old.parts);
      vi.resetModules();
      const second = await load();
      expect(second.versions()).toHaveLength(1);
      expect(Object.keys(second.h.useHistory.getState().data.byDesign)).toEqual([second.s().openId]);
    }
  });
  it("guide ticks, purchases, the printer and a blur that changes nothing make none", async () => {
    const { s, versions } = await load();
    s().set({ guide: { completed: ["kit"], current: 1 } });
    s().set({ sourcing: GOOD.sourcing, printer: GOOD.printer, region: "GB" });
    s().set({ shell: { ...s().project.shell, params: { ...s().project.shell.params } } });
    expect(versions()).toEqual([]);
    expect(s().past["d-1"] ?? []).toEqual([]);
  });
});

describe("undo and redo", () => {
  it("undo then redo returns the same doc", async () => {
    const { s, features } = await load();
    const start = saved(s().project);
    features(["clock", "face", "nod"]);
    s().set({ firmware: { status: "ok", files: {} } });
    const changed = saved(s().project);
    expect(s().undo()).toBe(true);
    expect(saved(s().project)).toEqual(start);
    expect(s().redo()).toBe(true);
    expect(saved(s().project)).toEqual(changed);
    expect(s().redo()).toBe(false);
  });
  it("undoes a whole drag at once, but each control on its own", async () => {
    const { s, width } = await load();
    for (let i = 1; i <= 20; i++, later(50)) width(110 + i);
    s().set({ shell: { ...s().project.shell, params: { ...s().project.shell.params, color: "#112233" } } });
    s().undo();
    expect(s().project.shell.params).toEqual({ ...clock.shell.params, width: 130 });
    s().undo();
    expect(s().project.shell).toEqual(clock.shell);
    expect(s().undo()).toBe(false);
  });
  it("a new edit clears redo; an edit that changes nothing does not", async () => {
    const { s, features, width } = await load();
    features(["clock"]);
    s().undo();
    s().set({ shell: { ...s().project.shell } });
    s().set({ guide: { completed: ["kit"], current: 1 } });
    expect(s().future["d-1"]).toHaveLength(1);
    width(150);
    expect(s().future["d-1"] ?? []).toEqual([]);
    expect(s().redo()).toBe(false);
  });
  it("after an undo the next drag step is a new change", async () => {
    const { s, width } = await load();
    width(120);
    s().undo();
    width(121);
    s().undo();
    expect(s().project.shell).toEqual(clock.shell);
  });
  it("never changes anything outside the design", async () => {
    const { s, features } = await load();
    features(["clock", "face", "nod"]);
    const own: Partial<ProjectDoc> = { guide: { completed: ["kit", "flash"], current: 3 }, installedAt: at, intake: GOOD.intake, costs: GOOD.costs, sourcing: GOOD.sourcing, printer: GOOD.printer, measured: GOOD.measured, sim: GOOD.sim, commission: GOOD.commission };
    s().set(own);
    for (const step of ["undo", "redo"] as const) {
      expect(s()[step]()).toBe(true);
      expect(s().project).toMatchObject(own);
      expect(s().project.layout).toBe(clock.layout);
    }
  });
  it("each design has its own, and it counts as a change (rev), so the chat's Undo steps aside", async () => {
    const { s, features } = await load();
    features(["clock"]);
    s().newDesign("another");
    expect(s().undo()).toBe(false);
    s().open("d-1");
    const { rev } = s();
    expect(s().undo()).toBe(true);
    expect(s().rev).toBe(rev + 1);
  });
  it("starts at the first real design: naming an empty one is not a step", async () => {
    const { s } = await load();
    s().newDesign();
    s().set({ prompt: "a clock", ...restyle(s().project, "rounded-cube").patch });
    expect(s().past[s().openId] ?? []).toEqual([]);
  });
  it("undoing the account's newer copy, or another tab's, keeps it as a version first", async () => {
    const { s, versions, features } = await load();
    features(["clock"]); // a step of the person's own, further back
    const newer = { ...designWith(["clock", "nod"], "pod", "from computer 2"), region: "US" as const };
    s().apply({ openId: "d-1", designs: s().designs.map((d) => ({ ...d, doc: newer, dirty: false })) });
    s().undo();
    expect(s().project.features.map((f) => f.id)).toEqual(["clock"]);
    expect(versions()[0]).toMatchObject({ kind: "auto", label: "Before undoing the account's copy" });
    expect(versions()[0].snapshot.prompt).toBe("from computer 2");
    s().redo();
    expect(s().project.prompt).toBe("from computer 2");
    s().undo();
    s().undo();
    expect(versions().filter((v) => v.snapshot.prompt === "from computer 2")).toHaveLength(1);
    later(5000);
    browser.otherTabWrote("poiara.designs.v1", listOf({ "d-1": { ...clock, prompt: "theirs" } }));
    s().undo();
    expect(versions()[0].label).toBe("Before undoing a change from another tab");
    expect(versions()[0].snapshot.prompt).toBe("theirs");
  });
  it("is not saved: after a reload there is nothing to undo, and the design is as it was left", async () => {
    const first = await load();
    first.features(["clock"]);
    vi.resetModules();
    const { s } = await load();
    expect(s().undo()).toBe(false);
    expect(s().project.features.map((f) => f.id)).toEqual(["clock"]);
    expect(browser.values.get("poiara.designs.v1")).not.toContain("past");
  });
});

describe("checkpoint and restoreVersion", () => {
  const cp = () => import("@/stores/checkpoint");
  it("checkpoint returns an id; restoreVersion puts that design back and first keeps what was there", async () => {
    const { s, h, versions, features } = await load();
    const { checkpoint, restoreVersion } = await cp();
    const id = checkpoint("before-substitution", "Before the swap");
    expect(versions()[0]).toMatchObject({ id, kind: "auto", label: "Before the swap" });
    features(["clock", "face", "nod"]);
    expect(versions()).toHaveLength(1); // the store's own version would be the same one
    s().set({ guide: { completed: ["kit"], current: 1 }, firmware: { status: "ok", files: {} } });
    expect(restoreVersion(id!)).toBe(true);
    expect(s().project.parts).toEqual(clock.parts);
    expect(s().project.guide.completed).toEqual(["kit"]);
    expect(s().project.firmware.status).toBe("none");
    expect(versions()[0]).toMatchObject({ kind: "auto", label: "Before restoring an earlier version" });
    expect(versions()[0].snapshot.features.map((f) => f.id)).toContain("nod");
    expect(s().undo()).toBe(true); // a restore can be undone too
    expect(s().project.features.map((f) => f.id)).toContain("nod");
    expect(h.useHistory.getState().writeError).toBeNull();
  });
  it("every reason has words of its own", async () => {
    const { versions, width } = await load();
    const { checkpoint } = await cp();
    const labels = (["before-substitution", "before-regeneration", "before-template-reset", "before-restore", "before-import"] as const).map((r, i) => {
      width(130 + i);
      checkpoint(r);
      return versions()[0].label;
    });
    expect(new Set(labels).size).toBe(5);
    for (const l of labels) expect(l).toMatch(/^Before /);
  });
  it("nothing to do: null for an empty design, false for an unknown version, another design's, or the same design", async () => {
    const { s } = await load();
    const { checkpoint, restoreVersion } = await cp();
    const id = checkpoint("before-import")!;
    expect(restoreVersion(id)).toBe(false);
    expect(restoreVersion("nope")).toBe(false);
    s().newDesign();
    expect(checkpoint("before-import")).toBeNull();
    expect(restoreVersion(id)).toBe(false);
  });
  it("a refused write gives null and shows the error", async () => {
    const { h } = await load();
    const { checkpoint } = await cp();
    browser.failWrites(true);
    expect(checkpoint("before-import")).toBeNull();
    expect(h.useHistory.getState().writeError).toMatch(/Couldn't save/);
  });
});

describe("duplicate", () => {
  it("a deep copy under a new id: an empty guide, not installed, no account base, and no history", async () => {
    const { s, h, versions } = await load();
    const doc: ProjectDoc = { ...clock, ...GOOD, guide: { completed: ["kit"], current: 1 }, installedAt: at, layout: "legacy" };
    s().replace(doc);
    s().rename("d-1", "Clock");
    h.saveNamed({ id: "d-1", name: "Clock", doc }, "v1");
    const id = s().duplicate("d-1")!;
    const copy = s().designs.find((d) => d.id === id)!;
    expect(copy).toMatchObject({ name: "Clock copy", baseUpdatedAt: null, dirty: true });
    expect(copy.owner).toBeUndefined();
    expect(copy.doc.guide).toEqual({ completed: [], current: 0 });
    expect(copy.doc.installedAt).toBeUndefined();
    expect(copy.doc.layout).toBe("legacy");
    expect(copy.doc.parts).toEqual(doc.parts);
    expect(copy.doc.parts).not.toBe(doc.parts);
    expect(copy.doc.printer).toEqual(GOOD.printer);
    expect(versions(id)).toEqual([]);
    expect(s().openId).toBe("d-1"); // still on the one you were on
    expect(s().duplicate("nope")).toBeNull();
  });
  it("the copy carries no checks made on the first bot, and no way back into the first one's history", async () => {
    const { s } = await load();
    s().set({ commission: GOOD.commission, substitutes: GOOD.substitutes });
    const id = s().duplicate("d-1");
    const copy = s().designs.find((d) => d.id === id)!.doc;
    expect(copy.commission).toBeUndefined();
    expect(copy.substitutes).toEqual([{ ...GOOD.substitutes[0], checkpoint: undefined }]);
  });
  it("the copy claims no parts ordered, received or measured: those are the first bot's", async () => {
    const { s } = await load();
    s().set({ sourcing: GOOD.sourcing, measured: GOOD.measured, costs: GOOD.costs });
    const id = s().duplicate("d-1");
    const copy = s().designs.find((d) => d.id === id)!;
    expect(copy.doc.sourcing).toBeUndefined();
    expect(copy.doc.measured).toBeUndefined();
    expect(copy.doc.costs).toEqual(GOOD.costs);
    expect(s().project.sourcing).toEqual(GOOD.sourcing);
  });
  it("a version becomes a new bot with that version's design and layout", async () => {
    const { s, h, versions, features } = await load();
    const id = h.saveNamed({ id: "d-1", name: "a clock", doc: clock }, "Clock")!;
    features(["clock", "face", "nod"]);
    const copy = s().duplicate("d-1", versions().find((v) => v.id === id))!;
    const d = s().designs.find((x) => x.id === copy)!;
    expect(d.name).toBe("a clock copy");
    expect(d.doc.parts).toEqual(clock.parts);
    expect(d.doc.region).toBe("US");
  });
  it("a second copy gets a number, and a long name still fits", async () => {
    const { s } = await load();
    s().rename("d-1", "x".repeat(80));
    const names = [s().duplicate("d-1"), s().duplicate("d-1")].map((id) => s().designs.find((d) => d.id === id)!.name!);
    expect(names[0]).toBe(`${"x".repeat(75)} copy`);
    expect(names[1]).toMatch(/ copy 2$/);
    for (const n of names) expect(n.length).toBeLessThanOrEqual(80);
  });
});

describe("history and the list of designs", () => {
  it("deleting a design deletes its versions and undo steps", async () => {
    const { s, versions, features } = await load();
    features(["clock"]);
    s().newDesign("other");
    s().remove("d-1");
    expect(versions("d-1")).toEqual([]);
    expect(s().past["d-1"]).toBeUndefined();
  });
  it("a design that the account dropped loses its versions; one missing from another tab's list keeps them", async () => {
    browser.values.set("poiara.designs.v1", listOf({ "d-1": clock, "d-2": clock }));
    const { s, h, versions } = await load();
    for (const id of ["d-1", "d-2"]) h.saveNamed({ id, name: "x", doc: clock }, "v");
    browser.otherTabWrote("poiara.designs.v1", listOf({ "d-1": clock }));
    expect(versions("d-2")).toHaveLength(1);
    s().newDesign("third");
    s().apply({ designs: s().designs.filter((d) => d.id !== "d-1"), openId: s().openId });
    expect(versions("d-1")).toEqual([]);
  });
  it("versions and undo steps follow a design whose id the account changed", async () => {
    const { s, versions, features } = await load();
    features(["clock"]);
    s().followId("d-1", "d-9");
    s().apply({ designs: s().designs.map((d) => ({ ...d, id: "d-9" })), openId: "d-9" });
    expect(versions("d-9")).toHaveLength(1);
    expect(s().undo()).toBe(true);
    expect(s().project.features.map((f) => f.id)).toEqual(["clock", "face"]);
  });
  it("when the storage is full, automatic versions make room for the design itself", async () => {
    const { s, h, width } = await load();
    h.saveNamed({ id: "d-1", name: "x", doc: clock }, "Keep");
    for (let i = 0; i < 12; i++, later(3000)) width(120 + i);
    const used = () => [...browser.values.values()].reduce((n, v) => n + v.length, 0);
    const limit = used() + 200;
    const set = (globalThis as unknown as { localStorage: { setItem: (k: string, v: string) => void } }).localStorage;
    const real = set.setItem;
    set.setItem = (k, v) => {
      if (used() - (browser.values.get(k)?.length ?? 0) + v.length > limit) throw new DOMException("full", "QuotaExceededError");
      real(k, v);
    };
    s().set({ guide: { completed: [], current: 0, stamps: { kit: "z".repeat(3000) } } });
    expect(browser.values.get("poiara.designs.v1")).toContain("zzz");
    expect(h.versionsOf("d-1").some((v) => v.label === "Keep")).toBe(true);
    expect(h.versionsOf("d-1").length).toBeLessThan(13);
  });
});

describe("when the list of designs can't be saved", () => {
  /** Every write of the designs fails while `full` says so; the history can still be written. */
  const refuseDesigns = (full: () => boolean) => {
    const ls = (globalThis as unknown as { localStorage: { setItem: (k: string, v: string) => void } }).localStorage;
    const real = ls.setItem;
    ls.setItem = (k, v) => {
      if (k === "poiara.designs.v1" && full()) throw new DOMException("full", "QuotaExceededError");
      real(k, v);
    };
  };
  it("dropping versions to make room keeps a part swap's way back, and says that versions were removed", async () => {
    const { s, h, versions, width } = await load();
    const { checkpoint, restoreVersion } = await import("@/stores/checkpoint");
    const id = checkpoint("before-substitution")!;
    s().set({ substitutes: [{ from: "ips-2.4-st7789", to: "ips-1.69-st7789", at, checkpoint: id }] });
    for (let i = 0; i < 8; i++, later(3000)) width(120 + i);
    refuseDesigns(() => versions().length > 1);
    s().rename("d-1", "New name");
    expect(browser.values.get("poiara.designs.v1")).toContain("New name");
    expect(versions().map((v) => v.id)).toEqual([id]);
    expect(h.useStorageNotice.getState()).toMatchObject({ kind: "removed" });
    expect(restoreVersion(id)).toBe(true);
    expect(s().project.substitutes).toBeUndefined();
  });
  it("when that doesn't help, every version is put back and the person is told the design isn't saved", async () => {
    const { s, h, versions, width } = await load();
    for (let i = 0; i < 12; i++, later(3000)) width(120 + i);
    const before = versions();
    let full = true;
    refuseDesigns(() => full);
    s().rename("d-1", "New name");
    expect(versions()).toEqual(before);
    expect(JSON.parse(browser.values.get("poiara.history.v1")!).byDesign["d-1"]).toHaveLength(12);
    expect(h.useStorageNotice.getState()).toMatchObject({ kind: "unsaved" });
    full = false;
    s().rename("d-1", "Another name");
    expect(h.useStorageNotice.getState().kind).toBeNull();
  });
});

describe("a design from before V1", () => {
  it("still loads, and an empty history is no error", async () => {
    browser.values.set("poiara.designs.v1", listOf({ old: { ...newProject("old"), layout: undefined } }));
    const { s, versions } = await load();
    expect(s().project.prompt).toBe("old");
    expect(versions()).toEqual([]);
  });
});
