/** Saved designs with an older screen move to the 2.4-inch one, unless they have already been built. */
import type { PartId } from "./ids";
import type { ProjectDoc, ShellParams } from "./project";
import { isBuilt } from "./built";
import { selectParts } from "@/derive/selectParts";
import { assignPins } from "@/derive/assignPins";
import { STYLES, allowedFeatures } from "@/geometry/styles";
import { fitScale } from "@/geometry/fit";

const OLD_SCREENS: PartId[] = ["oled-1.3-sh1106", "ips-1.69-st7789"];

export { isBuilt } from "./built";

/**
 * The design on the 2.4-inch screen: parts and pins re-derived from its features and style, the corner radius
 * no bigger than the style's default, the body grown to fit, and the firmware cleared. Returns `doc` itself when
 * it is built, keeps the legacy layout (it was built when first seen, even if its guide was unticked since), or has
 * no old screen.
 */
export function upgradeScreen(doc: ProjectDoc, now: string): ProjectDoc {
  if (isBuilt(doc) || doc.layout === "legacy" || !doc.parts.some((l) => OLD_SCREENS.includes(l.partId))) return doc;
  const { styleId } = doc.shell;
  const parts = selectParts(allowedFeatures(styleId, doc.features.filter((f) => f.enabled).map((f) => f.id)), styleId);
  let pins: ProjectDoc["pins"];
  try {
    pins = assignPins(parts);
  } catch {
    pins = [];
  }
  // Radius first: the head's flat front depends on it. Then the body grows evenly until the placer fits every part
  // (an unbuilt design is placed by zones); if nothing up to the cap fits, the fit warning says so.
  const radius: ShellParams = { ...doc.shell.params, cornerRadius: Math.min(doc.shell.params.cornerRadius, STYLES[styleId].defaults.cornerRadius) };
  const params = fitScale(styleId, parts, radius).params;
  return {
    ...doc,
    parts,
    pins,
    shell: { styleId, params },
    firmware: { status: "none", files: {} },
    screenUpgradedAt: now,
  };
}
