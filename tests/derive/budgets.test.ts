import { describe, it, expect } from "vitest";
import { pinBudget, powerBudget, budgetIssues, hubPorts } from "@/derive/budgets";
import { getPart } from "@/catalog/parts";
import { selectParts as todaysParts } from "@/derive/selectParts";
import { olderParts as selectParts } from "../v1/_kit/docs";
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
    // Power is fine; three more GND wires do overrun the hub's GND row, which is a separate refusal.
    expect(budgetIssues(CLASSIC_ALL.concat(extra))).not.toContain("This draws more than a 3A adapter can give.");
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

describe("today's parts, powered through the board's own USB port", () => {
  const all = (style: "rounded-cube" | "retro-tv" | "pod") => todaysParts(withDependencies(["clock", "face", "reminders", "dismiss-button", "speech", "voice"]), style);
  it("every mix stays under the 500 mA a USB port gives", () => {
    for (const style of STYLE_IDS) {
      const b = powerBudget(all(style));
      expect(b.budgetMa).toBe(500);
      expect(b.peakMa).toBeLessThanOrEqual(500);
      expect(budgetIssues(all(style))).toEqual([]);
    }
  });
  it("one more part that needs 5V is refused: the board has one such pin", () => {
    expect(budgetIssues([...all("pod"), { partId: "amp-max98357a", qty: 1, role: "x" }]).length).toBeGreaterThan(0);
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

describe("hub ports", () => {
  it("the full Classic fits the hub's header ports on every rail", () => {
    // 5V: servo, amp, board. 3V3: screen, mic, board (feeding the rail). GND: screen, servo, amp, mic GND, mic L/R, button, board.
    const p = hubPorts(CLASSIC_ALL);
    expect(p.needed).toEqual({ "5V": 3, "3V3": 3, GND: 7 });
    expect(p.has).toEqual(getPart("power-hub").ports);
    expect(p.short).toEqual([]);
  });
  it("one GND over the hub is refused with the exact message", () => {
    const has = getPart("power-hub").ports!.GND;
    // Each extra button adds one GND wire (and one signal pin, well within the pool).
    const extra = Array.from({ length: has - 7 + 1 }, () => ({ partId: "button-tact-12mm" as const, qty: 1, role: "x" }));
    const parts = CLASSIC_ALL.concat(extra);
    expect(hubPorts(parts).needed.GND).toBe(has + 1);
    expect(hubPorts(parts).short).toEqual(["GND"]);
    expect(pinBudget(parts).short).toBe(0);
    expect(budgetIssues(parts)).toEqual(["This needs more power connections than the power hub has."]);
  });
  it("exactly at capacity is fine", () => {
    const has = getPart("power-hub").ports!.GND;
    const extra = Array.from({ length: has - 7 }, () => ({ partId: "button-tact-12mm" as const, qty: 1, role: "x" }));
    expect(budgetIssues(CLASSIC_ALL.concat(extra))).toEqual([]);
  });
});
