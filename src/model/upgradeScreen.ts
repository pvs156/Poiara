/** Saved designs with an older screen move to the 2.4-inch one, unless they have already been built. */
import type { PartId } from "./ids";
import type { ProjectDoc, ShellParams } from "./project";
import { isBuilt } from "./built";
import { selectParts } from "@/derive/selectParts";
import { assignPins } from "@/derive/assignPins";
import { STYLES, allowedFeatures } from "@/geometry/styles";
import { fitScale } from "@/geometry/fit";
import { applySubstitutes } from "@/substitution/apply";
import { hasPurchases } from "./v1/sourcing";

const OLD_SCREENS: PartId[] = ["oled-1.3-sh1106", "ips-1.69-st7789"];

export { isBuilt } from "./built";

/**
 * Designs no load-time upgrade may change: one with parts already ordered, received or checked, and one whose old
 * screen was chosen on purpose (it is the target of a substitute).
 */
export function keepsItsParts(doc: ProjectDoc): boolean {
  if (hasPurchases(doc)) return true;
  return (doc.substitutes ?? []).some((s) => OLD_SCREENS.includes(s.to) && doc.parts.some((l) => l.partId === s.to));
}

/**
 * The design on the 2.4-inch screen: parts and pins re-derived from its features and style, the corner radius
 * no bigger than the style's default, the body grown to fit, and the firmware cleared. Returns `doc` itself when
 * it is built, keeps the legacy layout (it was built when first seen, even if its guide was unticked since), has
 * no old screen, or keeps its parts (purchases, or a substitute that chose the old screen).
 */
export function upgradeScreen(doc: ProjectDoc, now: string): ProjectDoc {
  if (isBuilt(doc) || doc.layout === "legacy" || !doc.parts.some((l) => OLD_SCREENS.includes(l.partId)) || keepsItsParts(doc)) return doc;
  const { styleId } = doc.shell;
  const parts = applySubstitutes(selectParts(allowedFeatures(styleId, doc.features.filter((f) => f.enabled).map((f) => f.id)), styleId), doc.substitutes);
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
