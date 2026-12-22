/**
 * `doc.intake`: what the builder told us about themselves and the build. Owner: stream C (stream F reads and writes
 * the same field). Every key is optional: a missing key means "not asked yet". Imports only zod, ../ids and ./soft.
 */
import { z } from "zod";
import { FEATURE_IDS } from "../ids";

const UNKNOWN = z.literal("unknown");

export const IntakeSchema = z.object({
  must: z.array(z.enum(FEATURE_IDS)).optional(),
  nice: z.array(z.enum(FEATURE_IDS)).optional(),
  choice: z.string().optional(),
  /** US dollars. */
  budgetUsd: z.union([z.number().min(0), UNKNOWN]).optional(),
  skill: z.enum(["new", "some", "confident", "unknown"]).optional(),
  tools: z.union([z.array(z.string()), UNKNOWN]).optional(),
  ownsParts: z.enum(["yes", "no", "unknown"]).optional(),
  printerAccess: z.enum(["own", "service", "none", "unknown"]).optional(),
  wifi: z.enum(["yes", "no", "restricted", "unknown"]).optional(),
  canSolder: z.enum(["yes", "no", "unknown"]).optional(),
  confirmedAt: z.string().optional(),
});
export type Intake = z.infer<typeof IntakeSchema>;
