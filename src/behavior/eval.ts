/**
 * The one meaning of the behavior rules: which fire at a given moment. Pure, no clock of its own. Owner: stream G.
 * firmware/poiara/behavior_core.h is its C++ twin; tests/v1/g/vectors.json runs through both.
 *
 * - With an `event`, only the rules for that event run. Without one, only the timed rules that are due.
 * - Quiet hours skip timed rules. A reminder's rules keep their text and expression then, and lose sound and motion.
 *   Button and startup rules run as they are: someone is there.
 * - A rule at a fixed time has its minute to itself: a repeating rule that is due then skips that one.
 * - A missed time is not caught up.
 */
import type { Action, Behavior } from "@/model/v1/behavior";
import { dueAt, inQuietHours } from "./schedule";

/**
 * `weekday` is 0–6 with 0 = Sunday; `minute` is minutes since midnight, or -1 while the clock is not set; `event` is
 * what just happened, if anything. `day` is any number that is different for every calendar day; the fired state is
 * compared with it. Without it the weekday stands in, and the caller must forget stamps that are a week old.
 */
export type FiringMoment = { weekday: number; minute: number; event?: "startup" | "button" | "reminder" | null; day?: number };
/** When each rule last fired, by rule id, so a rule fires once per minute even across a restart. */
export type FiredState = Record<string, { day: number; minute: number } | undefined>;
export type Firing = { ruleId: string; actions: Action[] };

export function rulesFiring(behavior: Behavior | undefined, at: FiringMoment, state: FiredState): Firing[] {
  if (!behavior) return [];
  const quiet = inQuietHours(behavior.quietHours, at.minute);
  const today = at.day ?? at.weekday;
  // Its stamp does not matter: a fixed rule that has run keeps the repeating ones away for the rest of its minute.
  const taken = !at.event && behavior.rules.some((r) => r.on && r.when.kind === "at" && dueAt(r.when, at.weekday, at.minute));
  const out: Firing[] = [];
  for (const rule of behavior.rules) {
    if (!rule.on) continue;
    if (at.event) {
      if (rule.when.kind !== at.event) continue;
    } else {
      if (taken && rule.when.kind === "every") continue;
      const last = state[rule.id];
      if (quiet || !dueAt(rule.when, at.weekday, at.minute) || (last?.day === today && last.minute === at.minute)) continue;
    }
    const actions = quiet && at.event === "reminder" ? rule.do.filter((a) => a.kind !== "sound" && a.kind !== "nod") : [...rule.do];
    if (actions.length) out.push({ ruleId: rule.id, actions });
  }
  return out;
}
