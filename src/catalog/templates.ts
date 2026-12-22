/** The robot library: designs to start from. Pure. Owner: stream A. This first version has none. */
import type { FeatureId, StyleId } from "@/model/ids";
import type { ShellParams } from "@/model/project";

type Range = { min: number; max: number };

export type Template = {
  id: string;
  version: number;
  name: string;
  summary: string;
  styleId: StyleId;
  features: FeatureId[];
  /** Every shell size, pinned. Colour is not part of a template. */
  params: Omit<ShellParams, "color">;
  difficulty: "beginner" | "some experience";
  equipment: string[];
  connectivity: string;
  /** Estimates, not measured. */
  assemblyMinutes: Range;
  printHours: Range;
  filamentGrams: Range;
  /** Every template is a preview until a physical build is recorded. */
  status: "preview";
  evidence: null;
};

export const TEMPLATES: Template[] = [];

export function getTemplate(id: string): Template | null {
  return TEMPLATES.find((t) => t.id === id) ?? null;
}
