import { getPart } from "@/catalog/parts";
import type { ProjectDoc } from "@/model/project";
import { pinsOf } from "@/catalog/boardPins";
import { NODDING_CAN_BE_BUILT } from "@/catalog/nodding";
import { isKit } from "@/geometry/kit/layout";
import { freeSignalPins, hasHub, pinsFor, powerWire, signalPinsNeeded } from "./assignPins";

type Parts = ProjectDoc["parts"];

/** 80% of the 5V 3A adapter's 3000 mA. */
export const HUB_BUDGET_MA = 2400;
/**
 * The most a bot powered through its board's own USB-C port may draw. The board passes the 5 V on through a diode rated 1 A,
 * and every USB port gives at least this much.
 */
export const USB_BUDGET_MA = 500;
export const budgetOf = (parts: Parts): number => (hasHub(parts) || !isKit(parts) ? HUB_BUDGET_MA : USB_BUDGET_MA);

/** Signal pins only: power and ground go through the hub. */
export function pinBudget(parts: Parts): { needed: number; free: number; short: number } {
  const needed = signalPinsNeeded(parts);
  const free = freeSignalPins().length;
  return { needed, free, short: Math.max(0, needed - free) };
}

/** Realistic, not worst-case: every part's typical draw plus the single largest peak above typical (peaks don't coincide). */
export function powerBudget(parts: Parts): { typicalMa: number; peakMa: number; budgetMa: number; ok: boolean } {
  let typical = 0;
  let rise = 0;
  for (const line of parts) {
    const power = getPart(line.partId).power;
    // A nodding bot is a preview (src/catalog/nodding.ts): its motor is drawn, not powered.
    if (!power || (line.partId === "servo-sg90" && preview(parts))) continue;
    typical += power.typicalMa * line.qty;
    rise = Math.max(rise, power.peakMa - power.typicalMa);
  }
  const typicalMa = round(typical);
  const peakMa = round(typical + rise);
  const budgetMa = budgetOf(parts);
  return { typicalMa, peakMa, budgetMa, ok: peakMa <= budgetMa };
}

const preview = (parts: Parts) => isKit(parts) && !NODDING_CAN_BE_BUILT;

type Rail = "5V" | "3V3" | "GND";
const RAILS: Rail[] = ["5V", "3V3", "GND"];
/** The hub's header pins each wire pushes onto: every part's HUB-* wire, plus the hub's own wire to the board on each rail. */
const RAIL_OF: Record<string, Rail> = { "HUB-5V": "5V", "HUB-3V3": "3V3", "HUB-GND": "GND", "5V": "5V", "3V3": "3V3", GND: "GND" };

/** Header ports each rail needs against what the power hub has. `short` lists the rails that run out. */
export function hubPorts(parts: Parts): { needed: Record<Rail, number>; has: Record<Rail, number>; short: Rail[] } {
  const has = getPart("power-hub").ports!;
  const needed: Record<Rail, number> = { "5V": 0, "3V3": 0, GND: 0 };
  const hub = hasHub(parts);
  // Board pins: only the hub's own wires use them, each taking one header pin on its rail. Screw inputs (HUB-*_IN) don't count.
  for (const line of parts)
    for (const pin of getPart(line.partId).pins) {
      if (pin.kind !== "power" && pin.kind !== "gnd") continue;
      const rail = RAIL_OF[powerWire(line.partId, pin.name, pin.kind, hub)];
      if (rail) needed[rail]++;
    }
  return { needed, has: { ...has }, short: RAILS.filter((r) => needed[r] > has[r]) };
}

/** The board's own power pins these parts take, one wire each, against how many it has (src/catalog/boardPins.ts). */
export function boardPorts(parts: Parts): { needed: Record<Rail, number>; has: Record<Rail, number>; short: Rail[] } {
  const needed: Record<Rail, number> = { "5V": 0, "3V3": 0, GND: 0 };
  for (const line of parts) {
    if (line.partId === "servo-sg90" && preview(parts)) continue;
    for (const pin of pinsFor(parts, line.partId)) if (pin.kind === "power" || pin.kind === "gnd") needed[powerWire(line.partId, pin.name, pin.kind, false) as Rail] += line.qty;
  }
  const has = { "5V": pinsOf("5V"), "3V3": pinsOf("3V3"), GND: pinsOf("GND") };
  return { needed, has, short: RAILS.filter((r) => needed[r] > has[r]) };
}

/** Zero or more refusals, verbatim. */
export function budgetIssues(parts: Parts): string[] {
  const out: string[] = [];
  const { short } = pinBudget(parts);
  if (short > 0) out.push(`This needs ${short} more pins than the board has free.`);
  if (!powerBudget(parts).ok) out.push(isKit(parts) ? "This draws more than the board's USB-C port can give." : "This draws more than a 3A adapter can give.");
  if (isKit(parts)) for (const r of boardPorts(parts).short) out.push(`This needs more ${r === "GND" ? "ground" : r} pins than the board has.`);
  if (parts.some((l) => l.partId === "power-hub") && hubPorts(parts).short.length > 0) out.push("This needs more power connections than the power hub has.");
  return out;
}

const round = (ma: number) => Math.round(ma * 10) / 10;
