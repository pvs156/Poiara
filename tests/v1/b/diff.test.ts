import { describe, it, expect } from "vitest";
import { capture } from "@/history/version";
import { diffVersions } from "@/history/diff";
import { getPart } from "@/catalog/parts";
import { deriveFor, restyle } from "@/derive/design";
import type { ProjectDoc } from "@/model/project";
import type { Rule } from "@/model/v1/behavior";
import { designWith } from "../_kit/docs";
import { GOOD } from "../_kit/fields";

const v = (doc: ProjectDoc) => capture(doc, { id: "v", designId: "d", createdAt: "2026-12-21T10:00:00.000Z", kind: "named", label: "x", designName: "x" });
const clock = designWith(["clock", "face"]);
const nodding: ProjectDoc = { ...clock, ...deriveFor(clock, ["clock", "face", "nod"], "rounded-cube").patch };

describe("diffVersions", () => {
  it("adding a servo: the part, its unit price, the higher total, the feature and its wires", () => {
    const d = diffVersions(v(clock), v(nodding));
    expect(d.same).toBe(false);
    expect(d.parts).toContainEqual({ partId: "servo-sg90", name: getPart("servo-sg90").name, change: "added", fromQty: 0, toQty: 1, unitCents: Math.round(getPart("servo-sg90").price * 100) });
    expect(d.toCents).toBeGreaterThan(d.fromCents);
    expect(d.deltaCents).toBe(d.toCents - d.fromCents);
    expect(d.features.added).toContain("nod");
    expect(d.features.removed).toEqual([]);
    expect(d.pins.some((p) => p.partId === "servo-sg90" && p.from === null && p.to)).toBe(true);
  });
  it("the other way round it is removed and cheaper", () => {
    const d = diffVersions(v(nodding), v(clock));
    expect(d.parts.find((p) => p.partId === "servo-sg90")?.change).toBe("removed");
    expect(d.deltaCents).toBeLessThan(0);
    expect(d.features.removed).toContain("nod");
  });
  it("a changed quantity", () => {
    const more = { ...clock, parts: clock.parts.map((l) => (l.partId === "screws-m2x8" ? { ...l, qty: 18 } : l)) };
    expect(diffVersions(v(clock), v(more)).parts).toEqual([expect.objectContaining({ partId: "screws-m2x8", change: "changed", fromQty: 14, toQty: 18 })]);
  });
  it("the body, the sizes and the colour", () => {
    const pod = { ...clock, ...restyle(clock, "pod").patch };
    expect(diffVersions(v(clock), v(pod)).body).toEqual({ from: "Rounded cube", to: "Pod" });
    const p = clock.shell.params;
    const wide = { ...clock, shell: { ...clock.shell, params: { ...p, width: p.width + 5, color: "#112233" } } };
    const d = diffVersions(v(clock), v(wide));
    expect(d.body).toBeNull();
    expect(d.sizes).toEqual([{ label: "Width", from: p.width, to: p.width + 5, unit: "mm" }]);
    expect(d.colour).toEqual({ from: p.color, to: "#112233" });
  });
  it("a moved wire", () => {
    const [first, ...rest] = clock.pins;
    const moved = { ...clock, pins: [{ ...first, boardPin: "GPIO48" }, ...rest] };
    expect(diffVersions(v(clock), v(moved)).pins).toEqual([{ partId: first.partId, part: getPart(first.partId).name, pin: first.partPin, from: first.boardPin, to: "GPIO48" }]);
  });
  it("behavior rules by count, and quiet hours or the time zone as a change", () => {
    const b = GOOD.behavior;
    const from = { ...clock, behavior: b };
    const to = { ...clock, behavior: { ...b, quietHours: undefined, rules: [{ ...b.rules[0], on: false }, ...b.rules.slice(2), { ...b.rules[0], id: "new1" }, { ...b.rules[0], id: "new2" }] } };
    expect(diffVersions(v(from), v(to)).behavior).toEqual({ added: 2, removed: 1, changed: 1, settings: true });
    expect(diffVersions(v(clock), v(from)).behavior).toEqual({ added: 5, removed: 0, changed: 0, settings: true });
  });
  it("names each rule that differs, with its days and its old and new time", () => {
    const rule = (id: string, text: string, time: string, days: number[], more: Partial<Rule> = {}): Rule => ({ id, on: true, when: { kind: "at", time, days }, do: [{ kind: "message", text }], ...more });
    const stretch = rule("s", "Stretch", "16:30", [2, 4]);
    const water = rule("w", "Water plants", "08:00", [6]);
    const lunch = rule("l", "Lunch", "12:00", [1]);
    const changes = (a: Rule[], b: Rule[]) => diffVersions(v({ ...clock, behavior: { rules: a } }), v({ ...clock, behavior: { rules: b } })).rules;
    expect(changes([stretch, water], [rule("s", "Stretch", "17:00", [2, 4]), water])).toEqual([{ id: "s", name: "“Stretch”", change: "changed", now: "", parts: [{ from: "at 4:30 PM, on Tuesday and Thursday", to: "at 5 PM, on Tuesday and Thursday" }] }]);
    expect(changes([stretch, water], [stretch, lunch])).toEqual([
      { id: "l", name: "“Lunch”", change: "added", now: "at 12 PM, on Monday", parts: [] },
      { id: "w", name: "“Water plants”", change: "removed", now: "at 8 AM, on Saturday", parts: [] },
    ]);
    // Everything that changed in one rule, not only its time.
    expect(changes([stretch], [rule("s", "Walk", "17:00", [2], { on: false, do: [{ kind: "message", text: "Walk" }, { kind: "sound", sound: "chime" }] })])[0].parts).toEqual([
      { from: "at 4:30 PM, on Tuesday and Thursday", to: "at 5 PM, on Tuesday" },
      { from: 'show "Stretch"', to: 'show "Walk", play a chime' },
      { from: "on", to: "off" },
    ]);
    expect(changes([stretch], [stretch, { ...lunch, on: false }])[0].now).toBe("at 12 PM, on Monday (off)");
    expect(changes([stretch], [stretch])).toEqual([]);
  });
  it("what else differs is named, so 'no differences' is never wrong", () => {
    expect(diffVersions(v(clock), v({ ...clock, prompt: "other", template: GOOD.template })).other).toEqual(["Description", "Template"]);
    expect(diffVersions(v(clock), v(clock))).toMatchObject({ same: true, parts: [], pins: [], sizes: [], other: [], deltaCents: 0 });
  });
  it("uses the totals saved with each version, and says when today's prices differ", () => {
    const old = { ...v(clock), partsCents: 100 };
    const d = diffVersions(old, v(clock));
    expect(d.fromCents).toBe(100);
    expect(d.pricesMoved).toBe(true);
    expect(diffVersions(v(clock), v(nodding)).pricesMoved).toBe(false);
  });
});
