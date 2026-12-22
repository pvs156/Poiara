/** Whether a design's behavior rules can run on its bot. Pure. Owner: stream G. This first version finds nothing. */
import type { ProjectDoc } from "@/model/project";

export type BehaviorIssue = { /** The rule it is about, or null for the whole behavior. */ ruleId: string | null; severity: "error" | "warning"; message: string };

export const validateBehavior: (doc: ProjectDoc) => BehaviorIssue[] = () => [];
