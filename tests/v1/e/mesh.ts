/** Loading the CAD and designs to build, for stream E's tests. The mesh measuring is in ./measure.ts. */
import { createRequire } from "node:module";
import { initCad } from "@/geometry/build";
import { requiredNeckGap } from "@/geometry/checks";
import { STYLES } from "@/geometry/styles";
import type { FeatureId, StyleId } from "@/model/ids";
import type { ProjectDoc } from "@/model/project";
import { olderWith as designWith } from "../_kit/docs";

export * from "./measure";

const require = createRequire(import.meta.url);
export const loadCad = async () => initCad((await import("replicad-opencascadejs")).default, require.resolve("replicad-opencascadejs/wasm"));

export const EVERYTHING: FeatureId[] = ["clock", "reminders", "face", "alarm-sound", "dismiss-button", "nod"];
export const bot = (styleId: StyleId, features: FeatureId[] = EVERYTHING): ProjectDoc => designWith(features, styleId);
/** The same bot with its sizes grown evenly, the neck gap raised so the head still clears the body. */
export function grown(doc: ProjectDoc, s: number): ProjectDoc {
  const { styleId, params: p } = doc.shell;
  const params = { ...p, width: p.width * s, depth: p.depth * s, height: p.height * s, headHeight: p.headHeight * s };
  if (STYLES[styleId].nods) params.neckGap = Math.max(p.neckGap, Math.ceil(requiredNeckGap(styleId, params)));
  return { ...doc, shell: { styleId, params } };
}
