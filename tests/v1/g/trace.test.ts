/** What a real bot sends over USB, against what the simulation expects. */
import { describe, it, expect } from "vitest";
import { hydrationReminder } from "@/behavior/preset";
import { settingsFor } from "@/firmware/settings";
import type { Behavior, Rule } from "@/model/v1/behavior";
import type { SimEvent } from "@/model/v1/sim";
import { simulate } from "@/sim/engine";
import { compareTrace, eventsOf, formatTrace, nextStep, parseTrace } from "@/sim/trace";
import type { TraceEvent } from "@/sim/types";
import { designWith } from "../_kit/docs";

const button: Rule = { id: "hi", on: true, when: { kind: "button" }, do: [{ kind: "message", text: "Hi there" }] };
const behavior: Behavior = { quietHours: { from: "10:30", to: "11:30" }, rules: [hydrationReminder("water"), button] };
const script: SimEvent[] = [{ at: 0, type: "power-on" }, { at: 600, type: "button" }];
const run = (b = behavior, s = script, hours = 3.5) => {
  const doc = { ...designWith(["clock", "reminders", "alarm-sound", "dismiss-button"], "pod"), behavior: b };
  return simulate(settingsFor(doc, { timeZone: "UTC" }), b, s, { start: { day: 3, time: "08:55" }, until: hours * 3600_000 });
};
const t = run();
const right = (): TraceEvent[] => eventsOf(t).map((e) => structuredClone(e.event));
const change = (i: number, patch: Record<string, unknown>) => right().map((e, k) => (k === i ? ({ ...e, ...patch } as TraceEvent) : e));

describe("trace lines", () => {
  it("are written the way the firmware writes them, and read back the same", () => {
    const text = right().map(formatTrace).join("\n");
    expect(text.split("\n").slice(0, 4)).toEqual([
      '@evt boot {"rules":2}',
      '@evt beh.fire {"d":3,"t":"09:00","rule":"water"}',
      '@evt alert.start {"d":3,"t":"09:00","from":"rule","text":"Time to drink some water","sound":true}',
      '@evt alert.stop {"d":3,"t":"09:05"}',
    ]);
    expect(parseTrace(text)).toEqual(right());
  });
  it("are found in a whole log, with other lines, other events, time stamps and broken lines around them", () => {
    const log = ["Poiara 1.2 · body pod", "\u001b[0m12:01:22.120 -> @evt button {}\r", "@evt check.button {}", '@evt beh.fire {"rule":', "@evt beh.fire {}", '@evt alert.start {"from":"rule","text":"x"}', "@poi 1 ok {}", "Rule: x"].join("\n");
    expect(parseTrace(log)).toEqual([{ name: "button" }]);
    expect(parseTrace("")).toEqual([]);
  });
});

describe("comparing a bot with the simulation", () => {
  it("a matching trace matches, and says how much was compared", () => {
    expect(compareTrace(t, right())).toEqual({ kind: "match", matched: 8, total: 8, sawStart: true });
  });
  it("nothing to compare is not a match", () => {
    expect(compareTrace(t, []).kind).toBe("empty");
    expect(compareTrace(t, [], { live: true })).toMatchObject({ kind: "waiting", matched: 0, total: 8 });
  });
  it("names a different message, with both texts", () => {
    const r = compareTrace(t, change(2, { text: "Drink!" }));
    expect(r).toMatchObject({ kind: "differs", matched: 2 });
    expect(r.kind === "differs" && r.message).toBe('The message is different. The simulation shows "Time to drink some water"; your bot shows "Drink!".');
  });
  it("names an alert that was not dismissed", () => {
    const r = compareTrace(t, right().filter((_, i) => i !== 3));
    expect(r.kind === "differs" && r.message).toBe("In the simulation, the alert is dismissed (Wed 09:05). On your bot, rule 1 runs (Wed 10:00) instead.");
  });
  it("names a rule the bot ran in quiet hours", () => {
    const extra: TraceEvent = { name: "beh.fire", d: 3, t: "11:00", rule: "water" };
    const r = compareTrace(t, [...right().slice(0, 6), extra, ...right().slice(6)]);
    expect(r.kind === "differs" && r.message).toBe("Your bot ran rule 1 at 11:00 on Wed. The simulation skips it: quiet hours.");
  });
  it("names events in the wrong order, a wrong time, and a sound that should not be there", () => {
    const swapped = right();
    [swapped[1], swapped[2]] = [swapped[2], swapped[1]];
    expect(compareTrace(t, swapped)).toMatchObject({ kind: "differs", matched: 1 });
    const late = compareTrace(t, change(4, { t: "10:07" }));
    expect(late.kind === "differs" && late.message).toBe("Rule 1 runs at 10:00 on Wed in the simulation. Your bot ran it at 10:07 on Wed.");
    const silent = compareTrace(t, change(2, { sound: false }));
    expect(silent.kind === "differs" && silent.message).toBe("The alert has a sound in the simulation, and is silent on your bot.");
  });
  it("names a bot with other rules on it", () => {
    const old = compareTrace(t, change(0, { rules: 1 }));
    expect(old.kind === "differs" && old.message).toBe("Your bot has 1 rule and this design sends 2. Install the design again, then compare.");
    const unknown = compareTrace(t, change(1, { rule: "gone" }));
    expect(unknown.kind === "differs" && unknown.message).toContain("a rule that isn't in this design");
  });
  it("a log that ends early or goes on too long is a difference; a live bot just hasn't got there yet", () => {
    const early = compareTrace(t, right().slice(0, 4));
    expect(early.kind === "differs" && early.message).toBe("Your bot's log ends early. Next in the simulation: rule 1 runs (Wed 10:00).");
    expect(compareTrace(t, right().slice(0, 4), { live: true })).toMatchObject({ kind: "waiting", matched: 4, total: 8 });
    const long = [...right(), { name: "button" } as TraceEvent];
    const r = compareTrace(t, long);
    expect(r.kind === "differs" && r.message).toBe("Your bot did one more thing after the script ended: the button is pressed.");
    expect(compareTrace(t, long, { live: true }).kind).toBe("match");
  });
  it("a bot that was already running when the log began is compared from after its start", () => {
    expect(compareTrace(t, right().slice(1))).toEqual({ kind: "match", matched: 7, total: 7, sawStart: false });
  });
  it("a log that holds an older session as well is compared from its last start", () => {
    expect(compareTrace(t, [{ name: "boot", rules: 2 }, { name: "button" }, ...right()]).kind).toBe("match");
  });
  it("times are only compared when the bot sent them", () => {
    const bare = right().map((e) => {
      const copy = { ...e };
      delete copy.d;
      delete copy.t;
      return copy;
    });
    expect(compareTrace(t, bare).kind).toBe("match");
  });
});

describe("what to do on the bot next", () => {
  it("walks a person through the script, moving the bot's clock to just before each thing", () => {
    expect(nextStep(t, 0)).toEqual({ todo: ["Unplug the bot, then plug it back in."], clock: null });
    expect(nextStep(t, 1)).toEqual({ todo: [], clock: { d: 3, t: "08:59:55" } });
    expect(nextStep(t, 2)).toEqual({ todo: [], clock: null });
    expect(nextStep(t, 3)).toEqual({ todo: ["Press the button."], clock: { d: 3, t: "09:04:55" } });
    expect(nextStep(t, 4)).toEqual({ todo: [], clock: { d: 3, t: "09:59:55" } });
    expect(nextStep(t, 6)).toEqual({ todo: [], clock: { d: 3, t: "11:59:55" } });
    expect(nextStep(t, 8)).toBeNull();
  });
});
