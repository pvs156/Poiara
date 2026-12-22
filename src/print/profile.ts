/** The printer a design is printed on. Pure. Owner: stream E. */
import { z } from "zod";
import type { ProjectDoc } from "@/model/project";
import { PrinterProfileSchema, type PrinterProfile } from "@/model/v1/printer";

export type { PrinterProfile };

/** The default: what the fit checks have always assumed. */
export const GENERIC_FDM: PrinterProfile = { presetId: "generic-fdm", name: "Generic FDM 220 × 220 × 220", bed: { x: 220, y: 220, z: 220 }, nozzleMm: 0.4, material: "PLA", slicer: "other" };

/** Typical filament densities, from material datasheets. */
export const MATERIAL_DENSITY_G_CM3: Record<PrinterProfile["material"], number> = { PLA: 1.24, PETG: 1.27 };

/** The design's printer, or the generic one. */
export function printerOf(doc: Pick<ProjectDoc, "printer">): PrinterProfile {
  return doc.printer ?? GENERIC_FDM;
}

/** The printer the person named that has no known bed size, or null once the design has a printer. */
export const unknownPrinter = (doc: Pick<ProjectDoc, "printer" | "brief">): string | null => (doc.printer ? null : doc.brief?.printerName?.trim() || null);

/** What src/stores/workshop.ts holds: the printer new designs start with. A bad saved printer reads as none. */
export const WorkshopStateSchema = z.object({ printer: PrinterProfileSchema.nullable().catch(null) });
export type WorkshopState = z.infer<typeof WorkshopStateSchema>;
export const EMPTY_WORKSHOP: WorkshopState = { printer: null };
