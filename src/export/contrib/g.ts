/** Stream G's files in the build pack (the paths it may write are in ./run.ts). Owner: stream G. */
import { rulesText } from "@/behavior/describe";
import { expectedLog } from "@/sim/expectedLog";
import { scriptOf, simulateScript, startOf } from "@/sim/script";
import type { PackContributor, PackFile } from "./types";

export const pack: PackContributor = {
  files: ({ doc, designName, timeZone }) => {
    const out: PackFile[] = [];
    if (doc.behavior?.rules.length || doc.behavior?.quietHours) out.push({ path: "behavior/rules.txt", data: rulesText(doc, designName, timeZone ?? "UTC") });
    if (doc.sim?.script.length)
      out.push({ path: "sim/script.json", data: `${JSON.stringify({ start: startOf(doc.sim), script: scriptOf(doc.sim) }, null, 2)}\n` }, { path: "sim/expected-log.txt", data: expectedLog(simulateScript(doc), designName) });
    return out;
  },
};
