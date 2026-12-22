/** Rules in plain words, the preset and the starting rule. */
import { describe, it, expect } from "vitest";
import { describeDays, describeRule, rulesText } from "@/behavior/describe";
import { hasPreset, hydrationReminder, newRule, newRuleId, whyNotPreset } from "@/behavior/preset";
import { validateBehavior } from "@/behavior/validate";
import type { Behavior, Rule } from "@/model/v1/behavior";
import type { FeatureId } from "@/model/ids";
import { pack } from "@/export/contrib/g";
import { checks } from "@/feasibility/checks/g";
import { runChecks } from "@/feasibility/registry";
import { exportBlockers } from "@/ui/workspace/blockers";
import { deriveProject } from "@/ui/derive";
import { READINESS_LABEL, readinessOf } from "@/model/readiness";
import type { ProjectDoc } from "@/model/project";
import { designWith } from "../_kit/docs";
import { GOOD } from "../_kit/fields";

const pod = designWith(["clock", "reminders", "alarm-sound", "dismiss-button"], "pod");
const nodRule: Rule = { id: "n", on: true, when: { kind: "button" }, do: [{ kind: "nod" }] };
const ctx = (doc: ProjectDoc) => ({ doc, designName: "Test bot", fitIssues: [], pinError: null, inventory: [], pieces: null });
const packCtx = (doc: ProjectDoc) => ({ ...ctx(doc), pieces: [], firmware: null, stills: {}, timeZone: "America/New_York", checks: [], createdAt: "2026-12-21T10:00:00.000Z" });

describe("a rule in words", () => {
  it("names the days the way people do", () => {
    expect(describeDays([0, 1, 2, 3, 4, 5, 6])).toBe("every day");
    expect(describeDays([5, 4, 3, 2, 1])).toBe("Monday to Friday");
    expect(describeDays([0, 6])).toBe("on Saturday and Sunday");
    expect(describeDays([1])).toBe("on Monday");
    expect(describeDays([5, 1, 3])).toBe("on Monday, Wednesday and Friday");
    expect(describeDays([])).toBe("on no day");
  });
  it("says when, then what", () => {
    expect(describeRule(hydrationReminder("x"))).toBe('Every 60 minutes from 09:00 to 17:00, Monday to Friday: show "Time to drink some water" and sound the alarm.');
    expect(GOOD.behavior.rules.map(describeRule)).toEqual([
      "When the bot starts: smile.",
      'At 09:00, Monday to Friday: show "Stand up" and play a chime.',
      "Every 60 minutes from 09:00 to 17:00, on Saturday and Sunday: nod.",
      "When the button is pressed: sound the alarm.",
      "When a reminder goes off: smile.",
    ]);
  });
});

describe("the preset and the starting rule", () => {
  it("the preset says why a bot can't run it, and is found once it is there", () => {
    expect(whyNotPreset(pod)).toBeNull();
    expect(whyNotPreset(designWith(["clock"], "pod"))).toMatch(/make a sound/);
    expect(hasPreset({ rules: [hydrationReminder("a")] })).toBe(true);
    expect(hasPreset({ rules: [{ ...hydrationReminder("a"), do: [{ kind: "happy" }] }] })).toBe(false);
    expect(hasPreset(undefined)).toBe(false);
  });
  it("a new rule is valid on every kind of bot that has something to do, eight times over", () => {
    for (const features of [["clock"], ["clock", "nod"], ["face", "dismiss-button"], ["alarm-sound"], ["dismiss-button", "alarm-sound"]] as FeatureId[][]) {
      const doc = designWith(features);
      expect(validateBehavior({ ...doc, behavior: { rules: [newRule(doc, "a")] } }), features.join()).toEqual([]);
    }
    let doc: ProjectDoc = { ...pod, behavior: { rules: [hydrationReminder("p")] } };
    for (let i = 0; i < 7; i++) doc = { ...doc, behavior: { rules: [...doc.behavior!.rules, newRule(doc, `r${i}`)] } };
    expect(validateBehavior(doc)).toEqual([]);
  });
  it("ids are short and never one that is taken", () => {
    const values = [0.5, 0.5, 0.25];
    const first = newRuleId(undefined, () => 0.5);
    expect(first).toMatch(/^r[0-9a-z]{6}$/);
    expect(newRuleId({ rules: [{ ...nodRule, id: first }] }, () => values.shift()!)).not.toBe(first);
  });
});

