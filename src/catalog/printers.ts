/** The printers offered, by their makers' published specs. Pure data: nobody here has printed a bot on any of them. */
import type { PrinterProfile } from "@/model/v1/printer";
import { GENERIC_FDM } from "@/print/profile";

export type PrinterPreset = Pick<PrinterProfile, "name" | "bed" | "nozzleMm" | "slicer"> & { id: string };

/** Said beside every named machine. */
export const PRESET_NOTE = "from the maker's published specs, not test-printed by us";

const cube = (mm: number) => ({ x: mm, y: mm, z: mm });

/** The generic printer first (the default), then common machines. Bed: width × depth × height in mm. */
export const PRINTERS: PrinterPreset[] = [
  { id: GENERIC_FDM.presetId, name: GENERIC_FDM.name, bed: GENERIC_FDM.bed, nozzleMm: GENERIC_FDM.nozzleMm, slicer: GENERIC_FDM.slicer },
  { id: "bambu-a1-mini", name: "Bambu Lab A1 mini", bed: cube(180), nozzleMm: 0.4, slicer: "Bambu Studio" },
  { id: "bambu-a1", name: "Bambu Lab A1", bed: cube(256), nozzleMm: 0.4, slicer: "Bambu Studio" },
  { id: "prusa-mk4s", name: "Prusa MK4S", bed: { x: 250, y: 210, z: 220 }, nozzleMm: 0.4, slicer: "PrusaSlicer" },
  { id: "creality-ender-3-v3-se", name: "Creality Ender-3 V3 SE", bed: { x: 220, y: 220, z: 250 }, nozzleMm: 0.4, slicer: "Cura" },
];

export const CUSTOM_ID = "custom";
export const MATERIALS: PrinterProfile["material"][] = ["PLA", "PETG"];
export const SLICERS: PrinterProfile["slicer"][] = ["PrusaSlicer", "OrcaSlicer", "Bambu Studio", "Cura", "other"];
export const NOZZLES_MM = [0.2, 0.4, 0.6, 0.8];
/** The bed sizes a custom printer may have (mm). */
export const BED_MM = { min: 80, max: 1000 };

/** The profile for a listed printer. `from`: the one it replaces, whose filament is kept. */
export function printerFrom(presetId: string, from: PrinterProfile = GENERIC_FDM): PrinterProfile {
  const p = PRINTERS.find((x) => x.id === presetId) ?? PRINTERS[0];
  return { presetId: p.id, name: p.name, bed: { ...p.bed }, nozzleMm: p.nozzleMm, material: from.material, slicer: p.slicer };
}

/** A printer of your own, starting from the one you had. */
export const customPrinter = (from: PrinterProfile = GENERIC_FDM): PrinterProfile => ({ ...from, bed: { ...from.bed }, presetId: CUSTOM_ID, name: "My printer" });

/** Not one of the listed machines: also a preset from another version of Poiara. */
export const isCustom = (p: PrinterProfile): boolean => !PRINTERS.some((x) => x.id === p.presetId);
