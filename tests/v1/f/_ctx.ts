import type { CheckContext } from "@/feasibility/types";
import type { ProjectDoc } from "@/model/project";
import { deriveProject } from "@/ui/derive";

/** The context useChecks builds for this design, with nothing owned and no model built. */
export function ctxOf(doc: ProjectDoc, over: Partial<CheckContext> = {}): CheckContext {
  const d = deriveProject(doc);
  return { doc, designName: "Desk bot", fitIssues: d.issues.map((i) => i.message), pinError: d.pinError, inventory: [], pieces: null, ...over };
}
