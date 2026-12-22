/** "Matches" is only said of what was compared: the rules, and the times. */
import { describe, expect, it } from "vitest";
import type { Rule } from "@/model/v1/behavior";
import { planRuleRun, runTimeline, type RuleRun } from "@/sim/ruleRun";
import { compareTrace, eventRows, eventsOf } from "@/sim/trace";
import type { TraceEvent } from "@/sim/types";
import { designWith } from "../../v1/_kit/docs";
import { ruleId, silentTv } from "../preview/_doc";

const d = silentTv();
const t = runTimeline(d, planRuleRun(d, ruleId(d)) as RuleRun);
const sent = (): TraceEvent[] => eventsOf(t).map((e) => ({ ...e.event }));
const bare = (e: TraceEvent): TraceEvent => {
  const copy = { ...e };
  delete copy.d;
  delete copy.t;
  return copy;
};
const patch = (name: TraceEvent["name"], p: Record<string, unknown>) => sent().map((e) => (e.name === name ? ({ ...e, ...p } as TraceEvent) : e));
const statuses = (s: TraceEvent[], opts = {}) => eventRows(t, s, opts).map((r) => r.status);

it("the run is a start, the rule, its message, and the message going by itself", () => {
  expect(sent().map((e) => e.name)).toEqual(["boot", "beh.fire", "alert.start", "alert.stop"]);
});

describe("a bot with other rules", () => {
  it("asked for them: no event is called a match", () => {
    expect(statuses(sent(), { live: true, rules: "00000000" })).toEqual(Array(4).fill("skipped"));
    expect(statuses([], { live: true, rules: null })).toEqual(Array(4).fill("skipped"));
    expect(statuses(sent(), { live: true, rules: t.rulesHash })).toEqual(Array(4).fill("match"));
  });
  it("said at its start: that differs, and the rest is not compared", () => {
    const rows = eventRows(t, patch("boot", { hash: "00000000" }));
    expect(rows.map((r) => r.status)).toEqual(["differs", "skipped", "skipped", "skipped"]);
    expect(rows[0].why).toContain("other rules or quiet hours");
    expect(statuses(patch("boot", { hash: undefined, rules: 5 }))).toEqual(["differs", "skipped", "skipped", "skipped"]);
  });
  it("nothing it did beyond the script is held against it", () => {
    expect(statuses([...sent(), { name: "button" }], { live: true, rules: "00000000" })).toHaveLength(4);
  });
});

describe("a start without the code of the rules", () => {
  const old = patch("boot", { hash: undefined });
  it("is not compared, and says why", () => {
    const rows = eventRows(t, old);
    expect(rows.map((r) => r.status)).toEqual(["skipped", "match", "match", "match"]);
    expect(rows[0].why).toContain("doesn't say which rules it has");
  });
  it("is a match once the bot was asked for them", () => {
    expect(statuses(old, { live: true, rules: t.rulesHash })[0]).toBe("match");
  });
});

describe("times", () => {
  it("that the bot didn't send are not compared, and the row says so", () => {
    const rows = eventRows(t, sent().map(bare));
    expect(rows.slice(1).map((r) => [r.status, r.time])).toEqual(Array(3).fill(["match", "not compared"]));
    expect(eventRows(t, sent()).every((r) => r.time === undefined)).toBe(true);
  });
  it("of an alert are compared when the bot sends them", () => {
    const late = eventRows(t, patch("alert.start", { t: "15:07" }));
    expect(late[2]).toMatchObject({ status: "differs", why: 'In the simulation, a message shows: "Stretch" (Mon 15:00). On your bot, it was at 15:07 on Mon.' });
    expect(statuses(patch("alert.stop", { t: "15:09" }))).toEqual(["match", "match", "match", "differs"]);
    expect(compareTrace(t, patch("alert.stop", { t: "15:09" }))).toMatchObject({ kind: "differs", matched: 3 });
  });
  it("that a person sets are not compared: they press when they press", () => {
    const button: Rule = { id: "hi", on: true, when: { kind: "button" }, do: [{ kind: "message", text: "Hi" }] };
    const doc = { ...designWith(["clock", "dismiss-button"], "pod"), behavior: { rules: [button] } };
    const run = runTimeline(doc, planRuleRun(doc, "hi") as RuleRun);
    const later = eventsOf(run).map(({ event }) => (event.t ? ({ ...event, t: "11:11" } as TraceEvent) : event));
    const rows = eventRows(run, later);
    expect(rows.map((r) => r.status)).toEqual(rows.map(() => "match"));
    expect(rows.slice(1).every((r) => r.time === "not compared")).toBe(true);
    expect(rows.length).toBeGreaterThan(3);
  });
});
