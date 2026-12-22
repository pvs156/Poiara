/**
 * `doc.costs`: the builder's own prices and choices for the cost estimate. Owner: stream D1.
 * All amounts are US dollars, 0 or more. Missing means unknown. Imports only zod, ../ids and ./soft.
 */
import { z } from "zod";

const usd = z.number().min(0);

export const CostsSchema = z.object({
  supplier: z.enum(["amazon", "aliexpress"]).optional(),
  printing: z.enum(["own", "service", "undecided"]).optional(),
  /** Price overrides per supplier, by cost-line key. */
  overrides: z.object({ amazon: z.record(z.string(), usd).optional(), aliexpress: z.record(z.string(), usd).optional() }).optional(),
  /** The tools and consumables the builder already has, by extras id. */
  haveExtras: z.array(z.string()).optional(),
  spoolUsd: usd.optional(),
  serviceQuoteUsd: usd.optional(),
  shippingUsd: usd.optional(),
  taxUsd: usd.optional(),
});
export type Costs = z.infer<typeof CostsSchema>;
