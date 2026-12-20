import { describe, it, expect } from "vitest";
import { newProject, type ProjectDoc } from "@/model/project";
import { STYLES, minimums } from "@/geometry/styles";
import { deriveFor } from "@/derive/design";
import { parseEdits, applyEdits, needsConfirm, snapshotOf, restore, SIZE_MAX, type Edit } from "@/chat/edits";

const classic = (): ProjectDoc => {
  const d = newProject("desk bot");
  return { ...d, shell: { styleId: "rounded-cube", params: { ...STYLES["rounded-cube"].defaults } }, ...deriveFor(d, ["clock", "face"], "rounded-cube") };
};
const built = (d: ProjectDoc): ProjectDoc => ({ ...d, guide: { completed: ["flash"], current: 5 } });

describe("parseEdits", () => {
  it("keeps valid edits and drops the rest with a reason", () => {
    const { edits, dropped } = parseEdits([
      { kind: "set_body", styleId: "retro-tv" },
      { kind: "set_firmware", files: {} },
      { kind: "set_features", add: ["teleport"], remove: [] },
      { kind: "set_color", hex: "red" },
      { kind: "rename", name: "" },
      { kind: "rename", name: "x".repeat(61) },
      { kind: "rename", name: "Desk Buddy" },
    ]);
    expect(edits).toEqual([{ kind: "set_body", styleId: "retro-tv" }, { kind: "rename", name: "Desk Buddy" }]);
    expect(dropped).toHaveLength(5);
    expect(dropped.every((r) => r.length > 0)).toBe(true);
  });
});

describe("parseEdits names", () => {
  it("drops a whitespace-only name and trims a padded one", () => {
    const { edits, dropped } = parseEdits([{ kind: "rename", name: "   " }, { kind: "rename", name: ` ${"y".repeat(60)} ` }]);
    expect(dropped).toHaveLength(1);
    expect(edits).toEqual([{ kind: "rename", name: "y".repeat(60) }]);
  });
});

describe("applyEdits", () => {
  it("set_body switches the body to its defaults and re-derives", () => {
    const d = classic();
    const { doc, notes } = applyEdits(d, [{ kind: "set_body", styleId: "retro-tv" }]);
    expect(doc.shell.styleId).toBe("retro-tv");
    expect(doc.shell.params).toEqual({ ...STYLES["retro-tv"].defaults });
    expect(doc.parts.length).toBeGreaterThan(0);
    expect(notes).toContain("Body → Retro TV");
  });
  it("clamps a size above the most it can be", () => {
    const { doc, notes } = applyEdits(classic(), [{ kind: "set_size", param: "width", value: 500 }]);
    expect(doc.shell.params.width).toBe(SIZE_MAX.width);
    expect(notes).toEqual(["width 500 → 160 (the most it can be)"]);
  });
  it("clamps a size below the least it can be", () => {
    const d = classic();
    const min = Math.ceil(minimums("rounded-cube", d.parts, d.shell.params.cornerRadius).width!);
    const { doc, notes } = applyEdits(d, [{ kind: "set_size", param: "width", value: 10 }]);
    expect(doc.shell.params.width).toBe(min);
    expect(notes).toEqual([`width 10 → ${min} (the least it can be)`]);
  });
  it("notes a plain size change", () => {
    const { notes } = applyEdits(classic(), [{ kind: "set_size", param: "width", value: 92 }]);
    expect(notes).toEqual([`width ${classic().shell.params.width} → 92`]);
  });
  it("adds and removes features by catalog name", () => {
    const { doc, notes } = applyEdits(classic(), [{ kind: "set_features", add: ["alarm-sound"], remove: ["clock"] }]);
    expect(doc.features.map((f) => f.id)).toContain("alarm-sound");
    expect(notes).toContain("added Alarm sound");
    expect(notes).toContain("removed Show the time");
  });
  it("leaves out a feature the body can't do and says so", () => {
    let d = applyEdits(classic(), [{ kind: "set_body", styleId: "pod" }]).doc;
    const { doc, notes } = applyEdits(d, [{ kind: "set_features", add: ["nod"], remove: [] }]);
    expect(doc.features.map((f) => f.id)).not.toContain("nod");
    expect(notes).toEqual(["Nodding head isn't possible on a Pod"]);
  });
  it("set_color and rename", () => {
    const r = applyEdits(classic(), [{ kind: "set_color", hex: "#3366ff" }, { kind: "rename", name: "Desk Buddy" }]);
    expect(r.doc.shell.params.color).toBe("#3366ff");
    expect(r.name).toBe("Desk Buddy");
    expect(r.notes).toEqual(["color #3366ff", "name → Desk Buddy"]);
  });
  it("does not mutate its input", () => {
    const d = classic();
    const copy = structuredClone(d);
    applyEdits(d, [{ kind: "set_body", styleId: "pod" }, { kind: "set_size", param: "width", value: 99 }, { kind: "set_color", hex: "#000000" }]);
    expect(d).toEqual(copy);
  });
});

