import { buyLinks, type Country } from "@/catalog/regions";
import { FEATURES } from "@/catalog/features";
import { getPart } from "@/catalog/parts";
import type { FeatureId, PartId, StyleId } from "@/model/ids";
import { isOlder, OLDER } from "@/catalog/roles";
import { allowedFeatures } from "@/geometry/styles";
import type { ProjectDoc } from "@/model/project";
import { powerBudget } from "./budgets";

type PartLine = ProjectDoc["parts"][number];

const ROLE: Partial<Record<PartId, string>> = {
  "esp32s3-waveshare": "The brain: runs the firmware, connects to Wi-Fi, and has the bot's one USB-C port",
  "cable-jst-ph3": "Connects the button to the board. The cables in the button's pack don't fit",
  "charger-usbc-5v": "Powers the bot. You may already have one",
  "esp32s3-devkitc1": "The brain: runs the firmware and connects to Wi-Fi",
  "wires-dupont-ff-20": "Connects every part to the board",
  "screws-m2x8": "Holds the back plate and the servo in place",
  "usbc-power-in": "Where the adapter plugs in: brings 5V to the power hub",
  "power-hub": "Shares 5V, 3V3 and ground with every part, so no two parts share a board pin",
  "adapter-usbc-5v3a": "Powers the bot through the USB-C power input. A laptop port can't give enough current",
};

/** The parts-list line for the adapter, verbatim. */
export const ADAPTER_LINE = "USB-C power adapter, 5V 3A — you may already have one";

/** What the bot draws, from the parts' own figures. */
export function drawLine(parts: PartLine[]): string {
  const b = powerBudget(parts);
  return `Draws about ${b.typicalMa} mA, up to ${b.peakMa} mA`;
}

/** What the screws hold depends on the body: every current one, or an older one with or without a servo. */
const roleOf = (id: PartId, parts: readonly { partId: PartId }[]): string | undefined =>
  id !== "screws-m2x8" ? ROLE[id] : !isOlder(parts) ? "Holds the printed pieces together" : parts.some((l) => l.partId === "servo-sg90") ? ROLE[id] : "Holds the back plate in place";

/** How many screws the current bodies take, and two to spare: one may roll away. */
export function screwsFor(styleId: StyleId, button: boolean, screen: boolean): number {
  // The back plate's four and the board clamp's two; then the head's four and the neck's two, or the Pod's screen clamp and button holder.
  return 6 + (styleId === "pod" ? (screen ? 2 : 0) + (button ? 2 : 0) : 6) + (button ? 2 : 0) + 2;
}

export function validateFeatures(features: FeatureId[]): string | null {
  return features.length === 0 ? "Pick at least one feature" : null;
}

/**
 * The parts for these features in this body. Features the body can't do are dropped; the body picks the screen.
 * `older`: the parts bots were made from before, for a design that keeps them. There, `power: false` leaves out the USB-C
 * power input, the power hub and the adapter: for bots built before them.
 */
export function selectParts(features: FeatureId[], styleId: StyleId = "rounded-cube", opts: { older?: boolean; power?: boolean } = {}): PartLine[] {
  if (opts.older) return olderParts(features, styleId, opts.power !== false);
  const lines = new Map<PartId, PartLine>();
  const add = (partId: PartId, qty: number, role: string) => {
    if (!lines.has(partId)) lines.set(partId, { partId, qty, role });
  };
  add("esp32s3-waveshare", 1, ROLE["esp32s3-waveshare"]!);
  const wanted = allowedFeatures(styleId, features);
  // The button first: its cable has the furthest to go, so it gets the ground pin nearest to the parts.
  const needs = wanted.flatMap((f) => FEATURES[f].needs.map((id) => ({ id, f })));
  for (const { id, f } of [...needs.filter((n) => n.id === "button-adafruit-4431"), ...needs]) add(id, 1, `Needed for: ${FEATURES[f].name}`);
  // With the amplifier fitted, chimes and the alarm play through the speaker.
  if (lines.has("amp-max98357a")) lines.delete("buzzer-ps1240");
  if (lines.has("button-adafruit-4431")) add("cable-jst-ph3", 1, ROLE["cable-jst-ph3"]!);
  // The screen and the button have cables of their own.
  if ([...lines.keys()].some((id) => LOOSE_WIRED.includes(id))) add("wires-dupont-ff-20", 1, ROLE["wires-dupont-ff-20"]!);
  add("screws-m2x8", screwsFor(styleId, lines.has("button-adafruit-4431"), lines.has("ips-2.4-ili9341")), roleOf("screws-m2x8", [...lines.values()])!);
  add("charger-usbc-5v", 1, ROLE["charger-usbc-5v"]!);
  return [...lines.values()];
}

/** The parts that are wired with loose jumper wires: the screen and the button come with, or have, a cable. */
export const LOOSE_WIRED: PartId[] = ["buzzer-ps1240", "mic-inmp441", "amp-max98357a", "servo-sg90"];

/** The parts list as it was with the older board. */
function olderParts(features: FeatureId[], styleId: StyleId, power: boolean): PartLine[] {
  const lines = new Map<PartId, PartLine>();
  const add = (partId: PartId, qty: number, role: string) => {
    if (!lines.has(partId)) lines.set(partId, { partId, qty, role });
  };
  add("esp32s3-devkitc1", 1, ROLE["esp32s3-devkitc1"]!);
  for (const f of allowedFeatures(styleId, features)) for (const need of FEATURES[f].needs) add(OLDER[need] ?? need, 1, `Needed for: ${FEATURES[f].name}`);
  add("wires-dupont-ff-20", 1, ROLE["wires-dupont-ff-20"]!);
  add("screws-m2x8", 10, roleOf("screws-m2x8", [...lines.values()])!);
  if (power) for (const id of ["usbc-power-in", "power-hub", "adapter-usbc-5v3a"] as const) add(id, 1, ROLE[id]!);
  if (lines.has("amp-max98357a")) lines.delete("buzzer-passive-12mm");
  return [...lines.values()];
}

export type BomRow = { partId: PartId; name: string; qty: number; unitPrice: number; total: number; links: { label: string; url: string }[]; role: string };

/** Roles of fixed parts come from ROLE, not the saved line, so older projects pick up copy fixes. Prices are the catalog's US numbers whatever the country; only the store links change. */
export function bomRows(parts: PartLine[], country: Country): BomRow[] {
  return parts.map((l) => {
    const p = getPart(l.partId);
    const name = l.partId === "adapter-usbc-5v3a" ? ADAPTER_LINE : p.name;
    return { partId: l.partId, name, qty: l.qty, unitPrice: p.price, total: +(l.qty * p.price).toFixed(2), links: buyLinks(p, country), role: roleOf(l.partId, parts) ?? l.role };
  });
}

const csvCell = (v: string | number) => {
  const s = String(v);
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};

export function bomCsv(parts: PartLine[], country: Country): string {
  const rows = bomRows(parts, country);
  const total = rows.reduce((a, r) => a + r.total, 0);
  return [
    "Part,Qty,Unit price (US),Total (US),Amazon,AliExpress,Role",
    ...rows.map((r) => [r.name, r.qty, r.unitPrice.toFixed(2), r.total.toFixed(2), r.links[0].url, r.links[1].url, r.role].map(csvCell).join(",")),
    `Total,,,${total.toFixed(2)},,,`,
  ].join("\n");
}
