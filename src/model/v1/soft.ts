/**
 * Schema helpers for the V1 fields. A saved design list is parsed as a whole (readSaved in ../designs.ts), so a new
 * field must never be able to fail: a bad value is dropped and the rest of the design loads.
 * Imports only zod.
 */
import { z } from "zod";

/** The lists and records that were read with softArray and softRecord, and what those dropped: the very objects, so they can be found in the raw value. */
export type Refusals = { lists: Set<unknown>; dropped: Set<unknown> };
let refusals: Refusals | null = null;
/** Runs `read`, and notes what is dropped meanwhile. */
export function noteRefusals<T>(read: () => T): { value: T; refusals: Refusals } {
  const outer = refusals;
  const mine: Refusals = (refusals = { lists: new Set(), dropped: new Set() });
  try {
    return { value: read(), refusals: mine };
  } finally {
    refusals = outer;
  }
}
/** The entries of `list` that are good; the others are noted. */
function sift<E>(list: object, entries: E[], good: (e: E) => boolean, valueOf: (e: E) => unknown): E[] {
  refusals?.lists.add(list);
  return entries.filter((e) => {
    const ok = good(e);
    const v = valueOf(e);
    if (!ok && typeof v === "object" && v !== null) refusals?.dropped.add(v);
    return ok;
  });
}

/** Optional, and a wrong value reads as "not there": missing, a wrong type and a wrong inner field all give undefined. */
export const soft = <T extends z.ZodType>(schema: T) => schema.optional().catch(undefined);

/** An array that drops each entry `item` refuses and keeps the rest in order, at most the first `max` of them. */
export const softArray = <T extends z.ZodType>(item: T, max: number) =>
  z.preprocess((raw) => (Array.isArray(raw) ? sift(raw, raw, (x) => item.safeParse(x).success, (x) => x).slice(0, max) : raw), z.array(item).max(max));

/**
 * A record that drops each entry whose key or value is refused and keeps the rest. It wraps z.partialRecord: in zod 4
 * z.record over an enum demands every key, and no saved record has them all.
 */
export const softRecord = <K extends z.core.$ZodRecordKey, V extends z.ZodType>(key: K, value: V) =>
  z.preprocess(
    (raw) =>
      raw && typeof raw === "object" && !Array.isArray(raw)
        ? Object.fromEntries(sift(raw, Object.entries(raw as Record<string, unknown>), ([k, v]) => z.safeParse(key, k).success && value.safeParse(v).success, ([, v]) => v))
        : raw,
    z.partialRecord(key, value),
  );
