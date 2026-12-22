/** Simulated against real, event by event, and what a simulation can't tell. */
import { describe, expect, it } from "vitest";
import { planRuleRun, runTimeline, type RuleRun } from "@/sim/ruleRun";
import { eventRows, eventsOf, notChecked } from "@/sim/trace";
import type { TraceEvent } from "@/sim/types";
import { make, ruleId, silentTv, stretch } from "./_doc";

const d = silentTv();
const t = runTimeline(d, planRuleRun(d, ruleId(d)) as RuleRun);
const sent = (): TraceEvent[] => eventsOf(t).map((e) => ({ ...e.event }));
const statuses = (s: TraceEvent[], live = false) => eventRows(t, s, { live }).map((r) => r.status);

describe("event by event", () => {
  it("the same events all match", () => {
    expect(new Set(statuses(sent()))).toEqual(new Set(["match"]));
    expect(eventRows(t, sent())[1]).toMatchObject({ text: "Rule 1 runs", when: "Mon 15:00" });
  });
  it("a different message differs, and what follows is still compared", () => {
    const s = sent().map((e) => (e.name === "alert.start" ? { ...e, text: "Sit" } : e));
    const rows = eventRows(t, s);
    const at = rows.findIndex((r) => r.status === "differs");
    expect(rows[at].why).toContain('"Sit"');
    expect(rows.slice(at + 1).every((r) => r.status === "match")).toBe(true);
  });
  it("once the order is lost, the rest is not called a match", () => {
    const s = sent();
    s.splice(1, 1);
    expect(statuses(s).slice(0, 3)).toEqual(["match", "differs", "skipped"]);
  });
  it("what a log lacks differs; what a connected bot has yet to do is waited for", () => {
    expect(statuses(sent().slice(0, 1)).slice(0, 2)).toEqual(["match", "differs"]);
    expect(statuses(sent().slice(0, 1), true).slice(0, 2)).toEqual(["match", "waiting"]);
  });
  it("one thing too many is listed as different", () => {
    expect(eventRows(t, [...sent(), { name: "button" }]).at(-1)).toMatchObject({ status: "differs", text: "The button is pressed" });
  });
  it("nothing sent gives no rows", () => expect(eventRows(t, [])).toEqual([]));
});

it("names what the simulator can't check, for the parts this bot has", () => {
  expect(notChecked(t.kit)).toEqual(["Screen brightness", "Wi-Fi reception"]);
  const loud = make([stretch()], ["clock", "nod", "alarm-sound"], "rounded-cube");
  expect(notChecked(runTimeline(loud, planRuleRun(loud, ruleId(loud)) as RuleRun).kit)).toEqual(["Loudness", "Motion strength", "Screen brightness", "Wi-Fi reception"]);
});
