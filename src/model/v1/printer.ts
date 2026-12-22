/** `doc.printer`: the printer this design will be printed on. Owner: stream E. Imports only zod, ../ids and ./soft. */
import { z } from "zod";

export const PrinterProfileSchema = z.object({
  presetId: z.string(),
  name: z.string(),
  /** Millimetres. */
  bed: z.object({ x: z.number().positive(), y: z.number().positive(), z: z.number().positive() }),
  nozzleMm: z.number().positive(),
  material: z.enum(["PLA", "PETG"]),
  slicer: z.enum(["PrusaSlicer", "OrcaSlicer", "Bambu Studio", "Cura", "other"]),
});
export type PrinterProfile = z.infer<typeof PrinterProfileSchema>;
