/**
 * Applies a design's approved part swaps to a freshly derived parts list. Pure. Owner: stream D2.
 * Must not import src/derive/design.ts (which calls this). This first version changes nothing.
 */
import type { PartLine } from "@/model/project";
import type { Substitutes } from "@/model/v1/substitutes";

export const applySubstitutes: (parts: PartLine[], substitutes: Substitutes | undefined) => PartLine[] = (parts) => parts;
