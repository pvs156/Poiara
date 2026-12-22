/**
 * `doc.behavior`: the bot's rules, quiet hours and time zone. Owner: stream G.
 * Days are 0–6 with 0 = Sunday, the same as C's tm_wday. Imports only zod, ../ids and ./soft.
 */
import { z } from "zod";
import { softArray } from "./soft";

/** "HH:MM", 24-hour. */
export const HhMmSchema = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/);
const Days = z.array(z.number().int().min(0).max(6)).max(7);

export const ActionSchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("message"), text: z.string().max(47) }),
  z.object({ kind: z.literal("happy") }),
  z.object({ kind: z.literal("sound"), sound: z.enum(["chime", "alarm"]) }),
  z.object({ kind: z.literal("nod") }),
]);
export type Action = z.infer<typeof ActionSchema>;

export const WhenSchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("startup") }),
  z.object({ kind: z.literal("at"), time: HhMmSchema, days: Days }),
  z.object({ kind: z.literal("every"), everyMin: z.number().int().min(15).max(240), from: HhMmSchema, to: HhMmSchema, days: Days }),
  z.object({ kind: z.literal("button") }),
  z.object({ kind: z.literal("reminder") }),
]);
export type When = z.infer<typeof WhenSchema>;

export const RuleSchema = z.object({ id: z.string().min(1).max(40), on: z.boolean(), when: WhenSchema, do: z.array(ActionSchema).min(1).max(4) });
export type Rule = z.infer<typeof RuleSchema>;

export const MAX_RULES = 8;
export const BehaviorSchema = z.object({
  /** IANA name, such as "Europe/London". */
  timeZone: z.string().min(1).max(64).optional(),
  quietHours: z.object({ from: HhMmSchema, to: HhMmSchema }).optional(),
  rules: softArray(RuleSchema, MAX_RULES),
});
export type Behavior = z.infer<typeof BehaviorSchema>;
