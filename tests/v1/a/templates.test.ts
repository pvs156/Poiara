/** The library's catalogue: every template makes a design that fits, and a published version never changes quietly. */
import { describe, it, expect } from "vitest";
import { TEMPLATES, getTemplate, type Template } from "@/catalog/templates";
import { getPart } from "@/catalog/parts";
import { STYLES, allowedFeatures } from "@/geometry/styles";
import { deriveFor } from "@/derive/design";
import { withDependencies } from "@/ai/mapPrompt";
import { newProject, ProjectDocSchema } from "@/model/project";
import { DESIGN_KEYS } from "@/model/v1/revision";
import { deriveProject } from "@/ui/derive";
import { exportBlockers } from "@/ui/workspace/blockers";
import { buildGuide } from "@/guide/steps";
import { instantiateTemplate, templatePatch } from "@/templates/instantiate";
import { partsCost } from "@/templates/cost";
import type { CostEstimate } from "@/cost/types";
import { saved } from "../_kit/docs";

const key = (t: Template) => `${t.id}@${t.version}`;
const POD_SIZES = { width: 124, depth: 110.5, height: 127, cornerRadius: 18, headHeight: 0, neckGap: 0, faceScale: 1 };
const SCREEN_PINS = [
  "ips-2.4-st7789.VCC>HUB-3V3", "ips-2.4-st7789.GND>HUB-GND", "ips-2.4-st7789.SCL>GPIO12", "ips-2.4-st7789.SDA>GPIO11",
  "ips-2.4-st7789.RES>GPIO14", "ips-2.4-st7789.DC>GPIO13", "ips-2.4-st7789.CS>GPIO10", "ips-2.4-st7789.BLK>GPIO21",
];
const SCREEN_PINS_2 = ["VCC>3V3", "GND>GND", "DIN>GPIO11", "CLK>GPIO12", "CS>GPIO10", "DC>GPIO13", "RST>GPIO14", "BL>GPIO21"].map((p) => `ips-2.4-ili9341.${p}`);
const POWER_PINS = ["usbc-power-in.VBUS_OUT>HUB-5V_IN", "usbc-power-in.GND_OUT>HUB-GND_IN", "power-hub.5V_OUT>5V", "power-hub.3V3_IN>3V3", "power-hub.GND_OUT>GND"];

/**
 * What each published version is, written out by hand. If this test fails because a template's design moved, do not
 * edit its entry: raise the template's `version` and add a new entry, so designs made from the old one read "older".
 */
const PUBLISHED: Record<string, { styleId: string; features: string[]; sizes: Record<string, number>; parts: string[]; pins: string[] }> = {
  "desk-clock@1": {
    styleId: "pod",
    features: ["clock"],
    sizes: POD_SIZES,
    parts: ["esp32s3-devkitc1×1", "ips-2.4-st7789×1", "wires-dupont-ff-20×1", "screws-m2x8×10", "usbc-power-in×1", "power-hub×1", "adapter-usbc-5v3a×1"],
    pins: [...SCREEN_PINS, ...POWER_PINS],
  },
  "reminder-bot@1": {
    styleId: "pod",
    features: ["clock", "reminders", "alarm-sound", "dismiss-button"],
    sizes: POD_SIZES,
    parts: ["esp32s3-devkitc1×1", "ips-2.4-st7789×1", "buzzer-passive-12mm×1", "button-tact-12mm×1", "wires-dupont-ff-20×1", "screws-m2x8×10", "usbc-power-in×1", "power-hub×1", "adapter-usbc-5v3a×1"],
    pins: [...SCREEN_PINS, "buzzer-passive-12mm.+>GPIO4", "buzzer-passive-12mm.->HUB-GND", "button-tact-12mm.A>GPIO5", "button-tact-12mm.B>HUB-GND", ...POWER_PINS],
  },
  // Version 2: parts on sale today, in a body they go into, with the soft edges every new body has.
  "desk-clock@2": {
    styleId: "pod",
    features: ["clock"],
    sizes: { ...POD_SIZES, edgeRadius: 3 },
    parts: ["esp32s3-waveshare×1", "ips-2.4-ili9341×1", "screws-m2x8×10", "charger-usbc-5v×1"],
    pins: SCREEN_PINS_2,
  },
  "reminder-bot@2": {
    styleId: "pod",
    features: ["clock", "reminders", "alarm-sound", "dismiss-button"],
    sizes: { ...POD_SIZES, edgeRadius: 3 },
    parts: ["esp32s3-waveshare×1", "button-adafruit-4431×1", "ips-2.4-ili9341×1", "buzzer-ps1240×1", "cable-jst-ph3×1", "wires-dupont-ff-20×1", "screws-m2x8×14", "charger-usbc-5v×1"],
    pins: ["button-adafruit-4431.white>GPIO1", "button-adafruit-4431.black>GND", ...SCREEN_PINS_2, "buzzer-ps1240.leg 1>GPIO2", "buzzer-ps1240.leg 2>GND"],
  },
};

