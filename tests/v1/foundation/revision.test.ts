import { describe, it, expect } from "vitest";
import { DESIGN_KEYS, DesignSnapshotSchema, buildRevisionOf, designSnapshot, revisionOf } from "@/model/v1/revision";
import { ProjectDocSchema, type ProjectDoc } from "@/model/project";
import { useProject } from "@/model/store";
import { snapshotOf } from "@/chat/edits";
import { designWith, saved, LEGACY_DOC } from "../_kit/docs";
import { GOOD } from "../_kit/fields";

const base = () => designWith(["clock", "face", "nod"]);

describe("design keys and snapshots", () => {
  it("names exactly the eleven design keys", () => {
    expect([...DESIGN_KEYS]).toEqual(["prompt", "features", "unsupported", "parts", "pins", "shell", "layout", "template", "substitutes", "behavior", "brief"]);
  });
  it("designSnapshot is a deep copy of the design keys and nothing else", () => {
    const doc: ProjectDoc = { ...base(), ...GOOD, installedAt: "2026-12-21T10:00:00.000Z", region: "GB" };
    const snap = designSnapshot(doc);
    expect(Object.keys(snap).sort()).toEqual([...DESIGN_KEYS].sort());
    for (const k of DESIGN_KEYS) expect(snap[k], k).toEqual(doc[k]);
    snap.parts[0].qty = 99;
    snap.shell.params.width = 1;
    snap.behavior!.rules.length = 0;
    expect(doc.parts[0].qty).toBe(1);
    expect(doc.shell.params.width).not.toBe(1);
    expect(doc.behavior!.rules.length).toBeGreaterThan(0);
  });
  it("a snapshot of an old design has no V1 keys, and every snapshot passes its schema", () => {
    const old = designSnapshot(ProjectDocSchema.parse(saved(LEGACY_DOC)));
    expect("template" in old || "substitutes" in old || "behavior" in old).toBe(false);
    expect(DesignSnapshotSchema.parse(saved(old))).toEqual(old);
    const full = designSnapshot({ ...base(), ...GOOD });
    expect(DesignSnapshotSchema.parse(saved(full))).toEqual(full);
    expect(DesignSnapshotSchema.safeParse({ ...saved(full), parts: "none" }).success).toBe(false);
  });
});

