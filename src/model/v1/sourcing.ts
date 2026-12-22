/**
 * `doc.sourcing`: what has been ordered, received and checked for this design. Owner: stream D2.
 * No entry for a part means "needed". Imports only zod, ../ids and ./soft.
 */
import { z } from "zod";
import { PART_IDS, type PartId } from "../ids";
import { soft, softArray, softRecord } from "./soft";

export const SourcingLineSchema = z.object({
  /** "verified" is shown as "Checked by you". */
  status: z.enum(["ordered", "received", "verified", "mismatch"]),
  qty: z.number().int().min(1),
  /** The part spec's revision when the line was last set (src/catalog/partSpecs.ts). */
  specRev: z.number().int(),
  updatedAt: z.string(),
  failedChecks: z.array(z.string()).optional(),
});
export type SourcingLine = z.infer<typeof SourcingLineSchema>;

/** How many announced revisions a design remembers. */
export const MAX_BOUGHT = 20;

export const SourcingSchema = z.object({
  lines: softRecord(z.enum(PART_IDS), SourcingLineSchema),
  /** Parts whose "no longer in this design" note was dismissed. */
  dismissed: softArray(z.enum(PART_IDS), PART_IDS.length).optional(),
  // Added by stream D2. Each is optional, and a bad value is dropped without losing the lines above.
  /** The design revisions (revisionOf) a first part was already marked Ordered at, newest last: each is announced once. */
  bought: soft(softArray(z.string(), MAX_BOUGHT)),
  /** Parts being replaced after a delivery that did not match: the ids of the checks it failed. */
  replacing: soft(softRecord(z.enum(PART_IDS), z.array(z.string()))),
  /** Yes and No answers to a part's receiving checks, by check id, until they are saved as a result. */
  answers: soft(softRecord(z.enum(PART_IDS), z.record(z.string(), z.boolean()))),
  /** How many spare ones of a part the builder has said are fine. */
  spareOk: soft(softRecord(z.enum(PART_IDS), z.number().int().min(1))),
});
export type Sourcing = z.infer<typeof SourcingSchema>;

const ACQUIRED: SourcingLine["status"][] = ["ordered", "received", "verified"];

/** How many of this part are ordered, received or checked. A mismatch, or no line, counts as none. */
export function acquiredQty(sourcing: Sourcing | undefined, partId: PartId): number {
  const line = sourcing?.lines[partId];
  return line && ACQUIRED.includes(line.status) ? line.qty : 0;
}

/** True when any part of this design is ordered, received or checked: such a design is never upgraded on load. */
export function hasPurchases(doc: { sourcing?: Sourcing }): boolean {
  return Object.values(doc.sourcing?.lines ?? {}).some((line) => !!line && ACQUIRED.includes(line.status));
}
