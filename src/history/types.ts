/** A saved version of a design. Pure types for src/stores/history.ts. Owner: stream B. */
import { z } from "zod";
import { DesignSnapshotSchema } from "@/model/v1/revision";
import { softArray, softRecord } from "@/model/v1/soft";

export const VERSION_KINDS = ["named", "auto", "printed", "installed", "bought"] as const;
export type VersionKind = (typeof VERSION_KINDS)[number];

export const VersionSchema = z.object({
  id: z.string().min(1),
  designId: z.string().min(1),
  createdAt: z.string(),
  kind: z.enum(VERSION_KINDS),
  label: z.string(),
  designName: z.string(),
  snapshot: DesignSnapshotSchema,
  /** revisionOf(snapshot) when it was taken. */
  revision: z.string(),
  /** The catalogue parts total when it was taken, in US cents, so later price changes do not rewrite history. */
  partsCents: z.number().int().min(0),
});
export type Version = z.infer<typeof VersionSchema>;

/** The most versions read back per design. Each one is validated alone: a bad one is skipped. */
export const MAX_STORED_VERSIONS = 500;

export const HistoryStateSchema = z.object({ byDesign: softRecord(z.string(), softArray(VersionSchema, MAX_STORED_VERSIONS)) });
export type HistoryState = z.infer<typeof HistoryStateSchema>;
export const EMPTY_HISTORY: HistoryState = { byDesign: {} };
