import { describe, it, expect } from "vitest";
import { checkpoint, restoreVersion } from "@/stores/checkpoint";
import { TEMPLATES, getTemplate } from "@/catalog/templates";
import { templateLabel, templateStatus } from "@/templates/status";
import { matchInventory } from "@/inventory/match";
import { estimateCost, formatUsd } from "@/cost/estimate";
import { partSpec } from "@/catalog/partSpecs";
import { applySubstitutes } from "@/substitution/apply";
import { GENERIC_FDM, MATERIAL_DENSITY_G_CM3, printerOf } from "@/print/profile";
import { validateBehavior } from "@/behavior/validate";
import { rulesFiring } from "@/behavior/eval";
import { behaviorSettings, designTimeZone } from "@/behavior/settings";
import { invalidateFor } from "@/commission/invalidate";
import { deviceForDesign } from "@/devices/query";
import { bomRows } from "@/derive/selectParts";
import { PART_IDS } from "@/model/ids";
import { PrinterProfileSchema } from "@/model/v1/printer";
import { designWith } from "../_kit/docs";
import { GOOD } from "../_kit/fields";

const doc = designWith(["clock", "face", "nod"]);

describe("seam 6 stubs give the neutral answer", () => {
  it("checkpoint: nothing saved, nothing restored", () => {
    expect(checkpoint("before-substitution", "Before the swap")).toBeNull();
    expect(checkpoint("before-import")).toBeNull();
    expect(restoreVersion("v-1")).toBe(false);
  });
  it("templates: none, and a design is from no template", () => {
    expect(TEMPLATES).toEqual([]);
    expect(getTemplate("desk-clock")).toBeNull();
    expect(templateStatus({ ...doc, template: GOOD.template })).toEqual({ kind: "none", diffs: [] });
    expect(templateLabel({ ...doc, template: GOOD.template })).toBeNull();
  });
  it("inventory: nothing is reused, everything is to buy", () => {
    const m = matchInventory(doc.parts, []);
    expect(m.map((x) => x.partId)).toEqual(doc.parts.map((l) => l.partId));
    for (const [i, x] of m.entries()) expect(x).toEqual({ partId: doc.parts[i].partId, required: doc.parts[i].qty, reuse: 0, uncertain: 0, rejected: 0, toBuy: doc.parts[i].qty });
  });
  it("cost: the catalogue sum of the parts, with shipping and tax unknown", () => {
    const e = estimateCost({ doc, inventory: [], pieceVolumesMm3: null });
    const cents = bomRows(doc.parts, "US").reduce((a, r) => a + Math.round(r.total * 100), 0);
    expect(e.currency).toBe("USD");
    expect(e.basis).toBe("US catalogue estimate");
    expect(e.checkedOn).toBeNull();
    expect(e.fullCents).toBe(cents);
    expect(e.remainingCents).toBe(cents);
    expect(e.unknown).toEqual(["shipping", "tax"]);
    expect(e.lines).toHaveLength(doc.parts.length);
    expect(e.lines.reduce((a, l) => a + (l.fullCents ?? 0), 0)).toBe(cents);
    expect(estimateCost({ doc: { ...doc, parts: [] }, inventory: [], pieceVolumesMm3: null }).fullCents).toBe(0);
    expect(formatUsd(4210)).toBe("$42.10");
    expect(formatUsd(0)).toBe("$0.00");
    expect(formatUsd(5)).toBe("$0.05");
    expect(formatUsd(123456)).toBe("$1234.56");
  });
  it("part specs: none yet", () => {
    for (const id of PART_IDS) expect(partSpec(id)).toBeNull();
  });
  it("substitution: the same parts list back", () => {
    expect(applySubstitutes(doc.parts, undefined)).toBe(doc.parts);
    expect(applySubstitutes(doc.parts, GOOD.substitutes)).toBe(doc.parts);
  });
  it("printer: the generic 220 mm PLA machine", () => {
    expect(PrinterProfileSchema.parse(GENERIC_FDM)).toEqual(GENERIC_FDM);
    expect(GENERIC_FDM.bed).toEqual({ x: 220, y: 220, z: 220 });
    expect(GENERIC_FDM.material).toBe("PLA");
    expect(GENERIC_FDM.nozzleMm).toBe(0.4);
    expect(printerOf(doc)).toBe(GENERIC_FDM);
    expect(MATERIAL_DENSITY_G_CM3.PLA).toBe(1.24);
    expect(MATERIAL_DENSITY_G_CM3[printerOf(doc).material]).toBe(1.24);
  });
  it("behavior: no issues, nothing fires, no settings; the design's zone wins over the fallback", () => {
    const withRules = { ...doc, behavior: GOOD.behavior };
    expect(validateBehavior(withRules)).toEqual([]);
    expect(rulesFiring(GOOD.behavior, { weekday: 3, minute: 9 * 60, event: null }, {})).toEqual([]);
    expect(behaviorSettings(withRules)).toEqual({});
    expect(designTimeZone(withRules, "America/New_York")).toBe("Europe/London");
    expect(designTimeZone(doc, "America/New_York")).toBe("America/New_York");
  });
  it("invalidation: an empty patch", () => {
    expect(invalidateFor(doc, ["ips-2.4-st7789"])).toEqual({});
  });
  it("devices: no robot for a design", () => {
    expect(deviceForDesign([], "d-1")).toBeNull();
  });
});
