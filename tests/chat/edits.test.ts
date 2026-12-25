import { describe, it, expect, vi, afterEach } from "vitest";
import { newProject, type ProjectDoc } from "@/model/project";
import { STYLES, legacyMinimums } from "@/geometry/styles";
import { sliderMin } from "@/geometry/fit";
import { deriveFor } from "@/derive/design";
import { olderWith } from "../v1/_kit/docs";
import { isBuilt } from "@/model/built";
import { confirmText } from "@/chat/send";
import { parseEdits, applyEdits, needsConfirm, snapshotOf, restore, SIZE_MAX, type Edit } from "@/chat/edits";

// A synthetic over-budget parts list: when `extra.on` names a feature that is asked for, selectParts adds `extra.parts`.
const extra = vi.hoisted(() => ({ on: null as string | null, parts: [] as { partId: string; qty: number }[] }));
vi.mock("@/derive/selectParts", async (orig) => {
  const actual = await orig<typeof import("@/derive/selectParts")>();
  return {
    ...actual,
    selectParts: (features: string[], ...rest: unknown[]) => {
      const parts = (actual.selectParts as (...a: unknown[]) => ProjectDoc["parts"])(features, ...rest);
      return extra.on && features.includes(extra.on) ? [...parts, ...(extra.parts as ProjectDoc["parts"])] : parts;
    },
  };
});
afterEach(() => {
  extra.on = null;
  extra.parts = [];
});

