import { describe, it, expect } from "vitest";
import {
  addDesign,
  displayName,
  fromLegacy,
  initialState,
  readSaved,
  openDesign,
  removeDesign,
  renameDesign,
  updateOpen,
  upsertDesigns,
  DesignsStateSchema,
  type DesignsState,
  type LocalDesign,
} from "@/model/designs";
import { newProject } from "@/model/project";

const T = "2026-12-20T10:00:00.000Z";
const T2 = "2026-12-20T11:00:00.000Z";
const open = (s: DesignsState) => s.designs.find((d) => d.id === s.openId)!;

describe("fromLegacy", () => {
  it("turns the old saved project into the first, open design", () => {
    const s = fromLegacy(JSON.stringify({ state: { project: newProject("keep me") }, version: 0 }), "a", T)!;
    expect(s.openId).toBe("a");
    expect(s.designs).toHaveLength(1);
    expect(s.designs[0]).toEqual({ id: "a", name: null, doc: newProject("keep me"), updatedAt: T, baseUpdatedAt: null, dirty: true });
    expect(DesignsStateSchema.safeParse(s).success).toBe(true);
  });
  it("gives null for nothing, bad JSON or a non-project", () => {
    expect(fromLegacy(null, "a", T)).toBeNull();
    expect(fromLegacy("{bad", "a", T)).toBeNull();
    expect(fromLegacy(JSON.stringify({ state: { project: { hello: 1 } } }), "a", T)).toBeNull();
    expect(fromLegacy(JSON.stringify("hi"), "a", T)).toBeNull();
  });
});

describe("designs", () => {
  it("starts with one fresh, open design", () => {
    const s = initialState("a", T, "hello");
    expect(s).toEqual({ openId: "a", designs: [{ id: "a", name: null, doc: newProject("hello"), updatedAt: T, baseUpdatedAt: null, dirty: false }] });
  });

  it("adds, opens and edits only the open design", () => {
    let s = initialState("a", T, "lamp");
    s = addDesign(s, "b", T, "clock");
    expect(s.openId).toBe("b");
    expect(open(s).doc.prompt).toBe("clock");
    s = openDesign(s, "a");
    expect(open(s).doc.prompt).toBe("lamp");
    s = updateOpen(s, { ...open(s).doc, prompt: "desk lamp" }, T2);
    expect(open(s)).toMatchObject({ dirty: true, updatedAt: T2 });
    expect(open(s).doc.prompt).toBe("desk lamp");
    expect(s.designs.find((d) => d.id === "b")!.doc.prompt).toBe("clock");
    expect(s.designs.find((d) => d.id === "b")!.updatedAt).toBe(T);
  });

  it("ignores opening an id it doesn't have", () => {
    const s = initialState("a", T);
    expect(openDesign(s, "zzz")).toBe(s);
  });

  it("opens the most recent other design when the open one is removed", () => {
    let s = initialState("a", "2026-01-01T00:00:00.000Z");
    s = addDesign(s, "b", "2026-03-01T00:00:00.000Z");
    s = addDesign(s, "c", "2026-02-01T00:00:00.000Z");
    s = removeDesign(s, "c", "new", T);
    expect(s.designs.map((d) => d.id)).toEqual(["a", "b"]);
    expect(s.openId).toBe("b");
    const notOpen = removeDesign(s, "a", "new", T);
    expect(notOpen.openId).toBe("b");
  });

  it("leaves one fresh design when the last is removed", () => {
    const s = removeDesign(initialState("a", T, "x"), "a", "fresh", T2);
    expect(s.openId).toBe("fresh");
    expect(s.designs).toEqual([{ id: "fresh", name: null, doc: newProject(""), updatedAt: T2, baseUpdatedAt: null, dirty: false }]);
  });

  it("renames with a trimmed name of 1 to 80 characters", () => {
    const s = initialState("a", T);
    const r = renameDesign(s, "a", "  Desk lamp  ", T2);
    expect(r.designs[0]).toMatchObject({ name: "Desk lamp", dirty: true, updatedAt: T2 });
    expect(renameDesign(s, "a", "   ", T2)).toBe(s);
    expect(renameDesign(s, "a", "x".repeat(81), T2)).toBe(s);
  });

  it("names a design by its name, its prompt, or Untitled bot", () => {
    const d = initialState("a", T, "  a very long prompt that goes on and on past forty characters  ").designs[0];
    expect(displayName({ ...d, name: "Lamp" })).toBe("Lamp");
    expect(displayName(d)).toBe("a very long prompt that goes on and on p");
    expect(displayName({ ...d, doc: newProject("   ") })).toBe("Untitled bot");
  });

  it("upserts synced designs and follows a renamed open id", () => {
    const s = addDesign(initialState("x", T), "a", T, "lamp");
    const incoming: LocalDesign[] = [
      { id: "b", name: "Lamp", doc: newProject("lamp"), updatedAt: T2, baseUpdatedAt: T2, dirty: false },
      { id: "x", name: null, doc: newProject("x2"), updatedAt: T2, baseUpdatedAt: T2, dirty: false },
    ];
    const r = upsertDesigns(s, incoming, { a: "b" });
    expect(r.openId).toBe("b");
    expect(r.designs.map((d) => d.id).sort()).toEqual(["b", "x"]);
    expect(r.designs.find((d) => d.id === "x")!.doc.prompt).toBe("x2");
  });
});

describe("readSaved", () => {
  const legacy = JSON.stringify({ state: { project: newProject("old") }, version: 0 });
  it("prefers the designs key", () => {
    const saved = initialState("a", T, "new");
    expect(readSaved(JSON.stringify({ state: saved, version: 0 }), legacy, "z", T)).toEqual(saved);
  });
  it("reads the legacy project when the designs key is absent", () => {
    expect(readSaved(null, legacy, "z", T)!.designs[0].doc.prompt).toBe("old");
  });
  it("gives null for a corrupt value and no legacy, without throwing", () => {
    expect(readSaved("{bad", null, "z", T)).toBeNull();
    expect(readSaved(JSON.stringify({ state: { designs: [], openId: "q" } }), "{bad", "z", T)).toBeNull();
  });
});

describe("regions in saved designs", () => {
  const withBadRegion = { ...newProject("lamp"), region: "zz" };
  it("still loads a saved design whose region this build doesn't know", () => {
    const saved = { designs: [{ id: "a", name: null, doc: withBadRegion, updatedAt: T, baseUpdatedAt: null, dirty: false }], openId: "a" };
    const s = readSaved(JSON.stringify({ state: saved, version: 0 }), null, "z", T)!;
    expect(s.designs[0].doc.prompt).toBe("lamp");
    expect(s.designs[0].doc.region).toBeUndefined();
  });
  it("still migrates a legacy project whose region this build doesn't know", () => {
    const s = fromLegacy(JSON.stringify({ state: { project: withBadRegion }, version: 0 }), "a", T)!;
    expect(s.designs[0].doc.prompt).toBe("lamp");
  });
});
