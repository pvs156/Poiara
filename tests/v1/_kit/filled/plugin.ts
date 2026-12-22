/**
 * Swaps the files the ten streams own for the stand-ins in this folder, while the tests load. The module keeps its
 * own path, so `vi.mock("@/ui/ext/streams/a", …)` in a test still replaces it.
 */
import path from "node:path";
import { STREAM_IDS, type StreamId } from "../../../../src/model/v1/streams";

export const ROOT = path.resolve(__dirname, "../../../..");
const HERE = __dirname.split(path.sep).join("/");

/** The seam 6 contract files a stream fills in, with the names each one exports at run time. */
const CONTRACTS: Record<StreamId, Record<string, string[]>> = {
  a: { "src/catalog/templates.ts": ["TEMPLATES", "getTemplate"], "src/templates/status.ts": ["templateStatus", "templateLabel"] },
  b: { "src/stores/checkpoint.ts": ["checkpoint", "restoreVersion"] },
  c: {},
  d1: { "src/inventory/match.ts": ["matchInventory"], "src/cost/estimate.ts": ["estimateCost", "formatUsd"] },
  d2: { "src/catalog/partSpecs.ts": ["partSpec"], "src/substitution/apply.ts": ["applySubstitutes"] },
  e: {},
  f: {},
  g: { "src/behavior/settings.ts": ["designTimeZone", "behaviorSettings"], "src/behavior/validate.ts": ["validateBehavior"], "src/behavior/eval.ts": ["rulesFiring"] },
  h: { "src/commission/invalidate.ts": ["invalidateFor"] },
  i: { "src/devices/query.ts": ["deviceForDesign"] },
};

/** Every swapped file (repository path) and the module text that replaces it. */
export const FILLED: Record<string, string> = Object.fromEntries(
  STREAM_IDS.flatMap((id) => {
    const from = JSON.stringify(`${HERE}/${id}.tsx`);
    return [
      [`src/ui/ext/streams/${id}.tsx`, `export { ext } from ${from};`],
      [`src/export/contrib/${id}.ts`, `export { pack } from ${from};`],
      [`src/feasibility/checks/${id}.ts`, `export { checks } from ${from};`],
      ...Object.entries(CONTRACTS[id]).map(([file, names]) => [file, `export { ${names.join(", ")} } from ${from};`]),
    ];
  }),
);

export function filledStreams() {
  return {
    name: "poiara-filled-streams",
    enforce: "pre" as const,
    load(id: string) {
      const file = path.relative(ROOT, id.split("?")[0]).split(path.sep).join("/");
      return FILLED[file] ?? null;
    },
  };
}
