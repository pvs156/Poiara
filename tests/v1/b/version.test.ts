import { describe, it, expect } from "vitest";
import { AUTO_LIMIT, capture, prune, restoreInto, sameDesign, touchesBuild } from "@/history/version";
import { describeChange } from "@/history/change";
import { VersionSchema, type Version } from "@/history/types";
import { bomRows } from "@/derive/selectParts";
import { deriveFor, restyle } from "@/derive/design";
import { newProject, type ProjectDoc } from "@/model/project";
import { revisionOf } from "@/model/v1/revision";
import { designWith, saved } from "../_kit/docs";
import { GOOD } from "../_kit/fields";

const at = "2026-12-21T10:00:00.000Z";
const meta = { id: "v-1", designId: "d-1", createdAt: at, kind: "named" as const, label: "Clock", designName: "a clock" };
const clock = designWith(["clock", "face"], "rounded-cube", "a clock");
const nodding: ProjectDoc = { ...clock, ...deriveFor(clock, ["clock", "face", "nod"], "rounded-cube").patch };

describe("capture", () => {
  it("copies the design keys, the revision and the catalogue parts total of that moment, without the wires (sold by the pack, price unknown)", () => {
    const v = capture({ ...clock, guide: { completed: ["kit"], current: 2 } }, meta);
    expect(VersionSchema.parse(saved(v))).toEqual(v);
    expect(v.revision).toBe(revisionOf(clock));
    expect(v.partsCents).toBe(Math.round(bomRows(clock.parts, "US").reduce((a, r) => a + (r.partId === "wires-dupont-ff-20" ? 0 : r.total), 0) * 100));
    expect(v.snapshot).not.toHaveProperty("guide");
    expect(v.snapshot.parts).toEqual(clock.parts);
    expect(v.snapshot.parts).not.toBe(clock.parts);
  });
  it("takes a bare snapshot too, even one with no layout", () => {
    const rest = { ...capture(clock, meta).snapshot };
    delete rest.layout;
    expect(capture(rest, meta).partsCents).toBe(capture(clock, meta).partsCents);
  });
});

describe("restoreInto", () => {
  const own: Partial<ProjectDoc> = {
    guide: { completed: ["kit", "flash"], current: 4 },
    installedAt: at,
    layout: "legacy",
    region: "GB",
    intake: GOOD.intake,
    costs: GOOD.costs,
    sourcing: GOOD.sourcing,
    printer: GOOD.printer,
    measured: GOOD.measured,
    sim: GOOD.sim,
    commission: GOOD.commission,
  };
  it("puts the design keys back, clears the firmware status and leaves every other key alone", () => {
    const now: ProjectDoc = { ...nodding, ...own, firmware: { status: "ok", files: {} } };
    const back = restoreInto(now, capture(clock, meta));
    for (const k of Object.keys(own) as (keyof ProjectDoc)[]) expect(back[k], k).toEqual(now[k]);
    expect(back.parts).toEqual(clock.parts);
    expect(back.pins).toEqual(clock.pins);
    expect(back.features).toEqual(clock.features);
    expect(back.firmware).toEqual({ status: "none", files: {} });
  });
  it("removes a design key the version did not have", () => {
    const back = restoreInto({ ...clock, behavior: GOOD.behavior, template: GOOD.template, substitutes: GOOD.substitutes }, capture(clock, meta));
    expect(back.behavior).toBeUndefined();
    expect(back.template).toBeUndefined();
    expect(back.substitutes).toBeUndefined();
  });
  it("does not share objects with the version", () => {
    const v = capture(clock, meta);
    expect(restoreInto(nodding, v).parts).not.toBe(v.snapshot.parts);
  });
});

