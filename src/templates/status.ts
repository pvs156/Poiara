/** How a design relates to the template it came from. Pure. Owner: stream A. This first version: from no template. */
import type { ProjectDoc } from "@/model/project";

export type TemplateStatus = { kind: "none" | "matches" | "modified" | "older"; /** What differs from the template, in plain words. */ diffs: string[] };

export const templateStatus: (doc: ProjectDoc) => TemplateStatus = () => ({ kind: "none", diffs: [] });

/** "Desk clock v1", "Modified from Desk clock v1", or null for a design from no template. */
export const templateLabel: (doc: ProjectDoc) => string | null = () => null;
