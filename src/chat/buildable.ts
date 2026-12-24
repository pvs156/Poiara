/**
 * What can be designed and watched on the screen but not built yet. The same shape as src/catalog/nodding.ts on the body
 * branch, whose switch takes this one's place. Pure.
 */
import type { FeatureId, PartId } from "@/model/ids";

export const NODDING_CAN_BE_BUILT: boolean = false;

type Design = { features: readonly { id: FeatureId; enabled: boolean }[]; parts: readonly { partId: PartId }[] };
/** This design nods, and nothing can be built from it until it doesn't. */
export const noddingBlocked = (doc: Design): boolean => !NODDING_CAN_BE_BUILT && doc.features.some((f) => f.id === "nod" && f.enabled);

/** Said once, when nodding comes into a design. */
export const NODDING_NOTE = "You can watch it nod on the screen, but the nodding neck can't be built yet.";
export const NODDING_LABEL = "Build it without nodding";
