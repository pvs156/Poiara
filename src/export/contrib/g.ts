/** Stream G's files in the build pack (the paths it may write are in ./run.ts). Owner: stream G. */
import { rulesText } from "@/behavior/describe";
import type { PackContributor } from "./types";

export const pack: PackContributor = {
  files: ({ doc, designName, timeZone }) => (doc.behavior?.rules.length || doc.behavior?.quietHours ? [{ path: "behavior/rules.txt", data: rulesText(doc, designName, timeZone ?? "UTC") }] : []),
};
