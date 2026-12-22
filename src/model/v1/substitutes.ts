/** `doc.substitutes`: approved part swaps applied to this design, at most 4. Owner: stream D2. Imports only zod, ../ids and ./soft. */
import { z } from "zod";
import { PART_IDS } from "../ids";
import { soft, softArray } from "./soft";

export const SubstituteSchema = z.object({
  from: z.enum(PART_IDS),
  to: z.enum(PART_IDS),
  at: z.string(),
  /** The history version taken just before the swap (src/stores/checkpoint.ts), for "Switch back". */
  checkpoint: z.string().optional(),
  // Added by stream D2. Both are optional, and a bad value is dropped without losing the swap.
  /** The design just after the swap (src/substitution/mark.ts): while it still matches, "Switch back" loses no edits. */
  mark: soft(z.string()),
  /** The body changed size to take the part, so every printed piece did. */
  resized: soft(z.boolean()),
});
export type Substitute = z.infer<typeof SubstituteSchema>;

export const MAX_SUBSTITUTES = 4;
export const SubstitutesSchema = softArray(SubstituteSchema, MAX_SUBSTITUTES);
export type Substitutes = z.infer<typeof SubstitutesSchema>;
