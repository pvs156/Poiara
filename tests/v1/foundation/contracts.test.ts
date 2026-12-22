/**
 * The seam 6 contracts: the names, the shapes, and the answers that hold for the first version of each file and for
 * whatever its stream writes later. What a stream's own logic returns is that stream's to test, in its own folder.
 * tests/v1/foundation/filledStreams.test.ts runs this file again with every contract filled in.
 */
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
import { PART_IDS } from "@/model/ids";
import { PrinterProfileSchema } from "@/model/v1/printer";
import { designWith } from "../_kit/docs";
import { GOOD } from "../_kit/fields";

const doc = designWith(["clock", "face", "nod"]);
const isInt = (n: unknown) => typeof n === "number" && Number.isInteger(n);

describe("seam 6 contracts", () => {
  it("checkpoint: a version id or null; a version that was never saved is not restored", () => {
    for (const id of [checkpoint("before-substitution", "Before the swap"), checkpoint("before-import")]) expect(id === null || (typeof id === "string" && id.length > 0)).toBe(true);
    expect(restoreVersion("no-such-version")).toBe(false);
  });
  it("templates: a list with unique ids that getTemplate finds; an unknown id is null; a design from no template says so", () => {
    expect(Array.isArray(TEMPLATES)).toBe(true);
    expect(new Set(TEMPLATES.map((t) => t.id)).size).toBe(TEMPLATES.length);
    for (const t of TEMPLATES) expect(getTemplate(t.id), t.id).toBe(t);
    expect(getTemplate("no-such-template")).toBeNull();
    expect(templateStatus(doc)).toEqual({ kind: "none", diffs: [] });
    expect(templateLabel(doc)).toBeNull();
    const status = templateStatus({ ...doc, template: GOOD.template });
    expect(["none", "matches", "modified", "older"]).toContain(status.kind);
    expect(Array.isArray(status.diffs)).toBe(true);
    const label = templateLabel({ ...doc, template: GOOD.template });
    expect(label === null || typeof label === "string").toBe(true);
  });
  it("inventory: with nothing owned, nothing is reused and everything is to buy, one match per parts line", () => {
    const m = matchInventory(doc.parts, []);
    expect(m.map((x) => x.partId)).toEqual(doc.parts.map((l) => l.partId));
    for (const [i, x] of m.entries()) expect(x).toMatchObject({ partId: doc.parts[i].partId, required: doc.parts[i].qty, reuse: 0, uncertain: 0, rejected: 0, toBuy: doc.parts[i].qty });
  });
  it("cost: US dollars in whole cents (null where unknown), uniquely keyed lines, and what is left to pay never above the full cost", () => {
    const e = estimateCost({ doc, inventory: [], pieceVolumesMm3: null });
    expect(e.currency).toBe("USD");
    expect(e.basis).toBe("US catalogue estimate");
    expect(e.checkedOn === null || typeof e.checkedOn === "string").toBe(true);
    expect(isInt(e.fullCents) && e.fullCents >= 0).toBe(true);
    expect(isInt(e.remainingCents) && e.remainingCents >= 0 && e.remainingCents <= e.fullCents).toBe(true);
    expect(e.unknown.every((u) => typeof u === "string")).toBe(true);
    expect(e.lines.length).toBeGreaterThan(0);
    expect(new Set(e.lines.map((l) => l.key)).size).toBe(e.lines.length);
    for (const line of e.lines) for (const cents of [line.unitCents, line.fullCents, line.remainingCents]) expect(cents === null || isInt(cents), line.key).toBe(true);
  });
  it("formatUsd: dollars and always two digits of cents", () => {
    expect(formatUsd(4210)).toBe("$42.10");
    expect(formatUsd(0)).toBe("$0.00");
    expect(formatUsd(5)).toBe("$0.05");
    expect(formatUsd(123456)).toBe("$1234.56");
  });
  it("part specs: null, or a spec with every field, for every part", () => {
    for (const id of PART_IDS) {
      const spec = partSpec(id);
      if (spec === null) continue;
      expect(Array.isArray(spec.mustMatch) && Array.isArray(spec.rejectIf) && Array.isArray(spec.checks), id).toBe(true);
      expect(["none", "may-need", "needs"], id).toContain(spec.solder);
      expect(isInt(spec.specRev), id).toBe(true);
      for (const c of spec.checks) expect(typeof c.id === "string" && typeof c.text === "string", id).toBe(true);
    }
  });
  it("substitution: with no swaps the parts list is unchanged; with swaps it is still a parts list of the same length", () => {
    expect(applySubstitutes(doc.parts, undefined)).toEqual(doc.parts);
    expect(applySubstitutes(doc.parts, [])).toEqual(doc.parts);
    const before = JSON.stringify(doc.parts);
    const swapped = applySubstitutes(doc.parts, GOOD.substitutes);
    expect(JSON.stringify(doc.parts)).toBe(before); // never changed in place
    expect(swapped).toHaveLength(doc.parts.length);
    for (const l of swapped) {
      expect(PART_IDS).toContain(l.partId);
      expect(isInt(l.qty) && l.qty >= 1).toBe(true);
    }
  });
  it("printer: the generic 220 mm PLA machine for a design that names none, and the design's own when it has one", () => {
    expect(PrinterProfileSchema.parse(GENERIC_FDM)).toEqual(GENERIC_FDM);
    expect(GENERIC_FDM.bed).toEqual({ x: 220, y: 220, z: 220 });
    expect(GENERIC_FDM.material).toBe("PLA");
    expect(GENERIC_FDM.nozzleMm).toBe(0.4);
    expect(printerOf(doc)).toEqual(GENERIC_FDM);
    expect(printerOf({ ...doc, printer: GOOD.printer })).toEqual(GOOD.printer);
    expect(MATERIAL_DENSITY_G_CM3.PLA).toBe(1.24);
    expect(MATERIAL_DENSITY_G_CM3[printerOf(doc).material]).toBe(1.24);
  });
  it("behavior: a design with no rules has no issues, fires nothing and adds no settings; the design's zone wins over the fallback", () => {
    expect(validateBehavior(doc)).toEqual([]);
    expect(rulesFiring(undefined, { weekday: 3, minute: 9 * 60, event: null }, {})).toEqual([]);
    expect(rulesFiring({ rules: [] }, { weekday: 3, minute: 9 * 60, event: "startup" }, {})).toEqual([]);
    expect(behaviorSettings(doc)).toEqual({});
    const withRules = { ...doc, behavior: GOOD.behavior };
    for (const issue of validateBehavior(withRules)) expect(["error", "warning"]).toContain(issue.severity);
    for (const firing of rulesFiring(GOOD.behavior, { weekday: 3, minute: 9 * 60, event: null }, {})) expect(GOOD.behavior.rules.map((r) => r.id)).toContain(firing.ruleId);
    expect(typeof behaviorSettings(withRules)).toBe("object");
    expect(designTimeZone(withRules, "America/New_York")).toBe("Europe/London");
    expect(designTimeZone(doc, "America/New_York")).toBe("America/New_York");
  });
  it("invalidation: a patch of the guide and the commissioning record only, and an empty one when no part changed", () => {
    expect(invalidateFor(doc, [])).toEqual({});
    expect(Object.keys(invalidateFor({ ...doc, commission: GOOD.commission }, ["ips-2.4-st7789"])).filter((k) => k !== "guide" && k !== "commission")).toEqual([]);
  });
  it("devices: no robot for a design when none is known", () => {
    expect(deviceForDesign([], "d-1")).toBeNull();
  });
});