describe("revisions", () => {
  it('buildRevisionOf is "b" + 8 hex and revisionOf is "r" + 8 hex', () => {
    expect(buildRevisionOf(base())).toMatch(/^b[0-9a-f]{8}$/);
    expect(revisionOf(base())).toMatch(/^r[0-9a-f]{8}$/);
  });
  it("the same design gives the same revisions, whatever the key order and after a save and reload", () => {
    const doc: ProjectDoc = { ...base(), ...GOOD };
    const reordered = Object.fromEntries(Object.entries(doc).reverse()) as ProjectDoc;
    reordered.shell = { params: Object.fromEntries(Object.entries(doc.shell.params).reverse()) as ProjectDoc["shell"]["params"], styleId: doc.shell.styleId };
    for (const other of [reordered, ProjectDocSchema.parse(saved(doc)), { ...doc, parts: [...doc.parts].reverse(), pins: [...doc.pins].reverse() }]) {
      expect(buildRevisionOf(other)).toBe(buildRevisionOf(doc));
      expect(revisionOf(other)).toBe(revisionOf(doc));
    }
  });
  it("prompt, colour, region, the template reference and every non-design field change neither", () => {
    const doc = base();
    const same: ProjectDoc[] = [
      { ...doc, prompt: "something else" },
      { ...doc, shell: { ...doc.shell, params: { ...doc.shell.params, color: "#123456" } } },
      { ...doc, region: "IN" },
      { ...doc, template: { id: "desk-clock", version: 2 } },
      { ...doc, guide: { completed: ["kit"], current: 2 }, installedAt: "2026-12-21T10:00:00.000Z", firmware: { status: "ok", files: {} } },
      { ...doc, intake: GOOD.intake, costs: GOOD.costs, sourcing: GOOD.sourcing, printer: GOOD.printer, measured: GOOD.measured, sim: GOOD.sim, commission: GOOD.commission },
      { ...doc, unsupported: ["plays music"] },
      { ...doc, parts: doc.parts.map((l) => ({ ...l, role: "reworded" })) },
    ];
    for (const d of same) {
      expect(buildRevisionOf(d)).toBe(buildRevisionOf(doc));
      expect(revisionOf(d)).toBe(revisionOf(doc));
    }
  });
  it("what you buy, print and wire changes both", () => {
    const doc = base();
    const changed: ProjectDoc[] = [
      { ...doc, parts: doc.parts.map((l) => (l.partId === "screws-m2x8" ? { ...l, qty: 12 } : l)) },
      { ...doc, parts: doc.parts.filter((l) => l.partId !== "servo-sg90") },
      { ...doc, pins: doc.pins.map((p, i) => (i === 0 ? { ...p, boardPin: "GPIO47" } : p)) },
      { ...doc, shell: { ...doc.shell, params: { ...doc.shell.params, width: doc.shell.params.width + 1 } } },
      { ...doc, shell: { ...doc.shell, styleId: "retro-tv" } },
      { ...doc, layout: "legacy" },
      { ...doc, substitutes: GOOD.substitutes },
    ];
    for (const d of changed) {
      expect(buildRevisionOf(d)).not.toBe(buildRevisionOf(doc));
      expect(revisionOf(d)).not.toBe(revisionOf(doc));
    }
    // when a swap was made is not part of the design
    expect(buildRevisionOf({ ...doc, substitutes: [{ ...GOOD.substitutes[0], at: "later", checkpoint: undefined }] })).toBe(buildRevisionOf({ ...doc, substitutes: GOOD.substitutes }));
  });
  it("enabled features and behavior change what is installed, not what is built", () => {
    const doc = base();
    const changed: ProjectDoc[] = [
      { ...doc, features: doc.features.map((f) => (f.id === "face" ? { ...f, enabled: false } : f)) },
      { ...doc, behavior: GOOD.behavior },
      { ...doc, behavior: { rules: [] } },
    ];
    for (const d of changed) {
      expect(buildRevisionOf(d)).toBe(buildRevisionOf(doc));
      expect(revisionOf(d)).not.toBe(revisionOf(doc));
    }
    expect(revisionOf({ ...doc, features: doc.features.map((f) => ({ ...f, notes: "n" })) })).toBe(revisionOf(doc));
  });
});

describe("which patches count as a design change (NON_DESIGN_KEYS)", () => {
  const rev = () => useProject.getState().rev;
  it.each(["guide", "installedAt", "firmware", "intake", "costs", "sourcing", "printer", "measured", "sim", "commission"] as const)("a %s-only patch does not bump rev", (key) => {
    useProject.getState().replace(base());
    const before = rev();
    const value = key === "guide" ? { completed: ["kit"], current: 1 } : key === "installedAt" ? "2026-12-21T10:00:00.000Z" : key === "firmware" ? { status: "ok" as const, files: {} } : GOOD[key];
    useProject.getState().set({ [key]: value });
    expect(rev()).toBe(before);
    expect(useProject.getState().project[key]).toEqual(value);
  });
  it.each(["template", "substitutes", "behavior"] as const)("a %s patch bumps rev: it is part of the design", (key) => {
    useProject.getState().replace(base());
    const before = rev();
    useProject.getState().set({ [key]: GOOD[key] });
    expect(rev()).toBe(before + 1);
  });
  it("a patch mixing a design key with non-design keys bumps rev", () => {
    useProject.getState().replace(base());
    const before = rev();
    useProject.getState().set({ intake: GOOD.intake, prompt: "new words" });
    expect(rev()).toBe(before + 1);
  });
  it("the chat Undo snapshot is not widened", () => {
    expect(Object.keys(snapshotOf({ ...base(), ...GOOD })).sort()).toEqual(Object.keys(snapshotOf(base())).sort());
  });
});
