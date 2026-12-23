/** A fixed time wins its minute; two fixed times can't share one; and a bot that speaks says its timed messages. */
import { describe, expect, it } from "vitest";
import { describeAction, QUIET_COPY, rulesText } from "@/behavior/describe";
import { rulesFiring } from "@/behavior/eval";
import { ruleErrors } from "@/behavior/rules";
import { settingsFor } from "@/firmware/settings";
import type { FeatureId } from "@/model/ids";
import type { Behavior, Rule, When } from "@/model/v1/behavior";
import { simulate } from "@/sim/engine";
import { factsOf, planRuleRun, runTimeline } from "@/sim/ruleRun";
import { designWith } from "../_kit/docs";

const ALL = [0, 1, 2, 3, 4, 5, 6];
const rule = (id: string, when: When, text = id): Rule => ({ id, on: true, when, do: [{ kind: "message", text }] });
const at = (time: string, days = ALL): When => ({ kind: "at", time, days });
const every = (everyMin: number, from: string, to: string, days = ALL): When => ({ kind: "every", everyMin, from, to, days });
const doc = (behavior: Behavior, features: FeatureId[] = ["clock"]) => ({ ...designWith(features, "retro-tv"), behavior });

describe("rules in the same minute", () => {
  const stretch = rule("stretch", at("15:00", [1, 2, 3, 4, 5]));
  const water = rule("water", every(60, "09:00", "17:00"));
  it.each([[[stretch, water]], [[water, stretch]]])("an hourly message and a fixed one live together, in either order", (rules) => {
    expect(ruleErrors(doc({ rules }))).toEqual([]);
    const ids = (weekday: number, minute: number) => rulesFiring({ rules }, { weekday, minute }, {}).map((f) => f.ruleId);
    expect(ids(3, 900)).toEqual(["stretch"]);
    expect(ids(3, 960)).toEqual(["water"]);
    expect(ids(6, 900)).toEqual(["water"]); // no fixed one on Saturday
  });
  it("the repeating one stays away for the whole minute, also when the fixed one has run", () => {
    expect(rulesFiring({ rules: [stretch, water] }, { weekday: 3, minute: 900, day: 5 }, { stretch: { day: 5, minute: 900 } })).toEqual([]);
  });
  it("a rule that is off wins nothing", () => {
    expect(rulesFiring({ rules: [{ ...stretch, on: false }, water] }, { weekday: 3, minute: 900 }, {}).map((f) => f.ruleId)).toEqual(["water"]);
  });
  it("two fixed ones in the same minute are still refused", () => {
    expect(ruleErrors(doc({ rules: [stretch, rule("call", at("15:00"))] })).map((e) => e.ruleId)).toEqual(["call"]);
  });
  it("a repeating one whose every time is taken never runs, and says so", () => {
    const e = ruleErrors(doc({ rules: [rule("w", every(60, "09:00", "10:00")), rule("a", at("09:00")), rule("b", at("10:00"))] }));
    expect(e).toHaveLength(1);
    expect(e[0]).toMatchObject({ ruleId: "w", message: expect.stringContaining("never runs") });
  });
});

describe("speech", () => {
  const TALKS: FeatureId[] = ["clock", "speech"];
  const lunch: Behavior = { rules: [rule("lunch", at("13:00"), "Lunch")] };
  const said = (d: ReturnType<typeof doc>, start = "12:58") => simulate(settingsFor(d, { timeZone: "UTC" }), d.behavior, [{ at: 0, type: "power-on" }], { start: { day: 3, time: start }, until: 600_000 }).entries.flatMap((e) => (e.speech ? [e.speech] : []));
  it("a timed message is spoken on a bot that speaks, and only there", () => {
    expect(said(doc(lunch, TALKS))).toEqual(["Lunch"]);
    expect(said(doc(lunch))).toEqual([]);
  });
  it("not at start-up, when the bot can't know that it is night", () => {
    expect(said(doc({ rules: [{ ...rule("hi", { kind: "startup" }, "Hi") }] }, TALKS))).toEqual([]);
  });
  it("a chime in the same rule isn't played twice", () => {
    const d = doc({ rules: [{ ...lunch.rules[0], do: [...lunch.rules[0].do, { kind: "sound", sound: "chime" }] }] }, TALKS);
    const t = runTimeline(d, planRuleRun(d, "lunch") as never);
    const at = t.entries.findIndex((e) => e.speech === "Lunch");
    expect(t.entries.slice(at - 3).filter((e) => e.fx === "chime")).toHaveLength(1);
  });
  it("the preview says it is spoken", () => {
    const d = doc(lunch, TALKS);
    const run = planRuleRun(d, "lunch");
    if ("why" in run) throw new Error(run.why);
    expect(factsOf(runTimeline(d, run), run.at).sound).toBe("Says it out loud");
  });
  it("the rules file and the quiet hours line say it too", () => {
    expect(rulesText(doc(lunch, TALKS), "Bot", "UTC")).toContain('show and say "Lunch"');
    expect(rulesText(doc(lunch), "Bot", "UTC")).toContain('show "Lunch"');
    expect(describeAction({ kind: "message", text: "x" })).toBe('show "x"');
    expect(QUIET_COPY).toMatch(/not spoken|without (?:sound|speech)|no sound/);
  });
});
