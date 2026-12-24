/** Saved designs made from the older parts move to the ones bots are made from now, unless they have been built or bought for. */
import type { PartId } from "./ids";
import type { ProjectDoc, ShellParams } from "./project";
import { isBuilt } from "./built";
import { hasPurchases } from "./v1/sourcing";
import { isOlder } from "@/catalog/roles";
import { selectParts } from "@/derive/selectParts";
import { assignPins } from "@/derive/assignPins";
import { STYLES, allowedFeatures } from "@/geometry/styles";
import { fitScale } from "@/geometry/fit";
import { applySubstitutes } from "@/substitution/apply";

const OLD_SCREENS: PartId[] = ["oled-1.3-sh1106", "ips-1.69-st7789"];

/** Someone is building it, so they have the parts: a step ticked, a check answered, or the guide open past its first pages. */
function underWay(doc: ProjectDoc): boolean {
  const { completed, tests } = doc.guide;
  const { currentId, checks } = doc.commission ?? {};
  return completed.length > 0 || Object.keys({ ...tests, ...checks }).length > 0 || (currentId !== undefined && !["kit", "prep"].includes(currentId));
}

/**
 * Designs no load-time upgrade may change: one with parts already ordered, received or checked, one being built, and one
 * whose old screen was chosen on purpose (it is the target of a substitute).
 */
export function keepsItsParts(doc: ProjectDoc): boolean {
  if (hasPurchases(doc) || underWay(doc)) return true;
  return (doc.substitutes ?? []).some((s) => OLD_SCREENS.includes(s.to) && doc.parts.some((l) => l.partId === s.to));
}

/**
 * The design on today's parts and in today's body: parts and pins re-derived from its features and style, its edges rounded
 * as every new body's are, its sizes grown only if the parts need it, and the firmware cleared. Its colour, features and rules
 * stay. Returns `doc` itself when it is built, keeps the legacy layout (it was built when first seen, even if its guide was
 * unticked since), has none of the older parts, or keeps its parts.
 */
export function upgradeSaved(doc: ProjectDoc, now: string): ProjectDoc {
  if (!isOlder(doc.parts) || isBuilt(doc) || doc.layout === "legacy" || keepsItsParts(doc)) return doc;
  return { ...doc, ...moveToToday(doc), partsUpgradedAt: now };
}

/** What the move changes. Also what the Check tab's button does to a design that keeps its parts: there the person asks for it. */
export function moveToToday(doc: ProjectDoc): Partial<ProjectDoc> {
  const { styleId } = doc.shell;
  // A swap for one of the older screens goes with it.
  const substitutes = doc.substitutes?.filter((s) => !OLD_SCREENS.includes(s.to));
  const parts = applySubstitutes(selectParts(allowedFeatures(styleId, doc.features.filter((f) => f.enabled).map((f) => f.id)), styleId), substitutes);
  let pins: ProjectDoc["pins"];
  try {
    pins = assignPins(parts);
  } catch {
    pins = [];
  }
  const today = STYLES[styleId].defaults;
  // Corners first: how wide the front's flat is depends on them. If nothing up to the largest size fits, the fit warning says so.
  const params: ShellParams = { ...doc.shell.params, cornerRadius: Math.min(doc.shell.params.cornerRadius, today.cornerRadius), edgeRadius: doc.shell.params.edgeRadius ?? today.edgeRadius };
  return {
    parts,
    pins,
    shell: { styleId, params: fitScale(styleId, parts, params).params },
    firmware: { status: "none", files: {} },
    screenUpgradedAt: undefined,
    powerUpgradedAt: undefined,
    ...(substitutes ? { substitutes } : {}),
  };
}
