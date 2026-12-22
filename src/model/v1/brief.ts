/**
 * `doc.brief`: what the person asked for, kept apart from the settings that came out of it. It is part of the design,
 * so undo, history and revisions cover it. Whether each request is met is worked out from the design as it is now
 * (src/check/requirements.ts) and never stored. Imports only zod, ../ids and ./soft.
 */
import { z } from "zod";
import { FEATURE_IDS } from "../ids";
import { soft, softArray } from "./soft";

/** What a person may rule out. "sound" is every sound, "buzzer" only beeps and the alarm, "voice" talking and listening. */
export const EXCLUSION_IDS = ["sound", "buzzer", "voice", "motion", "button"] as const;
export type ExclusionId = (typeof EXCLUSION_IDS)[number];
/** Where a request came from: the first description, a later message, or a control in the app. */
export const ORIGINS = ["described", "chat", "settings"] as const;
export type Origin = (typeof ORIGINS)[number];

const Said = z.string().max(300);
export const BriefSchema = z.object({
  /** Never to be fitted, turned on, played or shown. One entry for each kind. */
  exclude: softArray(z.object({ what: z.enum(EXCLUSION_IDS), origin: z.enum(ORIGINS), said: Said.optional() }), EXCLUSION_IDS.length),
  /** Scheduled messages that were asked for in words. `ruleId` is the behavior rule that carries it out. */
  rules: softArray(z.object({ ruleId: z.string().min(1).max(40), origin: z.enum(ORIGINS), said: Said.optional() }), 16),
  /** Features asked for that something else in the request rules out: each is an open question. */
  blocked: softArray(z.enum(FEATURE_IDS), FEATURE_IDS.length),
  /** A printer the person named that has no known bed size. While it is set, the browser's default printer isn't copied in. */
  printerName: soft(z.string().max(80)),
});
export type Brief = z.infer<typeof BriefSchema>;
export const EMPTY_BRIEF: Brief = { exclude: [], rules: [], blocked: [] };

export const exclusionsOf = (doc: { brief?: Brief }): ExclusionId[] => (doc.brief?.exclude ?? []).map((e) => e.what);
