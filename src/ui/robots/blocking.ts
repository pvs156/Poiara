/** The feasibility checks that stop an install of a design that may not be the open one. */
import { runChecks } from "@/feasibility/registry";
import type { Check } from "@/feasibility/types";
import type { OwnedItem } from "@/inventory/types";
import type { ProjectDoc } from "@/model/project";
import { deriveProject } from "../derive";

export const blockingOnly = (checks: Check[]): Check[] => checks.filter((c) => c.status === "fail" && c.blocks);

export function blockingChecks(doc: ProjectDoc, designName: string, inventory: OwnedItem[]): Check[] {
  const d = deriveProject(doc);
  return blockingOnly(runChecks({ doc, designName, inventory, fitIssues: d.issues.map((i) => i.message), pinError: d.pinError, pieces: null }));
}
