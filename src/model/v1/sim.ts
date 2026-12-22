/** `doc.sim`: the saved simulation script. Owner: stream G. Imports only zod, ../ids and ./soft. */
import { z } from "zod";
import { softArray } from "./soft";

export const SimEventSchema = z.object({
  /** Virtual seconds from the start of the script. */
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
export const SimSchema = z.object({ script: softArray(SimEventSchema, MAX_SIM_EVENTS) });
export type Sim = z.infer<typeof SimSchema>;
