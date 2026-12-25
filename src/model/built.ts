/** Whether a design has been built, and which layout it uses. No store or UI imports: the geometry and the Worker use it. */
import type { ProjectDoc } from "./project";

/**
 * The guide's install step and every step after it (src/guide/steps.ts). Designs saved before installedAt existed
 * count as built once any of these is ticked: the "test" step alone is rarely ticked, as it has no Next button.
 */
const BUILT_STEPS = ["flash", "wifi", "head", "fixed-head", "close", "test"];

/** The steps that only make sense once the software is on the robot, in every version of the guide. */
const AFTER_INSTALL = ["close", "wifi", "test"];

/** The guide was left past the install step, though nothing was ticked: maybe built, maybe only read. Ask, don't assume. */
export const mayBeBuilt = (doc: ProjectDoc): boolean => AFTER_INSTALL.includes(doc.commission?.currentId ?? "");

/** Built: installed from the app, or the guide reached the install step. A built design is never changed. */
export function isBuilt(doc: ProjectDoc): boolean {
  // Today's board gets its software first, and only then goes into the body (src/guide/kitSteps.ts).
  const boardFirst = doc.parts.some((l) => l.partId === "esp32s3-waveshare");
  const after = (id: string) => BUILT_STEPS.includes(id) || (boardFirst && (["board", "amp", "power-check"].includes(id) || id.startsWith("wire-")));
  return Boolean(doc.installedAt) || doc.guide.completed.some(after);
}

/** How a design's parts are placed: "legacy" is the hand-written layout built bots have, "zones" the placer. */
export type Layout = "legacy" | "zones";

/** The design's layout. One saved without it is read as "legacy" when it is built and "zones" otherwise. */
export function layoutOf(doc: ProjectDoc): Layout {
  return doc.layout ?? (isBuilt(doc) ? "legacy" : "zones");
}

/** The design with its layout recorded, if it had none. Set once: a recorded layout is never changed. */
export function withLayout(doc: ProjectDoc): ProjectDoc {
  return doc.layout ? doc : { ...doc, layout: layoutOf(doc) };
}
