/** validateBehavior: what is refused, why, and that a refused rule is kept. */
import { describe, it, expect } from "vitest";
import { validateBehavior } from "@/behavior/validate";
import { ruleMoments } from "@/behavior/schedule";
import { rulesFiring } from "@/behavior/eval";
import { hydrationReminder } from "@/behavior/preset";
import { behaviorSettings } from "@/behavior/settings";
import { deriveFor, restyle } from "@/derive/design";
import type { Action, Behavior, Rule, When } from "@/model/v1/behavior";
import type { FeatureId, StyleId } from "@/model/ids";
import type { ProjectDoc } from "@/model/project";
import { designWith, LEGACY_DOC } from "../_kit/docs";

const ALL_DAYS = [0, 1, 2, 3, 4, 5, 6];
const rule = (when: When, ...does: Action[]): Rule => ({ id: "r1", on: true, when, do: does });
const at = (time: string, days = ALL_DAYS): When => ({ kind: "at", time, days });
const message = (text = "Hello"): Action => ({ kind: "message", text });
const chime: Action = { kind: "sound", sound: "chime" };
const withRules = (features: FeatureId[], styleId: StyleId, rules: Rule[], extra: Partial<Behavior> = {}): ProjectDoc => ({ ...designWith(features, styleId), behavior: { ...extra, rules } });
const errors = (doc: ProjectDoc) => validateBehavior(doc).filter((i) => i.severity === "error");
const only = (doc: ProjectDoc) => {
  const e = errors(doc);
  expect(e).toHaveLength(1);
  return e[0];
};
const REMINDER_POD: FeatureId[] = ["clock", "reminders", "alarm-sound", "dismiss-button"];

