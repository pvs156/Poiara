/** Design fixtures for the V1 tests: built the way the app builds them, plus one hand-written doc from before V1. */
import { newProject, type PartLine, type ProjectDoc } from "@/model/project";
import { selectParts } from "@/derive/selectParts";
import { deriveFor, restyle } from "@/derive/design";
import { STYLES } from "@/geometry/styles";
import type { FeatureId, StyleId } from "@/model/ids";

/** A design as the chat's first message makes it: the body's defaults, then the features. */
export function designWith(features: FeatureId[], styleId: StyleId = "rounded-cube", prompt = "a desk bot"): ProjectDoc {
  const start = newProject(prompt);
  const doc = { ...start, ...restyle(start, styleId).patch };
  return { ...doc, ...deriveFor(doc, features, styleId).patch };
}

/** The parts bots were made from before the current ones: what built bots, and tests of their bodies, keep. */
export const olderParts = (features: FeatureId[], styleId: StyleId = "rounded-cube", opts: { power?: boolean } = {}): PartLine[] => selectParts(features, styleId, { ...opts, older: true });

/** The same, made from the parts bots had before (the older board): a bot that was built or bought for keeps them. */
export function olderWith(features: FeatureId[], styleId: StyleId = "rounded-cube", prompt = "a desk bot"): ProjectDoc {
  const start = newProject(prompt);
  const doc = { ...start, parts: [{ partId: "esp32s3-devkitc1" as const, qty: 1, role: "" }], shell: { styleId, params: { ...STYLES[styleId].defaults } } };
  return { ...doc, ...deriveFor(doc, features, styleId).patch };
}

/** What `JSON.parse(localStorage…)` gives back: no undefined keys, no shared references. */
export const saved = <T>(v: T): T => JSON.parse(JSON.stringify(v)) as T;

/**
 * A design saved before V1, written out by hand so no current code shaped it: a built clock on the first screen,
 * powered from the board, with guide ticks, a test answer and a region.
 */
export const LEGACY_DOC = {
  version: 1,
  prompt: "a clock for my desk",
  features: [
    { id: "clock", enabled: true },
    { id: "face", enabled: true, notes: "big eyes" },
    { id: "nod", enabled: false },
  ],
  unsupported: ["plays music"],
  parts: [
    { partId: "esp32s3-devkitc1", qty: 1, role: "The brain: runs the firmware and connects to Wi-Fi" },
    { partId: "oled-1.3-sh1106", qty: 1, role: "Needed for: Clock" },
    { partId: "wires-dupont-ff-20", qty: 1, role: "Connects every part to the board" },
    { partId: "screws-m2x8", qty: 10, role: "Holds the back plate and the servo in place" },
  ],
  shell: { styleId: "rounded-cube", params: { width: 80, depth: 80, height: 42, cornerRadius: 10, headHeight: 52, neckGap: 17, faceScale: 1, color: "#f4efe6" } },
  pins: [
    { partId: "oled-1.3-sh1106", partPin: "VCC", boardPin: "3V3", color: "red" },
    { partId: "oled-1.3-sh1106", partPin: "GND", boardPin: "GND", color: "black" },
    { partId: "oled-1.3-sh1106", partPin: "SDA", boardPin: "GPIO8", color: "blue" },
    { partId: "oled-1.3-sh1106", partPin: "SCL", boardPin: "GPIO9", color: "yellow" },
  ],
  firmware: { status: "ok", files: {} },
  guide: { completed: ["kit", "prep", "flash"], current: 3, stamps: { kit: "0a1b2c3d" }, tests: { time: { answer: "yes", fp: "deadbeef" } } },
  region: "GB",
  installedAt: "2026-10-01T09:00:00.000Z",
  layout: "legacy",
} as const;

/** The same design inside the value the store persists under poiara.designs.v1. */
export const LEGACY_SAVED = JSON.stringify({
  state: { designs: [{ id: "d-1", name: "Desk clock", doc: LEGACY_DOC, updatedAt: "2026-10-01T09:00:00.000Z", baseUpdatedAt: null, dirty: true }], openId: "d-1" },
  version: 0,
});
