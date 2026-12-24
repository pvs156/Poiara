/**
 * Whether the nodding neck can be built yet. The one switch: set it to true once a neck with a servo has a layout that passes
 * the assembly check (src/geometry/kit). Until then a nodding bot can be designed, looked at and simulated, and everything
 * that would have someone buy, print or install it says plainly that it can't be built yet. Pure.
 */
import type { FeatureId, PartId } from "@/model/ids";

export const NODDING_CAN_BE_BUILT: boolean = false;

type Design = { features: readonly { id: FeatureId; enabled: boolean }[]; parts: readonly { partId: PartId }[] };
/** This design nods, and nothing can be built from it until it doesn't. A bot from before, with the older board, is left alone. */
export const noddingBlocked = (doc: Design): boolean =>
  !NODDING_CAN_BE_BUILT && doc.features.some((f) => f.id === "nod" && f.enabled) && !doc.parts.some((l) => l.partId === "esp32s3-devkitc1");

export const NODDING_TITLE = "The nodding neck can't be built yet";
export const NODDING_WHY = "You can design it, look at it and try it here, but we don't have a neck that can be put together with a motor in it. Without nodding, the rest of your robot stays the same.";
export const NODDING_CONTINUE = "Continue without nodding";
/** Said once in the chat, when nodding comes into a design. */
export const NODDING_NOTE = "You can watch it nod on the screen, but the nodding neck can't be built yet.";
export const NODDING_LABEL = "Build it without nodding";
