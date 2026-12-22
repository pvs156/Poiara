/** `doc.commission`: where the builder is in the guide, and the results of the bot's checks. Owner: stream H. Imports only zod, ../ids and ./soft. */
import { z } from "zod";
import { PART_IDS } from "../ids";
import { softArray, softRecord } from "./soft";

export const CommissionCheckSchema = z.object({
  status: z.enum(["pass", "fail", "recheck"]),
  source: z.enum(["device", "person"]),
  /** A fingerprint of the check's wording and of the parts and pins it depends on. */
  fp: z.string(),
  at: z.string(),
  detail: z.string().optional(),
  /** For "recheck": what the result was before something it depends on changed. */
  was: z.enum(["pass", "fail"]).optional(),
});
export type CommissionCheck = z.infer<typeof CommissionCheckSchema>;

export const CommissionSchema = z.object({
  /** The guide step the builder is on, by id. */
  currentId: z.string().optional(),
  /** The operation within that step. */
  op: z.number().int().min(0).optional(),
  /** buildRevisionOf(doc) when the guide was last open. */
  revision: z.string().optional(),
  /** The guide's step ids at that revision, in order: tells a step the design gained since from one never reached. */
  steps: softArray(z.string(), 60).optional(),
  checks: softRecord(z.string(), CommissionCheckSchema).optional(),
  /** When the builder replaced a part, by part. */
  replaced: softRecord(z.enum(PART_IDS), z.string()).optional(),
});
export type Commission = z.infer<typeof CommissionSchema>;
