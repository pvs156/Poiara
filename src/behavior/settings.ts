/**
 * What the behavior adds to the bot's settings image, and which time zone a design installs with. Pure.
 * Owner: stream G. Must not import src/derive/design.ts.
 */
import type { ProjectDoc } from "@/model/project";
import type { BotSettings } from "@/firmware/settings";
import { behaviorImage } from "./image";
import { ruleErrors } from "./rules";

/** The design's own time zone (IANA) when it has one, else `fallback` (the browser's). */
export function designTimeZone(doc: Pick<ProjectDoc, "behavior">, fallback: string): string {
  return doc.behavior?.timeZone ?? fallback;
}

/**
 * The rules that are on and can run on this bot, and the quiet hours, under the one key `beh`. A design with neither
 * adds nothing, so its image is what it always was. Merged into settingsFor's result; it can never set the device
 * key or the server.
 */
export function behaviorSettings(doc: ProjectDoc): Partial<BotSettings> {
  const beh = behaviorImage(doc.behavior, new Set(ruleErrors(doc).map((e) => e.ruleId)));
  return beh ? { beh } : {};
}