describe("validateBehavior", () => {
  it("the hydration preset has no issue on a Pod with clock, reminders, alarm sound and dismiss button", () => {
    expect(validateBehavior(withRules(REMINDER_POD, "pod", [hydrationReminder("water")]))).toEqual([]);
  });
  it("nod on a Pod: the Pod has no neck", () => {
    const e = only(withRules(REMINDER_POD, "pod", [rule({ kind: "button" }, { kind: "nod" })]));
    expect(e.ruleId).toBe("r1");
    expect(e.message).toContain("The Pod doesn't have a neck");
  });
  it("nod with no servo", () => {
    expect(only(withRules(["clock"], "rounded-cube", [rule(at("09:00"), { kind: "nod" })])).message).toMatch(/servo/);
    expect(errors(withRules(["clock", "nod"], "rounded-cube", [rule(at("09:00"), { kind: "nod" })]))).toEqual([]);
  });
  it("sound with no buzzer and no amplifier", () => {
    expect(only(withRules(["clock"], "pod", [rule(at("09:00"), chime)])).message).toMatch(/make a sound/);
    expect(errors(withRules(["clock", "alarm-sound"], "pod", [rule(at("09:00"), chime)]))).toEqual([]);
    expect(errors(withRules(["clock", "speech"], "pod", [rule(at("09:00"), chime)]))).toEqual([]);
  });
  it("a message or an expression with no screen", () => {
    for (const a of [message(), { kind: "happy" } as Action]) {
      expect(only(withRules(["dismiss-button"], "pod", [rule({ kind: "button" }, a)])).message).toMatch(/no screen/);
      expect(errors(withRules(["dismiss-button", "face"], "pod", [rule({ kind: "button" }, a)]))).toEqual([]);
    }
  });
  it("any of the three screens counts as a screen", () => {
    expect(errors({ ...(structuredClone(LEGACY_DOC) as unknown as ProjectDoc), behavior: { rules: [rule(at("09:00"), message())] } })).toEqual([]);
  });
  it("a button trigger with no button", () => {
    expect(only(withRules(["clock"], "pod", [rule({ kind: "button" }, message())])).message).toMatch(/no button/);
  });
  it("a timed rule with no clock feature", () => {
    for (const when of [at("09:00"), { kind: "every", everyMin: 60, from: "09:00", to: "17:00", days: [1] } as When])
      expect(only(withRules(["face"], "pod", [rule(when, message())])).message).toMatch(/keep the time/);
  });
  it("a reminder trigger on a bot with no reminders can never fire", () => {
    expect(only(withRules(["clock"], "pod", [rule({ kind: "reminder" }, message())])).message).toMatch(/reminders/);
    expect(errors(withRules(REMINDER_POD, "pod", [rule({ kind: "reminder" }, message())]))).toEqual([]);
  });
  it("no actions, and a message with no words", () => {
    expect(only(withRules(["clock"], "pod", [rule(at("09:00"))])).message).toMatch(/at least one thing/);
    expect(only(withRules(["clock"], "pod", [rule(at("09:00"), message("  "))])).message).toMatch(/Type the message/);
  });
  it("a rule that can never fire: no days, or wholly inside quiet hours", () => {
    expect(only(withRules(["clock"], "pod", [rule(at("09:00", []), message())])).message).toMatch(/at least one day/);
    const quietHours = { from: "22:00", to: "07:00" };
    expect(only(withRules(["clock"], "pod", [rule(at("23:00"), message())], { quietHours })).message).toMatch(/quiet hours/);
    expect(only(withRules(["clock"], "pod", [rule({ kind: "every", everyMin: 30, from: "22:30", to: "06:30", days: [1] }, message())], { quietHours })).message).toMatch(/quiet hours/);
    // partly inside is fine: the times outside still run
    expect(errors(withRules(["clock"], "pod", [rule({ kind: "every", everyMin: 60, from: "20:00", to: "23:00", days: [1] }, message())], { quietHours }))).toEqual([]);
    // an event is never "wholly inside quiet hours"
    expect(errors(withRules(["clock"], "pod", [rule({ kind: "startup" }, message())], { quietHours }))).toEqual([]);
  });
  it("two rules on the same day and minute: the later one names the earlier one and the moment", () => {
    const a = { ...rule(at("12:00", [1, 2, 3, 4, 5]), message("Drink")), id: "water" };
    const b = { ...rule(at("12:00", [6, 3]), message()), id: "lunch" };
    const e = only(withRules(["clock"], "pod", [a, b]));
    expect(e.ruleId).toBe("lunch");
    expect(e.message).toContain("rule 1");
    expect(e.message).toContain("Wednesday at 12:00");
    expect(errors(withRules(["clock"], "pod", [a, { ...b, when: at("12:00", [6]) }]))).toEqual([]);
    expect(errors(withRules(["clock"], "pod", [a, { ...b, when: at("12:05", [3]) }]))).toEqual([]);
    // two that repeat share no minute either; one that quiet hours skip is not a clash
    const hourly = { ...hydrationReminder("hourly"), do: [message("Drink")] };
    expect(errors(withRules(["clock"], "pod", [hourly, { ...b, when: { kind: "every", everyMin: 240, from: "12:00", to: "20:00", days: [3] } }], { quietHours: { from: "11:30", to: "12:30" } })).map((x) => x.message).join()).toContain("16:00");
    // a fixed time wins its minute from one that repeats
    expect(errors(withRules(["clock"], "pod", [hourly, b]))).toEqual([]);
  });
  it("a rule that can't run keeps no minute from the others: the rule that can run reaches the bot", () => {
    const nod = { ...rule(at("09:00"), { kind: "nod" }), id: "nod" };
    const good = { ...rule(at("09:00"), message("Stand up")), id: "good" };
    const doc = withRules(["clock"], "pod", [nod, good]);
    expect(errors(doc).map((e) => e.ruleId)).toEqual(["nod"]);
    expect(behaviorSettings(doc).beh!.r.map((r) => r.i)).toEqual(["good"]);
    // nor does one that is left out because it clashes itself: rule 3 only meets rule 2
    const first = { ...rule(at("12:00", [3]), message("Lunch")), id: "first" };
    const clashes = { ...rule(at("12:00", [2, 3]), message("Hour")), id: "clashes" };
    const third = { ...rule(at("12:00", [2]), message("Walk")), id: "third" };
    expect(errors(withRules(["clock"], "pod", [first, clashes, third])).map((e) => e.ruleId)).toEqual(["clashes"]);
  });
  it("a rule that is off is not checked", () => {
    expect(validateBehavior(withRules(["clock"], "pod", [{ ...rule({ kind: "button" }, { kind: "nod" }), on: false }]))).toEqual([]);
    const a = rule(at("12:00"), message());
    expect(validateBehavior(withRules(["clock"], "pod", [a, { ...a, id: "r2", on: false }]))).toEqual([]);
  });
  it("a time zone outside the firmware's table is a warning, not an error", () => {
    const [issue, ...rest] = validateBehavior(withRules(["clock"], "pod", [rule(at("09:00"), message())], { timeZone: "Pacific/Chatham" }));
    expect(rest).toEqual([]);
    expect(issue).toMatchObject({ ruleId: null, severity: "warning" });
    expect(issue.message).toContain("Pacific/Chatham");
    expect(validateBehavior(withRules(["clock"], "pod", [rule(at("09:00"), message())], { timeZone: "Europe/London" }))).toEqual([]);
  });
  it("letters the screen's font does not have are a warning", () => {
    const [issue] = validateBehavior(withRules(["clock"], "pod", [rule(at("09:00"), message("Pause café"))]));
    expect(issue).toMatchObject({ ruleId: "r1", severity: "warning" });
    expect(issue.message).toContain("é");
  });
  it("quiet hours that start and end at the same time are a warning", () => {
    const issues = validateBehavior(withRules(["clock"], "pod", [rule(at("09:00"), message())], { quietHours: { from: "08:00", to: "08:00" } }));
    expect(issues).toHaveLength(1);
    expect(issues[0]).toMatchObject({ ruleId: null, severity: "warning" });
  });
  it("rules that do not fit the bot's memory are an error before anything is installed", () => {
    const long = (n: number): Rule => ({ id: `r${n}`, on: true, when: at(`0${n}:00`), do: Array.from({ length: 4 }, () => message("\u4e2d".repeat(47))) });
    const issues = errors(withRules(["clock"], "pod", Array.from({ length: 8 }, (_, i) => long(i))));
    expect(issues).toHaveLength(1);
    expect(issues[0].ruleId).toBeNull();
    expect(issues[0].message).toContain("Too many rules for the bot's memory");
    expect(errors(withRules(["clock"], "pod", [long(1)]))).toEqual([]);
  });
  it("a missing or empty behavior has no issues", () => {
    expect(validateBehavior(designWith(["clock"], "pod"))).toEqual([]);
    expect(validateBehavior(withRules(["clock"], "pod", []))).toEqual([]);
  });
});

