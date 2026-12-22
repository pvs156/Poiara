/**
 * The one meaning of the behavior rules: which fire at a given moment. Pure, no clock of its own. Owner: stream G
 * (firmware/poiara/behavior_core.h is its C++ twin). This first version fires nothing.
 */
import type { Action, Behavior } from "@/model/v1/behavior";

/** `weekday` is 0–6 with 0 = Sunday; `minute` is minutes since midnight; `event` is what just happened, if anything. */
export type FiringMoment = { weekday: number; minute: number; event?: "startup" | "button" | "reminder" | null };
/** When each rule last fired, by rule id, so a rule fires once per minute even across a restart. */
export type FiredState = Record<string, { day: number; minute: number } | undefined>;
export type Firing = { ruleId: string; actions: Action[] };

export const rulesFiring: (behavior: Behavior | undefined, at: FiringMoment, state: FiredState) => Firing[] = () => [];