const classic = (): ProjectDoc => {
  const d = newProject("desk bot");
  const s: ProjectDoc = { ...d, shell: { styleId: "rounded-cube", params: { ...STYLES["rounded-cube"].defaults } } };
  return { ...s, ...deriveFor(s, ["clock", "face"], "rounded-cube").patch };
};
/** An older design: its parts are placed one by one, so a made-up part can run out of power or room. */
const olderClassic = () => olderWith(["clock", "face"]);
/** A Classic at the smallest the clock and face fit: the amplifier, the microphone and the button have no room until it grows. */
const smallClassic = (): ProjectDoc => {
  const d = classic();
  return { ...d, shell: { ...d.shell, params: { ...d.shell.params, width: 112, depth: 84, height: 58, headHeight: 76 } } };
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
  it("set_body switches the body to its defaults, keeps the colour, and re-derives", () => {
    const d = classic();
    const { doc, notes } = applyEdits(d, [{ kind: "set_body", styleId: "retro-tv" }]);
    expect(doc.shell.styleId).toBe("retro-tv");
    expect(doc.shell.params).toEqual({ ...STYLES["retro-tv"].defaults, color: d.shell.params.color });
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
    const min = sliderMin("rounded-cube", d.parts, d.shell.params, "width");
    const { doc, notes } = applyEdits(d, [{ kind: "set_size", param: "width", value: 10 }]);
    expect(doc.shell.params.width).toBe(min);
    expect(notes).toEqual([`width 10 → ${min} (the least it can be)`]);
  });
  it("notes a plain size change", () => {
    const { notes } = applyEdits(classic(), [{ kind: "set_size", param: "width", value: 130 }]);
    expect(notes).toEqual([`width ${classic().shell.params.width} → 130`]);
  });
  it("adds and removes features by catalog name", () => {
    const { doc, notes } = applyEdits(classic(), [{ kind: "set_features", add: ["alarm-sound"], remove: ["clock"] }]);
    expect(doc.features.map((f) => f.id)).toContain("alarm-sound");
    expect(notes).toContain("added an alarm sound");
    expect(notes).toContain("removed a clock");
  });
  it("leaves out a feature the body can't do and says so", () => {
    const d = applyEdits(classic(), [{ kind: "set_body", styleId: "pod" }]).doc;
    const { doc, refused } = applyEdits(d, [{ kind: "set_features", add: ["nod"], remove: [] }]);
    expect(doc.features.map((f) => f.id)).not.toContain("nod");
    expect(refused).toEqual(["Nodding head isn't possible on a Pod."]);
  });
  it("set_color and rename", () => {
    const r = applyEdits(classic(), [{ kind: "set_color", hex: "#3366ff" }, { kind: "rename", name: "Desk Buddy" }]);
    expect(r.doc.shell.params.color).toBe("#3366ff");
    expect(r.name).toBe("Desk Buddy");
    expect(r.notes).toEqual(["colour blue", "name → Desk Buddy"]);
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
  it("asks once the guide stands past the install step, though nothing was ticked, and says why", () => {
    const at = (currentId: string): ProjectDoc => ({ ...classic(), commission: { ...classic().commission, currentId } });
    for (const id of ["close", "wifi", "test"]) expect(needsConfirm(at(id), [size]), id).toBe(true);
    for (const id of ["kit", "flash"]) expect(needsConfirm(at(id), [size]), id).toBe(false);
    expect(isBuilt(at("test"))).toBe(false);
    expect(confirmText(at("test"))).toMatch(/If your robot is built/);
    expect(confirmText(built(classic()))).toMatch(/^This bot is already built/);
  });
});

describe("applyEdits grows bodies and refuses what can't work", () => {
  it("a set_features over the power budget leaves the doc as it was and says why", () => {
    extra.on = "speech";
    extra.parts = [{ partId: "servo-sg90", qty: 20 }];
    const d = olderClassic();
    const r = applyEdits(d, [{ kind: "set_features", add: ["speech"], remove: [] }]);
    expect(r.doc).toEqual(d);
    expect(r.refused).toContain("This draws more than a 3A adapter can give.");
    expect(r.notes).toEqual([]);
  });
  it("removing a feature from a design already too big even at the largest size still works, with no growth", () => {
    // 40 speakers: nothing fits up to the cap, so the fit warning stands; removing the face must still go through.
    const c = olderClassic();
    extra.on = "clock";
    extra.parts = Array.from({ length: 40 }, () => ({ partId: "speaker-28mm", qty: 1 }));
    const d = { ...c, parts: [...c.parts, ...(extra.parts as ProjectDoc["parts"])] };
    const r = applyEdits(d, [{ kind: "set_features", add: [], remove: ["face"] }]);
    expect(r.refused).toEqual([]);
    expect(r.doc.features.map((f) => f.id)).not.toContain("face");
    expect(r.doc.shell.params).toEqual(d.shell.params);
    expect(r.notes).toContain("removed an animated face");
  });
  it("adding to a design that can't fit even at the largest size is refused with the too-big copy", () => {
    const d = olderClassic();
    extra.on = "speech";
    extra.parts = Array.from({ length: 40 }, () => ({ partId: "speaker-28mm", qty: 1 }));
    const r = applyEdits(d, [{ kind: "set_features", add: ["speech"], remove: [] }]);
    expect(r.doc).toEqual(d);
    expect(r.refused.some((m) => m.endsWith("doesn't fit, even at the largest size."))).toBe(true);
  });
  it("a refused set_features needs no confirm on a built design", () => {
    extra.on = "speech";
    extra.parts = [{ partId: "servo-sg90", qty: 20 }];
    expect(needsConfirm(built(olderClassic()), [{ kind: "set_features", add: ["speech"], remove: [] }])).toBe(false);
  });
  it("today's parts: a second part that needs 5V is refused, because the board has one such pin", () => {
    extra.on = "speech";
    extra.parts = [{ partId: "amp-max98357a", qty: 1 }];
    const d = classic();
    const r = applyEdits(d, [{ kind: "set_features", add: ["speech"], remove: [] }]);
    expect(r.doc).toEqual(d);
    expect(r.refused.length).toBeGreaterThan(0);
  });
  it("adding voice to a small Classic grows it evenly and says so", () => {
    const d = smallClassic();
    const { doc, notes } = applyEdits(d, [{ kind: "set_features", add: ["voice"], remove: [] }]);
    const p = d.shell.params, q = doc.shell.params;
    const s = q.width / p.width;
    expect(s).toBeGreaterThan(1);
    for (const k of ["depth", "height", "headHeight"] as const) expect(q[k] / p[k]).toBeCloseTo(s, 3);
    expect(q.cornerRadius).toBe(p.cornerRadius);
    const grew = notes.filter((n) => /^Body grew \d+% to fit /.test(n));
    expect(grew).toHaveLength(1);
    expect(grew[0]).toBe(`Body grew ${Math.round((s - 1) * 100)}% to fit ${grew[0].split(" to fit ")[1]}`);
    expect(notes).toContain("added voice commands");
  });
  it("a built (legacy) design never grows", () => {
    const d = { ...smallClassic(), layout: "legacy" as const };
    const { doc, notes } = applyEdits(d, [{ kind: "set_features", add: ["voice"], remove: [] }]);
    expect(doc.shell.params).toEqual(d.shell.params);
    expect(notes.some((n) => n.startsWith("Body grew"))).toBe(false);
  });
  it("a size is clamped to what fits for a zones design, and to the legacy minimum for a built one", () => {
    const d = classic();
    const zonesMin = sliderMin("rounded-cube", d.parts, d.shell.params, "height");
    expect(applyEdits(d, [{ kind: "set_size", param: "height", value: 1 }]).doc.shell.params.height).toBe(zonesMin);
    const old = { ...olderClassic(), layout: "legacy" as const };
    const legacyMin = Math.ceil(legacyMinimums("rounded-cube", old.parts, old.shell.params.cornerRadius).height!);
    expect(applyEdits(old, [{ kind: "set_size", param: "height", value: 1 }]).doc.shell.params.height).toBe(legacyMin);
  });
  it("size notes show grown sizes to 0.1 mm", () => {
    const d = smallClassic();
    const grown = applyEdits(d, [{ kind: "set_features", add: ["voice"], remove: [] }]).doc;
    const g = { ...grown, shell: { ...grown.shell, params: { ...grown.shell.params, width: 135.24 } } };
    expect(applyEdits(g, [{ kind: "set_size", param: "width", value: 150 }]).notes).toEqual(["width 135.2 → 150"]);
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
