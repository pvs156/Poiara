/** How a design relates to the template it came from. Pure. Owner: stream A. */
import { getTemplate } from "@/catalog/templates";
import type { ProjectDoc } from "@/model/project";
import { labelAgainst, statusAgainst } from "./compare";

export type TemplateStatus = { kind: "none" | "matches" | "modified" | "older"; /** What differs from the template, in plain words. */ diffs: string[] };

const templateOf = (doc: ProjectDoc) => (doc.template ? getTemplate(doc.template.id) : null);

/**
 * none: from no template this build knows. matches: the template's design, whatever its colour, region or wording.
 * modified: something differs, and `diffs` says what. older: made from an earlier version than the library has now;
 * `diffs` is then against the new version.
 */
export function templateStatus(doc: ProjectDoc): TemplateStatus {
  return statusAgainst(templateOf(doc), doc);
}

/** "Desk clock v1", "Modified from Desk clock v1", "Based on Desk clock v1" (an older version), or null for a design from no template. */
export function templateLabel(doc: ProjectDoc): string | null {
  return labelAgainst(templateOf(doc), doc);
}