describe("the template catalogue", () => {
  it("ships the desk clock and the reminder bot, both v2, both previews with no evidence", () => {
    expect(TEMPLATES.map(key)).toEqual(["desk-clock@2", "reminder-bot@2"]);
    for (const t of TEMPLATES) expect([t.styleId, t.status, t.evidence]).toEqual(["pod", "preview", null]);
    expect(getTemplate("desk-clock")?.name).toBe("Desk clock");
    expect(getTemplate("nope")).toBeNull();
  });
  it.each(TEMPLATES)("$id says everything a card shows, and claims nothing about a physical build", (t) => {
    for (const text of [t.name, t.summary, t.connectivity, ...t.equipment]) expect(text.trim().length).toBeGreaterThan(2);
    for (const r of [t.assemblyMinutes, t.printHours, t.filamentGrams]) {
      expect(r.min).toBeGreaterThan(0);
      expect(r.max).toBeGreaterThan(r.min);
    }
    expect(JSON.stringify(t)).not.toMatch(/\b(tested|verified|qualified|proven)\b/i);
  });
  it.each(TEMPLATES)("$id lists the tools its own build guide asks for", (t) => {
    const listed = t.equipment.join("; ").toLowerCase();
    const guide = buildGuide(instantiateTemplate(t)).flatMap((s) => s.needs).join("; ").toLowerCase();
    for (const tool of ["screwdriver", "chrome or edge", "phone", "cutters", "ruler"]) {
      expect(guide, tool).toContain(tool);
      expect(listed, tool).toContain(tool);
    }
    for (const tool of ["hot glue gun with a glue stick", "foam tape", "small file or sandpaper", "tape"]) expect(t.equipment.some((x) => x.toLowerCase() === tool), tool).toBe(guide.split("; ").includes(tool));
    expect(listed).toMatch(/usb-c cable that carries data/);
    expect(listed).toMatch(/3d printer/);
  });
  it.each(TEMPLATES)("$id pins every size, and no colour", (t) => {
    const { color, ...sizes } = STYLES[t.styleId].defaults;
    expect(color).toBeTruthy();
    expect(Object.keys(t.params).sort()).toEqual(Object.keys(sizes).sort());
  });
});

