/** What a change to a design is, in words, and whether it comes in bursts. Pure. Owner: stream B. */
import { FEATURES } from "@/catalog/features";
import { STYLES } from "@/geometry/styles";
import type { ShellParams } from "@/model/project";
import type { DesignSnapshot } from "@/model/v1/revision";
import { canonical } from "./version";

export const SIZE_NAMES: Record<Exclude<keyof ShellParams, "color">, string> = {
  width: "Width",
  depth: "Depth",
  height: "Body height",
  headHeight: "Head height",
  neckGap: "Neck gap",
  cornerRadius: "Corner radius",
  faceScale: "Face size",
  edgeRadius: "Rounded edges",
};

/** The shell values that differ. */
export function changedParams(a: ShellParams, b: ShellParams): (keyof ShellParams)[] {
  return ([...new Set([...Object.keys(a), ...Object.keys(b)])] as (keyof ShellParams)[]).filter((k) => a[k] !== b[k]);
}

export const enabledFeatures = (d: Pick<DesignSnapshot, "features">) => d.features.filter((f) => f.enabled).map((f) => f.id);

export type Change = {
  /** The label of a version saved just before it. */
  label: string;
  /** Set for changes that come many at a time (a slider or colour drag, typing): steps with the same value belong together. */
  drag: string | null;
};

export function describeChange(before: DesignSnapshot, after: DesignSnapshot): Change {
  const once = (label: string): Change => ({ label: `Before ${label}`, drag: null });
  const burst = (label: string, drag: string): Change => ({ label: `Before ${label}`, drag });
  const differs = (k: keyof DesignSnapshot) => canonical(before[k]) !== canonical(after[k]);

  const had = enabledFeatures(before);
  const has = enabledFeatures(after);
  const names = (ids: typeof has) => (ids.length > 2 ? `${ids.length} features` : ids.map((id) => `"${FEATURES[id].name}"`).join(" and "));
  const added = has.filter((id) => !had.includes(id));
  const removed = had.filter((id) => !has.includes(id));
  if (added.length || removed.length) return once([added.length ? `adding ${names(added)}` : "", removed.length ? `removing ${names(removed)}` : ""].filter(Boolean).join(", "));
  if (before.shell.styleId !== after.shell.styleId) return once(`changing the body to ${STYLES[after.shell.styleId].name}`);
  if (differs("substitutes")) return once("swapping a part");
  if (differs("parts")) return once("changing the parts");
  if (differs("pins")) return once("changing the wiring");
  if (differs("template")) return once("changing the template");
  const params = changedParams(before.shell.params, after.shell.params);
  if (params.length > 1) return once("resizing the body");
  if (params.length === 1) return burst(params[0] === "color" ? "changing the colour" : `changing the ${SIZE_NAMES[params[0]].toLowerCase()}`, params[0]);
  if (differs("behavior")) return burst("changing the behavior", "behavior");
  if (differs("brief")) return once("changing what you asked for");
  if (differs("prompt")) return burst("changing the description", "prompt");
  return burst("a change", "other");
}
