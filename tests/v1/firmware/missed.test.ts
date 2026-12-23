/** What the bot's loop did not see: a minute lost to a slow answer from the internet, the hour that summer time skips, a recording. */
import { it, expect } from "vitest";
import type { Action, Behavior, Rule } from "@/model/v1/behavior";
import { describeHost } from "../_kit/hostCpp";
import { bot, mod } from "../g/moduleHost";

const say = (text: string): Action => ({ kind: "message", text });
const at = (id: string, time: string, days: number[] = [0, 1, 2, 3, 4, 5, 6]): Rule => ({ id, on: true, when: { kind: "at", time, days }, do: [say(id)] });
const every = (id: string, everyMin: number, from: string, to: string): Rule => ({ id, on: true, when: { kind: "every", everyMin, from, to, days: [0, 1, 2, 3, 4, 5, 6] }, do: [say(id)] });
const rules = (...r: Rule[]): Behavior => ({ rules: r });
const fired = (out: string[]) => [...out.join("\n").matchAll(/beh\.fire \{[^}]*"rule":"([^"]+)"/g)].map((m) => m[1]);
const reminded = (out: string[]) => [...out.join("\n").matchAll(/log "Reminder: ([^"]+)"/g)].map((m) => m[1]);

describeHost(mod, "a loop that was busy when the minute passed", () => {
  it("runs the rule, and shows the reminder, a little late", () => {
    const out = bot(rules(at("lunch", "09:00"), every("water", 60, "08:01", "18:00"))).run("run:3:8:58:50", "boot", "loop", "add:09:00:Call home", "later:130000", "wait:5000");
    expect(fired(out)).toEqual(["lunch", "water"]);
    expect(reminded(out)).toEqual(["Call home"]);
  });
  it("over midnight too, and only once", () => {
    const b = bot(rules(at("late", "23:59", [3]), at("early", "00:00", [4])));
    const out = b.run("clock:3:23:58:100", "boot", "loop", "daily:23:59:Lock the door", "clock:4:0:1:101", "loop", "wait:5000", "clock:4:0:2:101", "loop");
    expect(fired(out)).toEqual(["late", "early"]);
    expect(reminded(out)).toEqual(["Lock the door"]);
    expect(fired(b.run("clock:4:0:2:101", "boot", "loop"))).toEqual([]);
  });
  it("does not lose the second of two reminders it missed", () => {
    expect(reminded(bot(undefined).run("clock:3:8:58", "boot", "loop", "add:08:59:One", "add:09:00:Two", "clock:3:9:1", "wait:4000"))).toEqual(["One", "Two"]);
  });
});

describeHost(mod, "summer time", () => {
  const b = () => bot(rules(at("night", "02:30"), every("half", 30, "00:05", "23:59")));
  it("the hour that is skipped in spring: what was set for a time in it comes at its end, an interval just goes on", () => {
    const out = b().run("clock:0:1:59", "boot", "loop", "add:02:15:Medicine", "clock:0:3:0", "loop", "wait:3000", "clock:0:3:5", "loop");
    expect(fired(out)).toEqual(["night", "half"]);
    expect(fired(out.slice(0, 7))).toEqual(["night"]);
    expect(reminded(out)).toEqual(["Medicine"]);
  });
  it("the hour that comes twice in autumn: a set time and a daily reminder come once", () => {
    const out = bot(rules(at("night", "01:30"))).run("clock:0:1:29", "boot", "daily:01:30:Pill", "clock:0:1:30", "wait:3000", "clock:0:1:59", "loop", "clock:0:1:0", "loop", "clock:0:1:30", "wait:3000");
    expect(fired(out)).toEqual(["night"]);
    expect(reminded(out)).toEqual(["Pill"]);
  });
});

describeHost(mod, "a clock that is set, or set again", () => {
  it("does not go back over the time before", () => {
    expect(fired(bot(rules(at("lunch", "09:00"))).run("noclock", "boot", "loop", "clock:3:9:5", "loop"))).toEqual([]);
    expect(fired(bot(rules(at("lunch", "09:00"))).run("clock:3:7:0", "boot", "loop", "clock:3:10:0", "loop"))).toEqual([]);
  });
  it("nor when the test clock is moved, or another time zone is picked", () => {
    const test = bot(rules(at("lunch", "09:00"))).run("noclock", "boot", 'cmd:sim.time {"d":3,"t":"08:30"}', "loop", 'cmd:sim.time {"d":3,"t":"09:30"}', "loop", 'cmd:sim.time {"off":true}', "loop");
    expect(fired(test)).toEqual([]);
    expect(fired(bot(rules(at("lunch", "09:00"))).run("clock:3:8:30", "boot", "loop", "zone", "clock:3:9:30", "loop"))).toEqual([]);
  });
});

describeHost(mod, "while someone is talking to the bot", () => {
  it("a reminder and a rule wait until the recording is over", () => {
    const out = bot(rules(at("lunch", "09:00"))).run("run:3:8:59:55", "boot", "loop", "add:09:00:Call home", "listen:1", "wait:8000", "listen:0", "wait:3000");
    expect(fired(out.slice(0, 6))).toEqual([]);
    expect(reminded(out.slice(0, 6))).toEqual([]);
    expect(fired(out)).toEqual(["lunch"]);
    expect(reminded(out)).toEqual(["Call home"]);
  });
});

describeHost(mod, "reminders", () => {
  it("two for the same minute take turns on the screen: the second does not wipe the first", () => {
    const out = bot(undefined).run("clock:3:9:9", "boot", "add:09:10:One", "add:09:10:Two", "clock:3:9:10", "wait:3000", "look", "wait:4000", "look", "press", "look");
    expect(out[6]).toContain("Reminder/One/");
    expect(out[8]).toContain("Reminder/Two/");
    expect(out[10]).toMatch(/^nothing/);
  });
  it("a list that was cut short by a power cut gives the whole reminders in it, and no empty ones", () => {
    const b = bot(undefined);
    b.run("clock:3:8:0", "boot", "add:09:00:One", "add:09:01:Two");
    // The count was stored, the list was not.
    expect(bot(undefined).run("nvs:rem.n=3", "clock:3:8:0", "boot", "reminders")[3]).toBe("stored 3");
    expect(b.run("nvs:rem.n=9", "boot", "reminders")[2]).toBe("One; Two; stored 9");
  });
  it("a text that is too long is cut between letters, not inside one", () => {
    const out = bot(undefined).run("boot", `add:09:00:${"中".repeat(20)}`, "reminders");
    expect(out[2].startsWith(`${"中".repeat(15)};`)).toBe(true);
  });
});

