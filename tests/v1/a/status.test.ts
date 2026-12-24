/** How a design relates to its template: matches, modified (and what differs), older, or none. */
import { describe, it, expect } from "vitest";
import { TEMPLATES, getTemplate } from "@/catalog/templates";
import { instantiateTemplate } from "@/templates/instantiate";
import { labelAgainst, statusAgainst } from "@/templates/compare";
import { templateLabel, templateStatus } from "@/templates/status";
import { deriveFor, restyle } from "@/derive/design";
import type { ProjectDoc } from "@/model/project";
import { LEGACY_DOC, designWith, saved } from "../_kit/docs";

const clock = getTemplate("desk-clock")!;
const fresh = () => instantiateTemplate(clock);
const sized = (doc: ProjectDoc, params: Partial<ProjectDoc["shell"]["params"]>): ProjectDoc => ({ ...doc, shell: { ...doc.shell, params: { ...doc.shell.params, ...params } } });
const text = (doc: ProjectDoc) => templateStatus(doc).diffs.join(" | ");

describe("templateStatus", () => {
  it.each(TEMPLATES)("a fresh $id matches, also after a save and reload", (t) => {
    for (const doc of [instantiateTemplate(t), saved(instantiateTemplate(t))]) {
      expect(templateStatus(doc)).toEqual({ kind: "matches", diffs: [] });
      expect(templateLabel(doc)).toBe(`${t.name} v2`);
    }
  });
  it("a size: modified, naming the size and both values", () => {
    const doc = sized(fresh(), { width: 130 });
    expect(templateStatus(doc)).toEqual({ kind: "modified", diffs: ["Width: 130 mm instead of 124 mm"] });
    expect(templateLabel(doc)).toBe("Modified from Desk clock v2");
    expect(text(sized(fresh(), { cornerRadius: 10, height: 140 }))).toBe("Body height: 140 mm instead of 127 mm | Corner radius: 10 mm instead of 18 mm");
    // a difference too small to see in the app's one-decimal sizes is still a difference, and is still named
    expect(templateStatus(sized(fresh(), { width: 124.04 })).diffs).toEqual(["Width: 124.04 mm instead of 124 mm"]);
  });
  it("a feature: modified, naming it and the parts it brings", () => {
    const doc = { ...fresh(), ...deriveFor(fresh(), ["clock", "alarm-sound"], "pod").patch };
    expect(templateStatus(doc).kind).toBe("modified");
    expect(templateStatus(doc).diffs).toEqual(["Added feature: Alarm sound", expect.stringMatching(/^Added part: TDK PS1240/), expect.stringMatching(/^Added part: Dupont jumper wires/)]);
    const less = instantiateTemplate(getTemplate("reminder-bot")!);
    const removed = { ...less, ...deriveFor(less, ["clock", "alarm-sound"], "pod").patch };
    expect(text(removed)).toContain("Removed feature: Reminders");
    expect(text(removed)).toContain("Removed part: Adafruit STEMMA wired button");
  });
  it("a feature switched off but still listed counts as removed", () => {
    const doc = fresh();
    expect(text({ ...doc, features: [{ id: "clock", enabled: false }] })).toBe("Removed feature: Show the time");
    expect(templateStatus({ ...doc, features: [...doc.features, { id: "nod", enabled: false }] }).kind).toBe("matches");
  });
  it("the body: modified, naming both bodies, without a line per size", () => {
    const doc = { ...fresh(), ...restyle(fresh(), "retro-tv").patch };
    expect(templateStatus(doc).kind).toBe("modified");
    expect(templateStatus(doc).diffs[0]).toBe("Body: Retro TV instead of Pod");
    expect(text(doc)).not.toMatch(/Width|Corner/);
  });
  it("a part or a quantity: modified, naming it", () => {
    const doc = fresh();
    const swapped = { ...doc, parts: doc.parts.map((l) => (l.partId === "ips-2.4-ili9341" ? { ...l, partId: "ips-1.69-st7789" as const } : l)) };
    expect(templateStatus(swapped).diffs).toEqual(expect.arrayContaining([expect.stringMatching(/^Added part: 1\.69" IPS/), expect.stringMatching(/^Removed part: Waveshare 2\.4inch/)]));
    const more = { ...doc, parts: doc.parts.map((l) => (l.partId === "screws-m2x8" ? { ...l, qty: 12 } : l)) };
    expect(templateStatus(more)).toEqual({ kind: "modified", diffs: ["Quantity of M2×8 mm self-tapping screws: 12 instead of 10"] });
  });
  it("a pin: modified, naming the part whose wiring moved; no pins at all too", () => {
    const doc = fresh();
    const moved = { ...doc, pins: doc.pins.map((p) => (p.boardPin === "GPIO21" ? { ...p, boardPin: "GPIO4" } : p)) };
    expect(templateStatus(moved)).toEqual({ kind: "modified", diffs: ["Wiring: 1 pin changed on Waveshare 2.4inch LCD Module (ILI9341, 240×320)"] });
    expect(templateStatus({ ...doc, pins: [] }).kind).toBe("modified");
    // the wire's colour and the order of the list are not the wiring
    expect(templateStatus({ ...doc, pins: [...doc.pins].reverse().map((p) => ({ ...p, color: "pink" })), parts: [...doc.parts].reverse() }).kind).toBe("matches");
  });
  it("the hand-written part placement of old bots is a different body", () => {
    expect(templateStatus({ ...fresh(), layout: "legacy" })).toEqual({ kind: "modified", diffs: ["Body: parts placed the older way"] });
  });
  it("colour, region and everything that is not the design never count", () => {
    const doc = { ...sized(fresh(), { color: "#123456" }), region: "GB", prompt: "my clock", installedAt: "2026-12-21T10:00:00Z", intake: { wifi: "yes" }, guide: { completed: ["kit"], current: 1 } } as ProjectDoc;
    expect(templateStatus(doc)).toEqual({ kind: "matches", diffs: [] });
  });
  it("going back to the template's values matches again", () => {
    expect(templateStatus(sized(sized(fresh(), { width: 130 }), { width: 124 })).kind).toBe("matches");
  });
  it("older: made from an earlier version than the library has, with what differs from the new one", () => {
    const v3 = { ...clock, version: 3, params: { ...clock.params, width: 126 } };
    expect(statusAgainst(v3, fresh())).toEqual({ kind: "older", diffs: ["Width: 124 mm instead of 126 mm"] });
    // It can't be compared with v2 any more, so the label claims neither "matches" nor "modified".
    expect(labelAgainst(v3, fresh())).toBe("Based on Desk clock v2");
  });
  it("none: no template, a template this build does not know, or a version newer than it knows", () => {
    const none = { kind: "none", diffs: [] };
    for (const doc of [designWith(["clock"], "pod"), LEGACY_DOC as unknown as ProjectDoc, { ...fresh(), template: { id: "gone", version: 1 } }, { ...fresh(), template: { id: "desk-clock", version: 9 } }]) {
      expect(templateStatus(doc)).toEqual(none);
      expect(templateLabel(doc)).toBeNull();
    }
  });
});