describe("the check g.behavior", () => {
  it("is not there for a design without rules, and passes for rules that can run", () => {
    expect(checks.flatMap((c) => c(ctx(pod)))).toEqual([]);
    const [c] = checks.flatMap((x) => x(ctx({ ...pod, behavior: { rules: [hydrationReminder("a")] } })));
    expect(c).toMatchObject({ id: "g.behavior", group: "behavior", status: "pass" });
    expect(c.detail).not.toMatch(/tested|verified|qualified/i);
  });
  it("a nod rule on a Pod blocks the export and sends you to the Behavior tab", () => {
    const doc = { ...pod, behavior: { rules: [nodRule] } };
    const blockers = exportBlockers(deriveProject(doc), runChecks(ctx(doc)));
    expect(blockers).toHaveLength(1);
    expect(blockers[0].tab).toBe("behavior");
    expect(blockers[0].text).toContain("The Pod doesn't have a neck");
    expect(READINESS_LABEL[readinessOf(doc, [], blockers)]).toBe("Not ready");
  });
  it("names the first problem and counts the rest", () => {
    const [c] = checks.flatMap((x) => x(ctx({ ...pod, behavior: { rules: [nodRule, { ...nodRule, id: "m" }] } })));
    expect(c).toMatchObject({ status: "fail", blocks: true });
    expect(c.detail).toMatch(/^Rule 1: .* \(and 1 more\)$/);
  });
  it("a zone the firmware has no rule for is unknown, and does not block", () => {
    const [c] = checks.flatMap((x) => x(ctx({ ...pod, behavior: { timeZone: "Pacific/Chatham", rules: [hydrationReminder("a")] } })));
    expect(c.status).toBe("unknown");
    expect(c.blocks).toBeFalsy();
  });
});

describe("behavior/rules.txt", () => {
  it("is in the pack only when there is something to say", async () => {
    expect(await pack.files(packCtx(pod))).toEqual([]);
    expect(await pack.files(packCtx({ ...pod, behavior: { rules: [] } }))).toEqual([]);
    expect((await pack.files(packCtx({ ...pod, behavior: { rules: [hydrationReminder("a")] } }))).map((f) => f.path)).toEqual(["behavior/rules.txt"]);
  });
  it("lists the rules in plain words, the zone, the quiet hours, and which rules the bot does not get", () => {
    const behavior: Behavior = { quietHours: { from: "22:00", to: "07:00" }, rules: [hydrationReminder("a"), nodRule, { ...hydrationReminder("c"), on: false }] };
    const text = rulesText({ ...pod, behavior }, "Desk pal", "America/New_York");
    expect(text).toContain("Desk pal");
    expect(text).toContain("Time zone: America/New_York");
    expect(text).toContain("Quiet hours: 22:00 to 07:00");
    expect(text).toContain('1. Every 60 minutes from 09:00 to 17:00, Monday to Friday: show "Time to drink some water" and sound the alarm.');
    expect(text).toMatch(/2\. When the button is pressed: nod\.\n {3}Not sent to the bot: The Pod doesn't have a neck/);
    expect(text).toMatch(/3\. .*\n {3}Off: not sent to the bot\./);
    expect(text).toContain("Untested on hardware");
    expect(rulesText({ ...pod, behavior: { ...behavior, timeZone: "Europe/London" } }, "x", "America/New_York")).toContain("Time zone: Europe/London");
  });
});
