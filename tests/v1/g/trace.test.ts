/** What a real bot sends over USB, against what the simulation expects. */
import { describe, it, expect } from "vitest";
import { hydrationReminder } from "@/behavior/preset";
import { settingsFor } from "@/firmware/settings";
import type { Behavior, Rule } from "@/model/v1/behavior";
import type { SimEvent } from "@/model/v1/sim";
import { simulate } from "@/sim/engine";
import { compareTrace, eventsOf, follow, formatTrace, parseTrace, type Session, type Step } from "@/sim/trace";
import type { Timeline, TraceEvent } from "@/sim/types";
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
      `@evt boot {"rules":2,"hash":"${t.rulesHash}"}`,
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

/** Does everything the guide asks for, as a person with a bot that behaves: the steps, in order. */
function walk(t: Timeline, session: Partial<Session> = {}): Step[] {
  const s: Session = { events: [], done: [], missed: [], ...session };
  const steps: Step[] = [];
  for (let i = 0; i < 200; i++) {
    const { step, result } = follow(t, s);
    if (!step) {
      expect(result.kind).toBe("match");
      return steps;
    }
    if (steps.at(-1)?.id !== step.id) steps.push(step);
    const events = eventsOf(t).map((e) => e.event).slice(eventsOf(t).length - (result.kind === "empty" ? 0 : result.total));
    if (step.confirm) s.done = [...s.done, step.id];
    else s.events = [...s.events, events[result.kind === "empty" ? 0 : result.matched]];
  }
  throw new Error("the guide never ends");
}
const brief = (steps: Step[]) => steps.map((s) => [s.clock?.t ?? "-", s.text]);

describe("what to do on the bot next", () => {
  it("walks a person through the script, with the bot's clock just before each thing, and through what quiet hours hold back", () => {
    expect(brief(walk(t))).toEqual([
      ["-", "Press the RST button on the bot's board."],
      ["08:59:55", "Rule 1 should run at 09:00. If nothing happens then, that is the first difference."],
      ["-", "Wait a moment for the next event."],
      ["09:04:55", "Press the button."],
      ["09:59:55", "Rule 1 should run at 10:00. If nothing happens then, that is the first difference."],
      ["-", "Wait a moment for the next event."],
      ["10:59:55", "Nothing should happen at 11:00: quiet hours hold rule 1 back."],
      ["11:59:55", "Rule 1 should run at 12:00. If nothing happens then, that is the first difference."],
      ["-", "Wait a moment for the next event."],
    ]);
  });
  it("never sets the clock inside a minute in which something has already gone off", () => {
    for (const [at, clock] of [[303, null], [330, null], [360, "09:01:00"], [364, "09:01:00"], [366, "09:01:01"], [900, "09:09:55"]] as const) {
      const press = walk(run(behavior, [script[0], { at, type: "button" }])).find((s) => s.text === "Press the button.")!;
      expect([at, press.clock?.t ?? null]).toEqual([at, clock]);
    }
  });
  it("asks when something the bot doesn't report is done, then sets the clock to just before what comes next", () => {
    const b: Behavior = { rules: [hydrationReminder("water")] };
    const reminder = walk(run(b, [script[0], { at: 60, type: "reminder-add", time: "09:30", text: "Call home" }], 0.7));
    expect(reminder.map((s) => [s.clock?.t ?? "-", s.confirm, s.text])).toEqual([
      ["-", null, "Press the RST button on the bot's board."],
      ["08:55:55", "done", 'Add a reminder on the bot\'s page for 09:30: "Call home".'],
      ["08:59:55", null, "Rule 1 should run at 09:00. If nothing happens then, that is the first difference."],
      ["-", null, "Wait a moment for the next event."],
      ["09:29:55", null, 'The reminder "Call home" should show at 09:30. If nothing happens then, that is the first difference.'],
    ]);
    const wifi = walk(run(b, [script[0], { at: 600, type: "wifi-off" }], 1.2));
    expect(brief(wifi).slice(3, 5)).toEqual([["09:04:55", "Turn the Wi-Fi off."], ["09:59:55", "Rule 1 should run at 10:00. If nothing happens then, that is the first difference."]]);
  });
  it("Wi-Fi goes off before a start that needs it off, and no clock is offered to a bot that has none in the simulation", () => {
    const off = walk(run(behavior, [{ at: 0, type: "wifi-off" }, script[0], { at: 600, type: "button" }], 0.5));
    expect(brief(off)).toEqual([["-", "Turn the Wi-Fi off."], ["-", "Press the RST button on the bot's board. Without Wi-Fi it takes about three minutes to start."], ["-", "Press the button."], ["-", "Wait a moment for the next event."], ["-", "Wait a moment for the next event."]]);
  });
  it("after a restart in the script the clock is set again: a restart ends the test clock", () => {
    const again = walk(run({ rules: [hydrationReminder("water")] }, [script[0], { at: 280, type: "power-off" }, { at: 290, type: "power-on" }], 0.2));
    expect(brief(again).slice(0, 3)).toEqual([["-", "Press the RST button on the bot's board."], ["-", "Press the RST button on the bot's board."], ["08:59:55", expect.stringContaining("Rule 1")]]);
  });
  it("a message that leaves by itself is waited for, and what this bot can't do is not asked", () => {
    const lunch: Behavior = { rules: [{ id: "l", on: true, when: { kind: "at", time: "09:00", days: [3] }, do: [{ kind: "message", text: "Lunch" }] }] };
    const doc = { ...designWith(["clock"], "pod"), behavior: lunch };
    const steps = walk(simulate(settingsFor(doc, { timeZone: "UTC" }), lunch, [script[0], { at: 330, type: "button" }], { start: { day: 3, time: "08:55" }, until: 600_000 }));
    expect(brief(steps).at(-1)).toEqual(["-", "Wait a minute: the message goes by itself."]);
    expect(steps.some((s) => s.text.startsWith("Press the button"))).toBe(false);
  });
});

