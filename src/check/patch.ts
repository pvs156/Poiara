/** What a fix's patch would do to a design, asked before it is applied. Pure. */
import { isBuilt } from "@/model/built";
import type { ProjectDoc } from "@/model/project";
import { DESIGN_KEYS } from "@/model/v1/revision";
import { rewiringSteps } from "./wiring";

const differs = (doc: ProjectDoc, patch: Partial<ProjectDoc>, keys: readonly (keyof ProjectDoc)[]) => keys.some((k) => k in patch && JSON.stringify(patch[k]) !== JSON.stringify(doc[k]));

/** Whether the patch changes the design itself, not only answers and records about it. */
export const changesDesign = (doc: ProjectDoc, patch: Partial<ProjectDoc>): boolean => differs(doc, patch, DESIGN_KEYS);

/** A built bot is asked about first when its features, parts, pins or body would change: the same rule as the chat's. */
export const needsBuiltConfirm = (doc: ProjectDoc, patch: Partial<ProjectDoc>): boolean => isBuilt(doc) && differs(doc, patch, ["features", "parts", "pins", "shell"]);

/** For a patch that changes the wiring table and no part: what to do to the wires of a built bot. [] for any other patch. */
export const wiresToMove = (doc: ProjectDoc, patch: Partial<ProjectDoc>): string[] => (patch.pins && !differs(doc, patch, ["features", "parts", "shell"]) ? rewiringSteps(doc.pins, patch.pins) : []);
