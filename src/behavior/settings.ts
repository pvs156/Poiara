/**
 * What the behavior adds to the bot's settings image, and which time zone a design installs with. Pure.
 * Owner: stream G. Must not import src/derive/design.ts. This first version adds nothing.
 */
import type { ProjectDoc } from "@/model/project";
import type { BotSettings } from "@/firmware/settings";

/** The design's own time zone (IANA) when it has one, else `fallback` (the browser's). */
export function designTimeZone(doc: Pick<ProjectDoc, "behavior">, fallback: string): string {
  return doc.behavior?.timeZone ?? fallback;
}

/** Merged into settingsFor's result. It can never set the device key or the server. */
export const behaviorSettings: (doc: ProjectDoc) => Partial<BotSettings> = () => ({});