describe("sameDesign and touchesBuild", () => {
  it("ignores key order, missing-or-undefined, the layout and everything outside the design", () => {
    const { shell, ...rest } = clock;
    expect(sameDesign(clock, { shell, ...rest, behavior: undefined, layout: "legacy", region: "FR" } as ProjectDoc)).toBe(true);
    expect(sameDesign(clock, nodding)).toBe(false);
    expect(sameDesign(clock, { ...clock, behavior: GOOD.behavior })).toBe(false);
  });
  it("parts, pins and shell are the build; features alone and behavior are not", () => {
    expect(touchesBuild(clock, nodding)).toBe(true);
    expect(touchesBuild(clock, { ...clock, shell: { ...clock.shell, params: { ...clock.shell.params, width: 150 } } })).toBe(true);
    expect(touchesBuild(clock, { ...clock, behavior: GOOD.behavior, prompt: "x" })).toBe(false);
    expect(touchesBuild(clock, { ...clock, parts: clock.parts.map((l) => ({ ...l, role: "other words" })) })).toBe(false);
  });
});

describe("prune", () => {
  const v = (n: number, kind: Version["kind"]): Version => capture(clock, { ...meta, id: `v-${n}`, kind });
  it("keeps the 20 newest automatic versions and every named and pinned one", () => {
    // newest first, as they are stored
    const list = Array.from({ length: 60 }, (_, i) => v(i, i % 10 === 9 ? (["named", "printed", "installed", "bought"] as const)[Math.floor(i / 10) % 4] : "auto"));
    const kept = prune(list);
    expect(kept.filter((x) => x.kind === "auto").map((x) => x.id)).toEqual(list.filter((x) => x.kind === "auto").slice(0, AUTO_LIMIT).map((x) => x.id));
    expect(kept.filter((x) => x.kind !== "auto")).toHaveLength(6);
    expect(AUTO_LIMIT).toBe(20);
  });
  it("an automatic version the design still points at (a part swap's way back) is not the one dropped", () => {
    const list = Array.from({ length: 25 }, (_, i) => v(i, "auto"));
    const kept = prune(list, ["v-24"]);
    expect(kept).toHaveLength(AUTO_LIMIT);
    expect(kept.at(-1)!.id).toBe("v-24");
    expect(kept.some((x) => x.id === "v-19")).toBe(false);
  });
});

describe("describeChange", () => {
  const shell = (p: Partial<ProjectDoc["shell"]["params"]>): ProjectDoc => ({ ...clock, shell: { ...clock.shell, params: { ...clock.shell.params, ...p } } });
  it("names what is about to change", () => {
    expect(describeChange(clock, nodding)).toEqual({ label: 'Before adding "Nodding head"', drag: null });
    expect(describeChange(nodding, clock)).toEqual({ label: 'Before removing "Nodding head"', drag: null });
    expect(describeChange(clock, { ...clock, ...restyle(clock, "pod").patch }).label).toMatch(/^Before changing the body to /);
    expect(describeChange(clock, shell({ width: 150, depth: 150 }))).toEqual({ label: "Before resizing the body", drag: null });
    expect(describeChange(clock, { ...clock, substitutes: GOOD.substitutes, pins: [] }).label).toBe("Before swapping a part");
    expect(describeChange(clock, { ...clock, parts: [], pins: [] }).label).toBe("Before changing the parts");
    expect(describeChange(clock, { ...clock, pins: [] }).label).toBe("Before changing the wiring");
    expect(describeChange(clock, { ...clock, template: GOOD.template }).label).toBe("Before changing the template");
  });
  it("one size, the colour, the behavior and the description come in bursts, each with its own key", () => {
    expect(describeChange(clock, shell({ width: 150 }))).toEqual({ label: "Before changing the width", drag: "width" });
    expect(describeChange(clock, shell({ color: "#112233" }))).toEqual({ label: "Before changing the colour", drag: "color" });
    expect(describeChange(clock, { ...clock, behavior: GOOD.behavior })).toEqual({ label: "Before changing the behavior", drag: "behavior" });
    expect(describeChange(clock, { ...clock, prompt: "b" })).toEqual({ label: "Before changing the description", drag: "prompt" });
  });
  it("an empty design's first change still has a label", () => {
    expect(describeChange(newProject(""), clock).label).toMatch(/^Before adding/);
  });
});