describe("instantiateTemplate", () => {
  it.each(TEMPLATES)("$id: no refusal, no growth, no fit issue, every pin assigned, approved parts only, nothing blocks export", (t) => {
    const start = { ...newProject(t.name), shell: { styleId: t.styleId, params: { ...t.params, color: "#000000" } } };
    const change = deriveFor(start, t.features, t.styleId);
    expect(change.refusals).toEqual([]);
    expect(change.note).toBeNull();
    expect(change.patch.shell).toBeUndefined();

    const doc = instantiateTemplate(t);
    const d = deriveProject(doc);
    expect(d.issues).toEqual([]);
    expect(d.pinError).toBeNull();
    expect(exportBlockers(d)).toEqual([]);
    for (const l of doc.parts) {
      const part = getPart(l.partId);
      expect(part.approved, l.partId).toBe(true);
      const assigned = doc.pins.filter((p) => p.partId === l.partId).map((p) => p.partPin);
      if (part.category !== "board") expect(assigned.sort(), l.partId).toEqual(part.pins.map((p) => p.name).sort());
    }
  });
  it.each(TEMPLATES)("$id asks for exactly the features it gets: the body allows them all and nothing is added behind its back", (t) => {
    expect(allowedFeatures(t.styleId, withDependencies(t.features)).sort()).toEqual([...t.features].sort());
    expect(instantiateTemplate(t).features).toEqual(t.features.map((id) => ({ id, enabled: true })));
  });
  it.each(TEMPLATES)("$id carries its id and version, survives the schema and a save, and is pure", (t) => {
    const doc = instantiateTemplate(t);
    expect(doc.template).toEqual({ id: t.id, version: t.version });
    expect(doc.prompt).toBe(t.name);
    expect(ProjectDocSchema.parse(saved(doc))).toEqual(saved(doc));
    doc.shell.params.width = 1;
    doc.parts.length = 0;
    expect(instantiateTemplate(t).shell.params.width).toBe(t.params.width);
    expect(instantiateTemplate(t).parts.length).toBeGreaterThan(0);
  });
  it.each(TEMPLATES)("$id v$version is what was published: a change needs a version bump", (t) => {
    const doc = instantiateTemplate(t);
    const { color: _color, ...sizes } = doc.shell.params;
    void _color;
    expect(PUBLISHED[key(t)], `no published entry for ${key(t)}`).toBeDefined();
    expect({
      styleId: doc.shell.styleId,
      features: doc.features.map((f) => f.id),
      sizes,
      parts: doc.parts.map((l) => `${l.partId}×${l.qty}`),
      pins: doc.pins.map((p) => `${p.partId}.${p.partPin}>${p.boardPin}`),
    }).toEqual({ ...PUBLISHED[key(t)], features: PUBLISHED[key(t)].features });
  });
  it("templatePatch names every design key, so nothing of the design it lands on is left behind", () => {
    const patch = templatePatch(TEMPLATES[0]);
    for (const k of DESIGN_KEYS) expect(k in patch, k).toBe(true);
    expect(patch.behavior).toBeUndefined();
    expect(patch.substitutes).toBeUndefined();
    expect(patch.firmware).toEqual({ status: "none", files: {} });
    for (const k of ["region", "guide", "intake", "installedAt", "costs", "sourcing", "printer"]) expect(k in patch, k).toBe(false);
  });
});

describe("the cost on a card", () => {
  it.each(TEMPLATES)("$id: about its parts' catalogue sum, with what is left out in words", (t) => {
    const cents = instantiateTemplate(t).parts.reduce((a, l) => a + Math.round(getPart(l.partId).price * 100) * l.qty, 0);
    expect(cents).toBeGreaterThan(0);
    // the sentence is whole whatever the estimate knows; a part it has no price for is named after it
    expect(partsCost(t)).toMatch(/^about \$\d+\.\d\d in parts. US catalogue estimate, without printer, filament, tools, shipping and tax(\. Not counted, no price yet: .+)?$/);
  });
  it("counts only electronics and connectors, and names a part with no price instead of adding 0", () => {
    const line = (group: CostEstimate["lines"][number]["group"], name: string, fullCents: number | null) =>
      ({ key: name, group, name, qtyNeeded: 1, qtyAcquired: 0, packSize: 1, packsToBuy: 1, unitCents: fullCents, fullCents, remainingCents: fullCents, source: "catalog" }) as const;
    const estimate = (lines: CostEstimate["lines"]): CostEstimate => ({ currency: "USD", basis: "US catalogue estimate", checkedOn: null, lines, fullCents: 99999, remainingCents: 0, unknown: [] });
    const some = estimate([line("electronics", "Board", 1500), line("connectors", "Screws", 250), line("tools", "Iron", 3000), line("print", "Filament", 500), line("shipping", "Shipping", 700)]);
    expect(partsCost(TEMPLATES[0], () => some)).toMatch(/^about \$17\.50 in parts\. /);
    expect(partsCost(TEMPLATES[0], () => estimate([...some.lines, line("electronics", "Screen", null)]))).toBe("about $17.50 in parts. US catalogue estimate, without printer, filament, tools, shipping and tax. Not counted, no price yet: Screen");
    expect(partsCost(TEMPLATES[0], () => estimate([line("electronics", "Screen", null)]))).toMatch(/^parts price not known yet, /);
  });
});
