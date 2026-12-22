/** rulesFiring: the one meaning of the rules. The same vectors run through the C++ evaluator in firmware.test.ts. */
import { describe, it, expect } from "vitest";
import { rulesFiring, type FiredState, type FiringMoment } from "@/behavior/eval";
import { BehaviorSchema, type Action, type Behavior } from "@/model/v1/behavior";
import { hydrationReminder } from "@/behavior/preset";
import vectors from "./vectors.json";

type Vector = { name: string; behavior: Behavior; at: FiringMoment; fired: FiredState; expect: string[] };
export const word = (a: Action) => (a.kind === "message" ? `message:${a.text}` : a.kind === "sound" ? a.sound : a.kind);
const HOUR = 60;

describe("rulesFiring", () => {
  it.each((vectors as unknown as Vector[]).map((v) => [v.name, v] as const))("vector: %s", (_name, v) => {
    expect(BehaviorSchema.parse(v.behavior)).toEqual(v.behavior); // a vector is a behavior a design can hold
    expect(rulesFiring(v.behavior, v.at, v.fired).map((f) => `${f.ruleId}: ${f.actions.map(word).join(", ")}`)).toEqual(v.expect);
  });

  it("the hydration preset fires on the hour from 09:00 to 17:00 on a Wednesday and never on a Saturday", () => {
    const behavior: Behavior = { rules: [hydrationReminder("water")] };
    const on = (weekday: number) => Array.from({ length: 1440 }, (_, minute) => minute).filter((minute) => rulesFiring(behavior, { weekday, minute }, {}).length);
    expect(on(3)).toEqual([9, 10, 11, 12, 13, 14, 15, 16, 17].map((h) => h * HOUR));
    expect(on(6)).toEqual([]);
    const quiet: Behavior = { ...behavior, quietHours: { from: "12:00", to: "14:00" } };
    expect(rulesFiring(quiet, { weekday: 3, minute: 12 * HOUR }, {})).toEqual([]);
    expect(rulesFiring(quiet, { weekday: 3, minute: 14 * HOUR }, {})).toHaveLength(1);
  });

  it("without a day number the weekday stands in for it", () => {
    const behavior: Behavior = { rules: [hydrationReminder("water")] };
    expect(rulesFiring(behavior, { weekday: 3, minute: 600 }, { water: { day: 3, minute: 600 } })).toEqual([]);
    expect(rulesFiring(behavior, { weekday: 4, minute: 600 }, { water: { day: 3, minute: 600 } })).toHaveLength(1);
  });

  it("does not change what it is given", () => {
    const behavior: Behavior = { quietHours: { from: "22:00", to: "07:00" }, rules: [{ id: "r", on: true, when: { kind: "reminder" }, do: [{ kind: "nod" }, { kind: "happy" }] }] };
    const before = JSON.stringify(behavior);
    rulesFiring(behavior, { weekday: 1, minute: 0, event: "reminder" }, {});
    expect(JSON.stringify(behavior)).toBe(before);
  });
});
