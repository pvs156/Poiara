/** `doc.template`: which library template a design came from. Owner: stream A. Imports only zod, ../ids and ./soft. */
import { z } from "zod";

export const TemplateRefSchema = z.object({ id: z.string().min(1).max(40), version: z.number().int().min(1) });
export type TemplateRef = z.infer<typeof TemplateRefSchema>;
