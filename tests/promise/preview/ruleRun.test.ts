/** "Run my rule": the run goes to the rule's own first moment, and says what is seen, heard and moved. */
import { describe, expect, it } from "vitest";
import { clockAt } from "@/sim/engine";
import { factsOf, planRuleRun, runTimeline, scriptOfRun, type RuleRun } from "@/sim/ruleRun";
import { eventsOf } from "@/sim/trace";
import { simulateScript } from "@/sim/script";
import type { ProjectDoc } from "@/model/project";
import { make, ruleId, silentTv, stretch, WORK } from "./_doc";

const run = (d: ProjectDoc, id = ruleId(d)): RuleRun => {
  const r = planRuleRun(d, id);
  if ("why" in r) throw new Error(r.why);
  return r;
};
const facts = (d: ProjectDoc) => factsOf(runTimeline(d, run(d)), run(d).at);

describe("a run of one rule", () => {
  it("is at the rule's first moment, with the bot started and its clock set before it", () => {
    const d = silentTv();
    const r = run(d);
    const t = runTimeline(d, r);
    expect(clockAt(t, r.at).stamp).toBe("Mon 15:00:00");
    expect(r.label).toBe("Monday at 3 PM");
    expect(eventsOf(t).filter((e) => e.event.name === "beh.fire").map((e) => e.ms)).toEqual([r.at]);
  });
  it("the reference bot shows the message, silently and without moving, for a minute", () => {
    expect(facts(silentTv())).toEqual({ screen: 'The screen shows "Stretch".', sound: "Silent", motion: "No motion", stays: "Leaves the screen after a minute" });
  });
  it("says when it has a sound, nods, and stays for the button", () => {
    const d = make([stretch({ do: [{ kind: "message", text: "Up" }, { kind: "sound", sound: "alarm" }, { kind: "nod" }] })], ["clock", "nod", "dismiss-button", "alarm-sound"], "rounded-cube");
    const f = facts(d);
    expect(f.sound).toMatch(/alarm/);
    expect(f.motion).toMatch(/nods/);
    expect(f.stays).toMatch(/until the button is pressed/);
  });
  it("works just after midnight", () => {
    const d = make([stretch({ when: { kind: "at", time: "00:01", days: [1] } })]);
    expect(clockAt(runTimeline(d, run(d)), run(d).at).stamp).toBe("Mon 00:01:00");
    expect(facts(d).screen).toContain("Stretch");
  });
  it("goes past the times quiet hours hold back", () => {
    const d = make([stretch({ when: { kind: "every", everyMin: 60, from: "09:00", to: "12:00", days: WORK } })]);
    const quiet = { ...d, behavior: { ...d.behavior!, quietHours: { from: "08:00", to: "09:30" } } };
    expect(run(quiet).label).toBe("Monday at 10 AM");
    expect(facts(quiet).screen).toContain("Stretch");
  });
  it("runs a button rule and a start-up rule too", () => {
    const button = make([stretch({ when: { kind: "button" } })], ["clock", "dismiss-button"]);
    expect(facts(button).screen).toContain("Stretch");
    expect(facts(make([stretch({ when: { kind: "startup" } })])).screen).toContain("Stretch");
  });
  it("says why a rule can't run: it is off, wrong, or gone", () => {
    const off = make([stretch({ on: false })]);
    expect(planRuleRun(off, ruleId(off))).toEqual({ why: "This rule is off, so your bot won't do it yet." });
    const d = silentTv();
    const empty = { ...d, behavior: { rules: [{ ...d.behavior!.rules[0], do: [{ kind: "message" as const, text: "" }] }] } };
    expect(planRuleRun(empty, ruleId(d))).toEqual({ why: "Type the message to show." });
    expect(planRuleRun(d, "gone")).toEqual({ why: "That rule isn't in this design any more." });
  });
  it("kept as the script, it still has the rule in it", () => {
    const d = silentTv();
    const kept = simulateScript({ ...d, sim: scriptOfRun(run(d)) });
    expect(eventsOf(kept).map((e) => e.event.name)).toContain("beh.fire");
  });
});
