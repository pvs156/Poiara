/** `doc.substitutes`: approved part swaps applied to this design, at most 4. Owner: stream D2. Imports only zod, ../ids and ./soft. */
import { z } from "zod";
import { PART_IDS } from "../ids";
import { softArray } from "./soft";

export const SubstituteSchema = z.object({
  from: z.enum(PART_IDS),
  to: z.enum(PART_IDS),
  at: z.string(),
  /** The history version taken just before the swap (src/stores/checkpoint.ts), for "Switch back". */
  checkpoint: z.string().optional(),
});
export type Substitute = z.infer<typeof SubstituteSchema>;

export const MAX_SUBSTITUTES = 4;
export const SubstitutesSchema = softArray(SubstituteSchema, MAX_SUBSTITUTES);
export type Substitutes = z.infer<typeof SubstitutesSchema>;
