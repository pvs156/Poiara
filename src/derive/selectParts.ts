import { buyLinks, type Country } from "@/catalog/regions";
import { FEATURES } from "@/catalog/features";
import { getPart } from "@/catalog/parts";
import type { FeatureId, PartId, StyleId } from "@/model/ids";
import { STYLES, allowedFeatures } from "@/geometry/styles";
import type { ProjectDoc } from "@/model/project";
import { powerBudget } from "./budgets";

type PartLine = ProjectDoc["parts"][number];

const ROLE: Partial<Record<PartId, string>> = {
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

/** Without a servo the screws hold only the back plate. */
const roleOf = (id: PartId, servo: boolean): string | undefined => (id === "screws-m2x8" && !servo ? "Holds the back plate in place" : ROLE[id]);

export function validateFeatures(features: FeatureId[]): string | null {
  return features.length === 0 ? "Pick at least one feature" : null;
}

/**
 * The parts for these features in this body. Features the body can't do are dropped; the body picks the screen.
 * `power: false` leaves out the USB-C power input, the power hub and the adapter: for bots built before them.
 */
export function selectParts(features: FeatureId[], styleId: StyleId = "rounded-cube", opts: { power?: boolean } = {}): PartLine[] {
  const style = STYLES[styleId];
  const lines = new Map<PartId, PartLine>();
  const add = (partId: PartId, qty: number, role: string) => {
    if (!lines.has(partId)) lines.set(partId, { partId, qty, role });
  };
  add("esp32s3-devkitc1", 1, ROLE["esp32s3-devkitc1"]!);
  for (const f of allowedFeatures(styleId, features))
    for (const need of FEATURES[f].needs) {
      const partId = need === "ips-2.4-st7789" ? style.display : need;
      add(partId, 1, `Needed for: ${FEATURES[f].name}`);
    }
  add("wires-dupont-ff-20", 1, ROLE["wires-dupont-ff-20"]!);
  add("screws-m2x8", 10, roleOf("screws-m2x8", lines.has("servo-sg90"))!);
  if (opts.power !== false) {
    add("usbc-power-in", 1, ROLE["usbc-power-in"]!);
    add("power-hub", 1, ROLE["power-hub"]!);
    add("adapter-usbc-5v3a", 1, ROLE["adapter-usbc-5v3a"]!);
  }
  // With the amplifier fitted, chimes and the alarm play through the speaker.
  if (lines.has("amp-max98357a")) lines.delete("buzzer-passive-12mm");
  return [...lines.values()].filter((l) => getPart(l.partId).approved);
}

export type BomRow = { partId: PartId; name: string; qty: number; unitPrice: number; total: number; links: { label: string; url: string }[]; role: string };

/** Roles of fixed parts come from ROLE, not the saved line, so older projects pick up copy fixes. Prices are the catalog's US numbers whatever the country; only the store links change. */
export function bomRows(parts: PartLine[], country: Country): BomRow[] {
  const servo = parts.some((l) => l.partId === "servo-sg90");
  return parts.map((l) => {
    const p = getPart(l.partId);
    const name = l.partId === "adapter-usbc-5v3a" ? ADAPTER_LINE : p.name;
    return { partId: l.partId, name, qty: l.qty, unitPrice: p.price, total: +(l.qty * p.price).toFixed(2), links: buyLinks(p, country), role: roleOf(l.partId, servo) ?? l.role };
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
