/** Unbuilt designs saved before the power hub move to it: the USB-C power input, the hub and a 5V 3A adapter. */
import type { ProjectDoc } from "./project";
import { isBuilt } from "./built";
import { keepsItsParts, upgradeScreen } from "./upgradeScreen";
import { selectParts } from "@/derive/selectParts";
import { assignPins, hasHub } from "@/derive/assignPins";
import { allowedFeatures } from "@/geometry/styles";
import { applySubstitutes } from "@/substitution/apply";

/** Unbuilt, placed by zones, with parts and no power hub. Built bots keep their power as they were wired, and so do
 * designs that keep their parts (purchases, or a substitute that chose an old screen). */
function needsPower(doc: ProjectDoc): boolean {
  return !isBuilt(doc) && doc.layout !== "legacy" && doc.parts.length > 0 && !hasHub(doc.parts) && !keepsItsParts(doc);
}

/**
 * The design powered through the hub: parts and pins re-derived from its features and style, the firmware cleared,
 * the size kept (the fit warning and Grow to fit handle any overflow). Returns `doc` itself when it doesn't need it.
 */
export function upgradePower(doc: ProjectDoc, now: string): ProjectDoc {
  if (!needsPower(doc)) return doc;
  const { styleId } = doc.shell;
  const parts = applySubstitutes(selectParts(allowedFeatures(styleId, doc.features.filter((f) => f.enabled).map((f) => f.id)), styleId), doc.substitutes);
  let pins: ProjectDoc["pins"];
  try {
    pins = assignPins(parts);
  } catch {
    pins = [];
  }
  return { ...doc, parts, pins, firmware: { status: "none", files: {} }, powerUpgradedAt: now };
}

/** Every one-time upgrade a saved design gets on its way in: the bigger screen, then power through the hub. */
export function upgradeSaved(doc: ProjectDoc, now: string): ProjectDoc {
  const power = needsPower(doc);
  const screen = upgradeScreen(doc, now);
  if (!power) return screen;
  // The screen upgrade re-derives the parts, hub and all: only the note is left to set.
  return screen === doc ? upgradePower(doc, now) : { ...screen, powerUpgradedAt: now };
}
