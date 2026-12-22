/** `doc.sim`: the saved simulation script. Owner: stream G. Imports only zod, ../ids and ./soft. */
import { z } from "zod";
import { soft, softArray } from "./soft";

export const SimEventSchema = z.object({
  /** Virtual seconds from the start of the script. An "advance" lets the time run on from there, for `minutes` or until `time`. */
  at: z.number().int().min(0),
  type: z.enum(["power-on", "power-off", "button", "wifi-on", "wifi-off", "advance", "reminder-add", "voice-hold"]),
  ms: z.number().optional(),
  minutes: z.number().optional(),
  /** "HH:MM", 24-hour. */
  time: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/).optional(),
  text: z.string().optional(),
});
export type SimEvent = z.infer<typeof SimEventSchema>;

export const MAX_SIM_EVENTS = 50;
export const SimSchema = z.object({
  /** The day (0 = Sunday) and time on the bot's clock when the script begins. Missing: Monday 08:55. */
  start: soft(z.object({ day: z.number().int().min(0).max(6), time: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/) })),
  script: softArray(SimEventSchema, MAX_SIM_EVENTS),
});
export type Sim = z.infer<typeof SimSchema>;