describe("following a bot live", () => {
  const boot: TraceEvent = { name: "boot", rules: 2 };
  it("is no match until the minutes that quiet hours hold back have been sat through, also when they come last", () => {
    const late = run(behavior, script, 2.5);
    const all = eventsOf(late).map((e) => e.event);
    const open = follow(late, { events: all, done: [], missed: [] });
    expect(open).toMatchObject({ result: { kind: "waiting", matched: 6, total: 6 }, step: { confirm: "quiet" }, quiet: { checked: 0, total: 1 } });
    const fired = follow(late, { events: [...all, { name: "beh.fire", d: 3, t: "11:00", rule: "water" }], done: [], missed: [] });
    expect(fired.result).toMatchObject({ kind: "differs", message: "Your bot ran rule 1 at 11:00 on Wed. The simulation skips it: quiet hours." });
    expect(follow(late, { events: all, done: [open.step!.id], missed: [] })).toMatchObject({ result: { kind: "match" }, step: null, quiet: { checked: 1, total: 1 } });
  });
  it("the checks of quiet hours can be left out, and are then counted as not checked", () => {
    expect(follow(t, { events: right(), done: [], missed: [], noQuiet: true })).toMatchObject({ result: { kind: "match" }, step: null, quiet: { checked: 0, total: 1 } });
    // the bot went past one of them by itself: nobody watched it, so it is not counted
    expect(follow(t, { events: right(), done: [], missed: [] })).toMatchObject({ result: { kind: "match" }, quiet: { checked: 0, total: 1 } });
  });
  it("the start can be left out: the rest is compared, and a start that is seen after all counts again", () => {
    expect(follow(t, { events: [], done: [], missed: [0] })).toMatchObject({ result: { kind: "waiting", matched: 0, total: 7, sawStart: false }, step: { clock: { d: 3, t: "08:59:55" } } });
    expect(walk(t, { missed: [0] })).toHaveLength(8);
    expect(follow(t, { events: [boot], done: [], missed: [0] })).toMatchObject({ result: { kind: "waiting", matched: 1, total: 8, sawStart: true } });
  });
  it("a later start can be left out too, and what came before it stays", () => {
    const again = run(behavior, [script[0], { at: 400, type: "power-off" }, { at: 410, type: "power-on" }], 1.3);
    const all = eventsOf(again).map((e) => e.event);
    expect(all.map((e) => e.name)).toEqual(["boot", "beh.fire", "alert.start", "boot", "beh.fire", "alert.start"]);
    const stuck = follow(again, { events: all.slice(0, 3), done: [], missed: [] });
    expect(stuck.step).toMatchObject({ start: 1 });
    const past = follow(again, { events: all.slice(0, 3), done: [], missed: [1] });
    expect(past).toMatchObject({ result: { kind: "waiting", matched: 3, total: 5 }, step: { clock: { t: "09:59:55" } } });
    expect(follow(again, { events: [...all.slice(0, 3), ...all.slice(4)], done: [], missed: [1] }).result.kind).toBe("match");
  });
});
