import { describe, it, expect } from "vitest";
import { pinBudget, powerBudget, budgetIssues } from "@/derive/budgets";
import { selectParts } from "@/derive/selectParts";
import { SIGNAL_POOL } from "@/derive/assignPins";
import { FEATURE_IDS, STYLE_IDS } from "@/model/ids";
import { withDependencies } from "@/ai/mapPrompt";

const CLASSIC_ALL = selectParts(withDependencies([...FEATURE_IDS]), "rounded-cube");

describe("power budget", () => {
  it("the default Classic with every allowed feature fits a 3A adapter", () => {
    const b = powerBudget(CLASSIC_ALL);
    expect(b.budgetMa).toBe(2400);
    expect(b.ok).toBe(true);
    expect(b).toEqual({ typicalMa: 311.6, peakMa: 861.6, budgetMa: 2400, ok: true });
    expect(budgetIssues(CLASSIC_ALL)).toEqual([]);
  });
  it("is the sum of typical draws plus the single largest peak above typical", () => {
    const parts = selectParts(["nod"]);
    // board 100/340, servo 100/650, hub 0/0: typical 200, largest rise 550 (servo).
    expect(powerBudget(parts)).toEqual({ typicalMa: 200, peakMa: 750, budgetMa: 2400, ok: true });
  });
  it("three extra servos still fit, because their peaks don't coincide", () => {
    const extra = Array.from({ length: 3 }, () => ({ partId: "servo-sg90" as const, qty: 1, role: "x" }));
    expect(powerBudget(CLASSIC_ALL.concat(extra)).ok).toBe(true);
    expect(budgetIssues(CLASSIC_ALL.concat(extra))).toEqual([]);
  });
  it("enough extra servos break it, with the exact refusal", () => {
    // Each servo adds 100 mA typical; the full Classic sits at 861.6 mA, so 16 more cross 2400.
    const parts = CLASSIC_ALL.concat([{ partId: "servo-sg90", qty: 16, role: "x" }]);
    expect(powerBudget(parts).peakMa).toBeCloseTo(2461.6);
    expect(powerBudget(parts).ok).toBe(false);
    expect(budgetIssues(parts)).toContain("This draws more than a 3A adapter can give.");
  });
  it("counts quantities", () => {
    const one = powerBudget([{ partId: "servo-sg90", qty: 1, role: "x" }]);
    const two = powerBudget([{ partId: "servo-sg90", qty: 2, role: "x" }]);
    expect(two.typicalMa).toBe(2 * one.typicalMa);
  });
});

describe("pin budget", () => {
  it("the default bodies with every allowed feature have pins to spare", () => {
    for (const style of STYLE_IDS) expect(pinBudget(selectParts(withDependencies([...FEATURE_IDS]), style)).short, style).toBe(0);
  });
  it("counts signal pins only: power and ground go through the hub", () => {
    // The screen: SCL, SDA, RES, DC, CS, BLK. The hub's own inputs and every VCC/GND don't count.
    expect(pinBudget(selectParts(["face"])).needed).toBe(6);
  });
  it("says exactly how many pins are missing", () => {
    const base = pinBudget(CLASSIC_ALL);
    const extra = Array.from({ length: base.free - base.needed + 4 }, () => ({ partId: "button-tact-12mm" as const, qty: 1, role: "x" }));
    const parts = CLASSIC_ALL.concat(extra);
    const b = pinBudget(parts);
    expect(b.short).toBe(4);
    expect(b.free).toBe(SIGNAL_POOL.length);
    expect(budgetIssues(parts)).toContain("This needs 4 more pins than the board has free.");
  });
});