describe("applyEdits skips edits that change nothing", () => {
  it("set_features asking for what is already on leaves the doc as it was, with no notes", () => {
    const d = { ...classic(), firmware: { status: "ok" as const, files: {} } };
    const r = applyEdits(d, [{ kind: "set_features", add: ["clock"], remove: ["speech"] }]);
    expect(r.doc).toEqual(d);
    expect(r.notes).toEqual([]);
  });
  it("set_size to the current value, or clamped to it, leaves the doc as it was, with no notes", () => {
    const d = classic();
    const r = applyEdits(d, [{ kind: "set_size", param: "width", value: d.shell.params.width }]);
    expect(r.doc).toEqual(d);
    expect(r.notes).toEqual([]);
    const atMax = { ...d, shell: { ...d.shell, params: { ...d.shell.params, width: SIZE_MAX.width } } };
    const r2 = applyEdits(atMax, [{ kind: "set_size", param: "width", value: SIZE_MAX.width + 50 }]);
    expect(r2.doc).toEqual(atMax);
    expect(r2.notes).toEqual([]);
  });
});

describe("needsConfirm", () => {
  const size: Edit = { kind: "set_size", param: "width", value: 90 };
  it("is false on a built design when the structural edits change nothing", () => {
    const b = built(classic());
    expect(needsConfirm(b, [{ kind: "set_features", add: ["clock"], remove: [] }])).toBe(false);
    expect(needsConfirm(b, [{ kind: "set_body", styleId: "rounded-cube" }])).toBe(false);
    expect(needsConfirm(b, [{ kind: "set_size", param: "width", value: b.shell.params.width }])).toBe(false);
    expect(needsConfirm(b, [{ kind: "set_size", param: "width", value: b.shell.params.width }, { kind: "set_color", hex: "#123456" }])).toBe(false);
  });
  it("is true for structural edits on a built design", () => {
    expect(needsConfirm(built(classic()), [size])).toBe(true);
    expect(needsConfirm(built(classic()), [{ kind: "set_body", styleId: "pod" }])).toBe(true);
    expect(needsConfirm(built(classic()), [{ kind: "set_features", add: [], remove: ["clock"] }])).toBe(true);
  });
  it("is false for color and rename, and on an unbuilt design", () => {
    expect(needsConfirm(built(classic()), [{ kind: "set_color", hex: "#ffffff" }, { kind: "rename", name: "a" }])).toBe(false);
    expect(needsConfirm(classic(), [size])).toBe(false);
  });
});

describe("undo", () => {
  it("restore puts the snapshot back", () => {
    const d = classic();
    const snap = snapshotOf(d, "Mine");
    const { doc } = applyEdits(d, [{ kind: "set_body", styleId: "pod" }, { kind: "set_color", hex: "#000000" }]);
    expect(snapshotOf(restore(doc, snap))).toEqual(snapshotOf(d));
    expect(snap.name).toBe("Mine");
  });
});
