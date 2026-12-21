import { getPart } from "@/catalog/parts";
import type { ProjectDoc } from "@/model/project";
import { freeSignalPins, signalPinsNeeded } from "./assignPins";

type Parts = ProjectDoc["parts"];

/** 80% of the 5V 3A adapter's 3000 mA. */
export const POWER_BUDGET_MA = 2400;

/** Signal pins only: power and ground go through the hub. */
export function pinBudget(parts: Parts): { needed: number; free: number; short: number } {
  const needed = signalPinsNeeded(parts);
  const free = freeSignalPins().length;
  return { needed, free, short: Math.max(0, needed - free) };
}

/** Realistic, not worst-case: every part's typical draw plus the single largest peak above typical (peaks don't coincide). */
export function powerBudget(parts: Parts): { typicalMa: number; peakMa: number; budgetMa: typeof POWER_BUDGET_MA; ok: boolean } {
  let typical = 0;
  let rise = 0;
  for (const line of parts) {
    const power = getPart(line.partId).power;
    if (!power) continue;
    typical += power.typicalMa * line.qty;
    rise = Math.max(rise, power.peakMa - power.typicalMa);
  }
  const typicalMa = round(typical);
  const peakMa = round(typical + rise);
  return { typicalMa, peakMa, budgetMa: POWER_BUDGET_MA, ok: peakMa <= POWER_BUDGET_MA };
}

/** Zero or more refusals, verbatim. */
export function budgetIssues(parts: Parts): string[] {
  const out: string[] = [];
  const { short } = pinBudget(parts);
  if (short > 0) out.push(`This needs ${short} more pins than the board has free.`);
  if (!powerBudget(parts).ok) out.push("This draws more than a 3A adapter can give.");
  return out;
}

const round = (ma: number) => Math.round(ma * 10) / 10;