describe("changing the bot never deletes a rule", () => {
  const nodder = withRules(["clock", "nod"], "rounded-cube", [rule(at("09:00"), { kind: "nod" })]);
  it("removing the servo keeps the nod rule and marks it invalid", () => {
    expect(errors(nodder)).toEqual([]);
    const after = { ...nodder, ...deriveFor(nodder, ["clock"], "rounded-cube").patch };
    expect(after.parts.some((p) => p.partId === "servo-sg90")).toBe(false);
    expect(after.behavior).toEqual(nodder.behavior);
    expect(only(after).ruleId).toBe("r1");
  });
  it("changing the body to a Pod keeps it too, and changing back makes it valid again", () => {
    const pod = { ...nodder, ...restyle(nodder, "pod").patch };
    expect(pod.behavior).toEqual(nodder.behavior);
    expect(only(pod).message).toContain("The Pod doesn't have a neck");
    const cube = { ...pod, ...restyle(pod, "rounded-cube").patch };
    expect(errors({ ...cube, ...deriveFor(cube, ["clock", "nod"], "rounded-cube").patch })).toEqual([]);
  });
});

describe("ruleMoments", () => {
  it("lists exactly the minutes of the week at which rulesFiring fires", () => {
    const quietHours = { from: "23:15", to: "00:20" };
    const whens: When[] = [
      at("00:00", [0, 6]),
      { kind: "every", everyMin: 45, from: "09:10", to: "12:00", days: [1, 4] },
      { kind: "every", everyMin: 50, from: "22:00", to: "03:00", days: [6] },
      { kind: "every", everyMin: 15, from: "00:00", to: "23:59", days: [2] },
      { kind: "every", everyMin: 240, from: "10:00", to: "10:00", days: ALL_DAYS },
    ];
    for (const when of whens)
      for (const quiet of [undefined, quietHours]) {
        const behavior: Behavior = { quietHours: quiet, rules: [rule(when, chime)] };
        const scanned: number[] = [];
        for (let weekday = 0; weekday < 7; weekday++) for (let minute = 0; minute < 1440; minute++) if (rulesFiring(behavior, { weekday, minute }, {}).length) scanned.push(weekday * 1440 + minute);
        expect([...ruleMoments(when, quiet)].sort((x, y) => x - y), JSON.stringify(when)).toEqual(scanned);
      }
  });
});
