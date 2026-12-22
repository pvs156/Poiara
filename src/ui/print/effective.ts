/** Which printer a project is worked out for, and who chose it. Pure. */
import type { ProjectDoc } from "@/model/project";
import type { PrinterProfile } from "@/model/v1/printer";
import { ASSUMED_BED } from "@/print/prep";
import { GENERIC_FDM, unknownPrinter } from "@/print/profile";

export type Effective = { printer: PrinterProfile; /** "named": the person named it, and its bed size isn't known. */ from: "project" | "default" | "named" | "assumed" };

export const samePrinter = (a: PrinterProfile, b: PrinterProfile): boolean =>
  a.presetId === b.presetId && a.name === b.name && a.nozzleMm === b.nozzleMm && a.material === b.material && a.slicer === b.slicer && a.bed.x === b.bed.x && a.bed.y === b.bed.y && a.bed.z === b.bed.z;

/**
 * The same printer the checks and the build pack use (printerOf). A project gets its copy of the default with its
 * first parts (PrinterMount), so before that the default is already its printer, and later changes don't move it.
 */
export function effectivePrinter(doc: Pick<ProjectDoc, "printer" | "parts" | "brief">, usual: PrinterProfile | null): Effective {
  if (doc.printer) return { printer: doc.printer, from: usual && samePrinter(doc.printer, usual) ? "default" : "project" };
  const name = unknownPrinter(doc);
  if (name) return { printer: { ...GENERIC_FDM, name }, from: "named" };
  if (!doc.parts.length && usual) return { printer: usual, from: "default" };
  return { printer: GENERIC_FDM, from: "assumed" };
}

export const FROM_TEXT: Record<Effective["from"], string> = {
  project: "this project's own printer",
  default: "your default printer",
  named: `whose ${ASSUMED_BED}`,
  assumed: "not chosen yet, so these sizes are assumed",
};
