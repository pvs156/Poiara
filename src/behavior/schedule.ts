/**
 * The arithmetic of the timed rules: minutes, quiet hours, and when a rule is due. Pure, no clock of its own.
 * firmware/poiara/behavior_core.h does the same sums in C++; tests/v1/g/vectors.json holds both to one answer.
 */
import type { Behavior, When } from "@/model/v1/behavior";

export const DAY_MINUTES = 1440;
export const WEEK_MINUTES = 7 * DAY_MINUTES;
export type QuietHours = NonNullable<Behavior["quietHours"]>;

/** "09:30" → 570. */
export const toMinutes = (hhmm: string): number => Number(hhmm.slice(0, 2)) * 60 + Number(hhmm.slice(3, 5));
/** 570 → "09:30". */
export const toHhMm = (minute: number): string => `${String(Math.floor(minute / 60)).padStart(2, "0")}:${String(minute % 60).padStart(2, "0")}`;

/** Minutes from `from` forward to `to`, across midnight when `to` is the earlier one. */
const forward = (from: number, to: number) => (to - from + DAY_MINUTES) % DAY_MINUTES;

/**
 * From the first quiet minute up to, not including, the last: 22:00–07:00 is quiet at 22:00 and not at 07:00. The
 * same time twice means no quiet hours. A negative minute means the clock is not set: never quiet.
 */
export function inQuietHours(quiet: QuietHours | undefined, minute: number): boolean {
  if (!quiet || minute < 0) return false;
  const from = toMinutes(quiet.from);
  return forward(from, minute) < forward(from, toMinutes(quiet.to));
}

/**
 * Whether a timed rule is due at this minute, quiet hours aside. An interval counts from its window's start, so a
 * restart does not shift it; both ends of the window are in it; a window across midnight belongs to the day it
 * started on.
 */
export function dueAt(when: When, weekday: number, minute: number): boolean {
  if (minute < 0) return false;
  if (when.kind === "at") return when.days.includes(weekday) && minute === toMinutes(when.time);
  if (when.kind !== "every") return false;
  const from = toMinutes(when.from);
  const since = forward(from, minute);
  if (since > forward(from, toMinutes(when.to)) || since % when.everyMin !== 0) return false;
  return when.days.includes(minute >= from ? weekday : (weekday + 6) % 7);
}

/** Every minute of the week (weekday × 1440 + minute, 0 = Sunday 00:00) at which a timed rule fires. */
export function ruleMoments(when: When, quiet?: QuietHours): Set<number> {
  const out = new Set<number>();
  if (when.kind !== "at" && when.kind !== "every") return out;
  const from = toMinutes(when.kind === "at" ? when.time : when.from);
  const span = when.kind === "at" ? 0 : forward(from, toMinutes(when.to));
  const step = when.kind === "at" ? DAY_MINUTES : when.everyMin;
  for (const day of when.days)
    for (let k = 0; k <= span; k += step) if (!inQuietHours(quiet, (from + k) % DAY_MINUTES)) out.add((day * DAY_MINUTES + from + k) % WEEK_MINUTES);
  return out;
}
