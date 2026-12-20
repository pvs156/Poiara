/** Saved designs with an older screen move to the 2.4-inch one, unless they have already been built. */
import type { PartId } from "./ids";
import type { ProjectDoc, ShellParams } from "./project";
import { selectParts } from "@/derive/selectParts";
import { assignPins } from "@/derive/assignPins";
import { STYLES, allowedFeatures, minimums, podCornerIssue } from "@/geometry/styles";

const OLD_SCREENS: PartId[] = ["oled-1.3-sh1106", "ips-1.69-st7789"];

/**
 * The guide's install step and every step after it (src/guide/steps.ts). Designs saved before installedAt existed
 * count as built once any of these is ticked: the "test" step alone is rarely ticked, as it has no Next button.
 */
const BUILT_STEPS = ["flash", "wifi", "head", "close", "test"];

/** Built: installed from the app, or the guide reached the install step. A built design is never changed. */
export function isBuilt(doc: ProjectDoc): boolean {
  return Boolean(doc.installedAt) || doc.guide.completed.some((id) => BUILT_STEPS.includes(id));
}

/**
 * The design on the 2.4-inch screen: parts and pins re-derived from its features and style, the corner radius
 * no bigger than the style's default, the body grown to fit, and the firmware cleared. Returns `doc` itself when
 * it is built or has no old screen.
 */
export function upgradeScreen(doc: ProjectDoc, now: string): ProjectDoc {
  if (isBuilt(doc) || !doc.parts.some((l) => OLD_SCREENS.includes(l.partId))) return doc;
  const { styleId } = doc.shell;
  const parts = selectParts(allowedFeatures(styleId, doc.features.filter((f) => f.enabled).map((f) => f.id)), styleId);
  let pins: ProjectDoc["pins"];
  try {
    pins = assignPins(parts);
  } catch {
    pins = [];
  }
  // Radius first: the head's minimum width depends on it.
  const params: ShellParams = { ...doc.shell.params, cornerRadius: Math.min(doc.shell.params.cornerRadius, STYLES[styleId].defaults.cornerRadius) };
  const grow = (k: "width" | "depth" | "height" | "headHeight", min: number | undefined) => {
    if (min !== undefined && params[k] < min) params[k] = Math.ceil(min - 1e-9); // the sliders move in whole millimetres
  };
  const mins = minimums(styleId, parts, params.cornerRadius);
  for (const k of ["width", "depth", "height", "headHeight"] as const) grow(k, mins[k]);
  if (styleId === "pod") grow("width", podCornerIssue(parts, params)?.min);
  return {
    ...doc,
    parts,
    pins,
    shell: { styleId, params },
    firmware: { status: "none", files: {} },
    screenUpgradedAt: now,
  };
}
