/** `doc.measured`: the parts the builder measured and found to match. Owner: stream F. Imports only zod, ../ids and ./soft. */
import { z } from "zod";
import { PART_IDS } from "../ids";
import { softArray } from "./soft";

export const MeasuredSchema = softArray(z.enum(PART_IDS), PART_IDS.length);
export type Measured = z.infer<typeof MeasuredSchema>;
