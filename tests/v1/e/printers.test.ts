import { describe, it, expect } from "vitest";
import { BED_MM, CUSTOM_ID, NOZZLES_MM, PRESET_NOTE, PRINTERS, SLICERS, customPrinter, isCustom, printerFrom } from "@/catalog/printers";
import { GENERIC_FDM, printerOf } from "@/print/profile";
import { MIN_LAYER_S, estimate, formatGrams, formatTime, sliceSettings } from "@/print/estimate";
import { PrinterProfileSchema } from "@/model/v1/printer";
import { ProjectDocSchema } from "@/model/project";
import { bot } from "./mesh";

describe("the printers offered", () => {
  it("the first is the generic one: 220 × 220 × 220, 0.4 mm, PLA", () => {
    expect(PRINTERS[0].id).toBe(GENERIC_FDM.presetId);
    expect(printerFrom(PRINTERS[0].id)).toEqual(GENERIC_FDM);
    expect(GENERIC_FDM).toMatchObject({ bed: { x: 220, y: 220, z: 220 }, nozzleMm: 0.4, material: "PLA" });
  });
  it("then three or four common machines, each a valid profile, and none claimed as tried", () => {
    expect(PRINTERS.length - 1).toBeGreaterThanOrEqual(3);
    expect(PRINTERS.length - 1).toBeLessThanOrEqual(4);
    expect(new Set(PRINTERS.map((p) => p.id)).size).toBe(PRINTERS.length);
    for (const p of PRINTERS) expect(PrinterProfileSchema.safeParse(printerFrom(p.id)).success, p.id).toBe(true);
    expect(PRESET_NOTE).toBe("from the maker's published specs, not test-printed by us");
    expect(JSON.stringify(PRINTERS)).not.toMatch(/tested|verified|qualified|validated/i);
  });
  it("changing the machine keeps the filament you had", () => {
    expect(printerFrom(PRINTERS[1].id, { ...GENERIC_FDM, material: "PETG" }).material).toBe("PETG");
  });
  it("Custom starts from the printer you had, and an unknown preset is shown as custom", () => {
    const c = customPrinter({ ...GENERIC_FDM, material: "PETG" });
    expect(c).toMatchObject({ presetId: CUSTOM_ID, name: "My printer", bed: GENERIC_FDM.bed, material: "PETG" });
    expect(isCustom(c)).toBe(true);
    expect(isCustom({ ...c, presetId: "from-another-version" })).toBe(true);
    expect(isCustom(GENERIC_FDM)).toBe(false);
  });
  it("offers nozzles, slicers and bed limits that include the default", () => {
    expect(NOZZLES_MM).toContain(0.4);
    expect(SLICERS).toEqual(["PrusaSlicer", "OrcaSlicer", "Bambu Studio", "Cura", "other"]);
    expect(BED_MM.min).toBeLessThan(120);
    expect(BED_MM.max).toBeGreaterThan(400);
  });
});

describe("printerOf", () => {
  it("is the design's own printer, or the generic one", () => {
    const mine = printerFrom(PRINTERS[1].id);
    expect(printerOf({})).toBe(GENERIC_FDM);
    expect(printerOf({ printer: mine })).toBe(mine);
  });
  it("a bad saved printer is dropped and the design still loads", () => {
    const doc = { ...bot("pod"), printer: { presetId: "x", bed: { x: -1 } } };
    const parsed = ProjectDocSchema.safeParse(doc);
    expect(parsed.success).toBe(true);
    expect(printerOf(parsed.data!)).toBe(GENERIC_FDM);
  });
});

describe("estimates", () => {
  it("grams are volume times density, within 1 %", () => {
    expect(estimate(100_000, 50, GENERIC_FDM).grams).toBeCloseTo(124, 6);
    expect(estimate(100_000, 50, { ...GENERIC_FDM, material: "PETG" }).grams).toBeCloseTo(127, 6);
  });
  it("time is a range that comes from the assumed flow, longer for a finer nozzle", () => {
    const e = estimate(100_000, 50, GENERIC_FDM);
    expect(e.minutes[0]).toBeGreaterThan(0);
    expect(e.minutes[1]).toBeGreaterThan(e.minutes[0] * 1.5);
    // 0.45 mm line × 0.2 mm layer × 40 to 110 mm/s
    expect(e.minutes[0]).toBeCloseTo(100_000 / (0.45 * 0.2 * 110) / 60, 3);
    expect(e.minutes[1]).toBeCloseTo(100_000 / (0.45 * 0.2 * 40) / 60, 3);
    expect(estimate(100_000, 50, { ...GENERIC_FDM, nozzleMm: 0.2 }).minutes[0]).toBeGreaterThan(e.minutes[0] * 2);
  });
  it("a small tall piece is slow however little plastic it takes: every layer gets a minimum time at the slow end", () => {
    const pin = estimate(180, 19, GENERIC_FDM); // 95 layers of 0.2 mm
    expect(pin.minutes[1]).toBeCloseTo((95 * MIN_LAYER_S) / 60, 6);
    expect(formatTime(pin.minutes)).toBe("1–16 min");
    // A finer nozzle means thinner layers, so more of them.
    expect(estimate(180, 19, { ...GENERIC_FDM, nozzleMm: 0.2 }).minutes[1]).toBeCloseTo((190 * MIN_LAYER_S) / 60, 6);
  });
  it("reads as plain, rounded words", () => {
    expect(formatGrams(0.2)).toBe("under 1 g");
    expect(formatGrams(123.6)).toBe("about 124 g");
    expect(formatTime([0.3, 0.8])).toBe("1 min or less");
    expect(formatTime([12.4, 33.2])).toBe("12–34 min");
    expect(formatTime([100, 310])).toBe("1.5–5.5 h");
    expect(formatTime([10, 125])).toBe("10 min–2.5 h");
  });
  it("walls stay about 1.2 mm whatever the nozzle, and layers suit it", () => {
    expect(sliceSettings(GENERIC_FDM)).toEqual({ layerMm: 0.2, walls: 3, infillPercent: 15 });
    expect(sliceSettings({ ...GENERIC_FDM, nozzleMm: 0.6 })).toEqual({ layerMm: 0.2, walls: 2, infillPercent: 15 });
    expect(sliceSettings({ ...GENERIC_FDM, nozzleMm: 0.2 })).toEqual({ layerMm: 0.1, walls: 6, infillPercent: 15 });
  });
});
