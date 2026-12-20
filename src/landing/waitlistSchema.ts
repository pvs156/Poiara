/** The kit waitlist form, shared by the page and the Worker (no Node imports here). */
import { z } from "zod";

export const WaitlistSchema = z.object({
  email: z.string().trim().email().max(254),
  hasPrinter: z.boolean(),
  kit: z.enum(["parts", "parts-and-body", "assembled", "not-sure"]),
  sentence: z.string().trim().max(200).optional(),
  price: z.enum(["$49", "$79", "$129", "skip"]).optional(),
  consent: z.literal(true),
  /** Honeypot: people never see this field, so anything in it means a bot. */
  website: z.string().optional(),
});
export type WaitlistEntry = z.infer<typeof WaitlistSchema>;

