/** The simulator's engine: what the bot does, on a virtual clock. */
import { describe, it, expect } from "vitest";
import { readFileSync, readdirSync } from "node:fs";
import { hydrationReminder } from "@/behavior/preset";
import { rulesFiring, type FiredState, type FiringMoment } from "@/behavior/eval";
import { settingsFor } from "@/firmware/settings";
import type { Action, Behavior, Rule } from "@/model/v1/behavior";
import type { SimEvent } from "@/model/v1/sim";
import type { FeatureId, StyleId } from "@/model/ids";
import { BOOT_MS, clockAt, nodDegAt, REJOIN_MS, ringingAt, simulate, stateAt, viewAt } from "@/sim/engine";
import type { Timeline } from "@/sim/types";
import { designWith } from "../_kit/docs";
import vectors from "./vectors.json";

const POD: FeatureId[] = ["clock", "reminders", "alarm-sound", "dismiss-button"];
const NODDER: FeatureId[] = [...POD, "face", "nod"];
const VOICE: FeatureId[] = ["clock", "reminders", "alarm-sound", "dismiss-button", "speech", "voice"];
const HOUR = 3600;
const ON: SimEvent = { at: 0, type: "power-on" };
type Opts = { features?: FeatureId[]; style?: StyleId; start?: { day: number; time: string }; hours?: number };
function run(behavior: Behavior | undefined, script: SimEvent[], o: Opts = {}): Timeline {
  const doc = { ...designWith(o.features ?? POD, o.style ?? "pod"), behavior };
  return simulate(settingsFor(doc, { timeZone: "UTC" }), behavior, script, { start: o.start ?? { day: 3, time: "08:55" }, until: (o.hours ?? 1) * HOUR * 1000 });
}
/** "Wed 09:00:00 text", for what is in the log. */
const log = (t: Timeline) => t.entries.map((e) => `${clockAt(t, e.ms).stamp} ${e.text}`);
const trace = (t: Timeline) => t.entries.flatMap((e) => (e.trace ? [e.trace] : []));
const fired = (t: Timeline) => trace(t).flatMap((e) => (e.name === "beh.fire" ? [`${e.d} ${e.t}`] : []));
const say = (text: string): Action => ({ kind: "message", text });
const ALARM: Action = { kind: "sound", sound: "alarm" };
const CHIME: Action = { kind: "sound", sound: "chime" };
const rule = (id: string, when: Rule["when"], ...does: Action[]): Rule => ({ id, on: true, when, do: does });
const water: Behavior = { rules: [hydrationReminder("water")] };
const fx = (t: Timeline) => t.entries.flatMap((e) => (e.fx ? [e.fx] : []));

describe("the virtual clock", () => {
  it("the same settings, rules and script always give the same timeline", () => {
    const script: SimEvent[] = [ON, { at: 400, type: "button" }, { at: 900, type: "wifi-off" }, { at: 1000, type: "reminder-add", time: "10:30", text: "Call home" }];
    expect(run(water, script, { hours: 30 })).toEqual(run(water, script, { hours: 30 }));
  });
  it("the engine reads no clock and sets no timers", () => {
    for (const f of readdirSync("src/sim")) expect(readFileSync(`src/sim/${f}`, "utf8"), f).not.toMatch(/Date\.now|new Date|performance\.|setTimeout|setInterval|Math\.random/);
  });
  it("starts at the chosen day and time and runs over midnight and the end of the week", () => {
    const t = run(undefined, [ON], { start: { day: 6, time: "23:59" } });
    expect(clockAt(t, 0)).toMatchObject({ weekday: 6, time: "23:59", stamp: "Sat 23:59:00" });
    expect(clockAt(t, 60_000)).toMatchObject({ weekday: 0, time: "00:00", stamp: "Sun 00:00:00" });
  });
  it("takes a script in any order", () => {
    const script: SimEvent[] = [{ at: 10, type: "button" }, ON, { at: 20, type: "power-off" }];
    expect(run(undefined, script).entries).toEqual(run(undefined, [script[1], script[0], script[2]]).entries);
  });
  it("running on for longer never changes what already happened", () => {
    const short = run(water, [ON], { hours: 2 });
    expect(run(water, [ON], { hours: 40 }).entries.slice(0, short.entries.length)).toEqual(short.entries);
  });
});

describe("starting up", () => {
  it("greets, joins Wi-Fi, says it started, then sets its clock", () => {
    const t = run(undefined, [ON]);
    expect(viewAt(t, 0)).toEqual({ kind: "status", text: "Hello! Poiara is waking up..." });
    expect(fx(t)).toEqual(["beeps"]);
    expect(trace(t)).toEqual([{ name: "boot", rules: 0 }]);
    expect(stateAt(t, 2999).power).toBe("starting");
    expect(viewAt(t, 4000)).toMatchObject({ kind: "status", text: expect.stringContaining("Connected!") });
    expect(viewAt(t, 20_000)).toEqual({ kind: "home", face: false, happy: false, clock: "08:55", note: "" });
  });
  it("a startup rule replaces the default greeting, and runs once per start", () => {
    const b: Behavior = { rules: [rule("s", { kind: "startup" }, say("Good morning"), CHIME)] };
    const t = run(b, [ON, { at: 60, type: "power-off" }, { at: 70, type: "power-on" }]);
    expect(trace(t).map((e) => e.name)).toEqual(["boot", "beh.fire", "alert.start", "boot", "beh.fire", "alert.start"]);
    expect(fx(t)).toEqual(["beeps", "beeps"]); // the rule's own chime, on a buzzer, and not the greeting as well
    expect(trace(t)[2]).toEqual({ name: "alert.start", from: "rule", text: "Good morning", sound: false });
    expect(log(t).join("\n")).toContain("replaces the usual greeting");
  });
  it("a bot with a speaker chimes; a nodding body nods hello once the loop runs", () => {
    expect(fx(run(undefined, [ON], { features: ["clock", "speech"] }))).toEqual(["chime"]);
    const t = run(undefined, [ON], { features: NODDER, style: "rounded-cube" });
    expect(fx(t)).toEqual(["beeps", "nod"]);
    expect([3000, 3300, 3600, 3900, 4200].map((ms) => nodDegAt(t, ms))).toEqual([0, -20, 20, 0, 0]);
  });
  it("without Wi-Fi it runs all the same, says so on its screen, and runs no timed rule while its clock is not set", () => {
    const t = run(water, [{ at: 0, type: "wifi-off" }, ON], { hours: 9 });
    expect(stateAt(t, BOOT_MS).power).toBe("on");
    expect(viewAt(t, 60_000)).toEqual({ kind: "home", face: false, happy: false, clock: "syncing time...", note: "No Wi-Fi, retrying" });
    expect(viewAt(t, 8_000)).toMatchObject({ note: "time not set" }); // the two lines take turns
    expect(fired(t)).toEqual([]);
    expect(log(t)).toContain("Wed 09:01:00 Rule 1 did not run at 09:00: the clock wasn't set.");
  });
  it("Wi-Fi that comes back after an offline start is joined without a restart, and the clock is set then", () => {
    const t = run(water, [{ at: 0, type: "wifi-off" }, ON, { at: 600, type: "wifi-on" }], { hours: 2.2 });
    expect(fired(t)).toEqual(["3 10:00", "3 11:00"]);
    expect(viewAt(t, 600_000 + REJOIN_MS + 1000)).toMatchObject({ kind: "status", text: expect.stringContaining("Connected!") });
  });
  it("a router that is away for a while does not stop the rules, and the address does not fill the screen again", () => {
    const t = run(water, [ON, { at: 600, type: "wifi-off" }, { at: 650, type: "button" }, { at: 4000, type: "wifi-on" }, { at: 4010, type: "button" }], { hours: 2.2 });
    expect(fired(t)).toEqual(["3 09:00", "3 10:00", "3 11:00"]);
    expect(viewAt(t, 700_000)).toMatchObject({ kind: "home", note: "No Wi-Fi, retrying" });
    expect(viewAt(t, 4_000_000 + REJOIN_MS + 1000)).toMatchObject({ kind: "home", note: "" });
  });
});

describe("the hydration reminder", () => {
  it("fires on the hour from 09:00 to 17:00 on a Wednesday, and not on a Saturday", () => {
    expect(fired(run(water, [ON], { hours: 12 }))).toEqual([9, 10, 11, 12, 13, 14, 15, 16, 17].map((h) => `3 ${String(h).padStart(2, "0")}:00`));
    expect(fired(run(water, [ON], { hours: 12, start: { day: 6, time: "08:55" } }))).toEqual([]);
  });
  it("shows its message until the button is pressed; the alarm stops after a minute", () => {
    const t = run(water, [ON, { at: 600, type: "button", ms: 100 }]);
    const nine = 300_000;
    expect(viewAt(t, nine + 30_000)).toEqual({ kind: "alert", title: "", text: "Time to drink some water", face: false });
    expect(ringingAt(t, nine + 59_000)).toBe(true);
    expect(ringingAt(t, nine + 61_000)).toBe(false);
    expect(viewAt(t, nine + 120_000).kind).toBe("alert");
    expect(viewAt(t, 601_000).kind).toBe("home");
    expect(trace(t)).toEqual([
      { name: "boot", rules: 1, hash: t.rulesHash },
      { name: "beh.fire", d: 3, t: "09:00", rule: "water" },
      { name: "alert.start", d: 3, t: "09:00", from: "rule", text: "Time to drink some water", sound: true },
      { name: "alert.stop", d: 3, t: "09:05" },
    ]);
  });
  it("a scripted day: the log lists every firing, the ones quiet hours skipped, and the dismissal", () => {
    const b: Behavior = { quietHours: { from: "12:00", to: "14:00" }, rules: [hydrationReminder("water")] };
    const t = run(b, [ON, { at: 600, type: "button", ms: 100 }], { hours: 6 });
    expect(log(t)).toEqual([
      "Wed 08:55:00 Power on. The bot starts.",
      "Wed 08:55:00 It greets with two beeps.",
      "Wed 08:55:03 The bot is on Wi-Fi and running, with 1 rule.",
      "Wed 08:55:05 The clock is set.",
      'Wed 09:00:00 Rule 1 runs: show "Time to drink some water" and sound the alarm.',
      'Wed 09:00:00 The screen shows "Time to drink some water" and the alarm sounds.',
      "Wed 09:01:00 The alarm stops after a minute. The message stays until the button is pressed.",
      "Wed 09:05:00 Button pressed: the alert is dismissed.",
      'Wed 10:00:00 Rule 1 runs: show "Time to drink some water" and sound the alarm.',
      'Wed 10:00:00 The screen shows "Time to drink some water" and the alarm sounds.',
      "Wed 10:01:00 The alarm stops after a minute. The message stays until the button is pressed.",
      'Wed 11:00:00 Rule 1 runs: show "Time to drink some water" and sound the alarm.',
      'Wed 11:00:00 The screen shows "Time to drink some water" and the alarm sounds.',
      "Wed 11:01:00 The alarm stops after a minute. The message stays until the button is pressed.",
      "Wed 12:00:00 Rule 1 is skipped: quiet hours.",
      "Wed 13:00:00 Rule 1 is skipped: quiet hours.",
      'Wed 14:00:00 Rule 1 runs: show "Time to drink some water" and sound the alarm.',
      'Wed 14:00:00 The screen shows "Time to drink some water" and the alarm sounds.',
      "Wed 14:01:00 The alarm stops after a minute. The message stays until the button is pressed.",
    ]);
    expect(t.entries.filter((e) => e.skipped).map((e) => e.skipped)).toEqual([{ ruleId: "water", weekday: 3, time: "12:00" }, { ruleId: "water", weekday: 3, time: "13:00" }]);
  });
  it("keeps running when Wi-Fi is lost after the clock was set", () => {
    const t = run(water, [ON, { at: 60, type: "wifi-off" }], { hours: 3 });
    expect(fired(t)).toEqual(["3 09:00", "3 10:00", "3 11:00"]);
    expect(viewAt(t, 120_000)).toMatchObject({ clock: "08:57" });
  });
  it("does not run twice when the bot restarts in the same minute, and does not catch up a missed time", () => {
    const again = run(water, [ON, { at: 305, type: "power-off" }, { at: 310, type: "power-on" }]);
    expect(fired(again)).toEqual(["3 09:00"]);
    const missed = run(water, [ON, { at: 200, type: "power-off" }, { at: 400, type: "power-on" }], { hours: 1.2 });
    expect(fired(missed)).toEqual(["3 10:00"]);
    expect(log(missed)).toContain("Wed 09:01:00 Rule 1 did not run at 09:00: the bot was off.");
  });
  it("a bot that starts inside the minute still runs the rule once its clock is set", () => {
    expect(fired(run(water, [{ at: 310, type: "power-on" }], { hours: 0.5 }))).toEqual(["3 09:00"]);
  });
});

describe("the button", () => {
  it("beeps and gestures by default: a nod with a neck, a smile on a Pod", () => {
    const nods = run(undefined, [ON, { at: 60, type: "button" }], { features: NODDER, style: "rounded-cube" });
    expect(fx(nods).slice(-2)).toEqual(["beep", "nod"]);
    const pod = run(undefined, [ON, { at: 60, type: "button" }], { features: [...POD, "face"] });
    expect(fx(pod).slice(-2)).toEqual(["beep", "smile"]);
    expect(viewAt(pod, 60_500)).toMatchObject({ kind: "home", face: true, happy: true });
    expect(viewAt(pod, 62_000)).toMatchObject({ happy: false });
    expect(trace(pod).at(-1)).toEqual({ name: "button", d: 3, t: "08:56" });
  });
  it("a button rule replaces the default; a press that dismisses an alert runs no button rule", () => {
    const t = run({ rules: [rule("b", { kind: "button" }, say("Hi there"))] }, [ON, { at: 60, type: "button" }, { at: 70, type: "button" }, { at: 80, type: "button" }]);
    expect(trace(t).slice(1).map((e) => e.name)).toEqual(["button", "beh.fire", "alert.start", "alert.stop", "button", "beh.fire", "alert.start"]);
  });
  it("dismisses in quiet hours too", () => {
    const t = run({ quietHours: { from: "09:01", to: "12:00" }, rules: [hydrationReminder("water")] }, [ON, { at: 600, type: "button" }]);
    expect(trace(t).at(-1)).toEqual({ name: "alert.stop", d: 3, t: "09:05" });
  });
  it("held for 0.4 s or longer it talks only with voice on; without voice it is a press", () => {
    const press = run(undefined, [ON, { at: 60, type: "button", ms: 900 }]);
    expect(trace(press).at(-1)!.name).toBe("button");
    const talk = run(undefined, [ON, { at: 60, type: "button", ms: 900 }], { features: VOICE });
    expect(trace(talk).map((e) => e.name)).toEqual(["boot"]);
    expect(viewAt(talk, 60_600)).toEqual({ kind: "status", text: "Listening..." });
    expect(talk.entries.at(-1)).toMatchObject({ simulatedReply: true, speech: "It's 8:56 AM." });
    const short = run(undefined, [ON, { at: 60, type: "voice-hold", ms: 399 }], { features: VOICE });
    expect(trace(short).at(-1)!.name).toBe("button");
  });
  it("talking needs Wi-Fi, and does not dismiss an alert", () => {
    const offline = run(undefined, [ON, { at: 60, type: "wifi-off" }, { at: 70, type: "voice-hold" }], { features: VOICE });
    expect(offline.entries.at(-1)!.text).toContain("Voice needs Wi-Fi and an install from Poiara.");
    const cut = run(undefined, [ON, { at: 70, type: "voice-hold" }, { at: 72, type: "wifi-off" }], { features: VOICE });
    expect(cut.entries.at(-1)!.text).toContain("I couldn't reach Poiara. Check the Wi-Fi.");
    const alert = run(water, [ON, { at: 310, type: "voice-hold" }], { features: VOICE });
    expect(trace(alert).map((e) => e.name)).toEqual(["boot", "beh.fire", "alert.start"]);
    expect(viewAt(alert, 330_000).kind).toBe("alert");
  });
  it("does nothing on a bot that is off or has no button, and the log says so", () => {
    expect(run(undefined, [ON, { at: 5, type: "power-off" }, { at: 6, type: "button" }]).entries.at(-1)!.text).toBe("Button pressed: nothing happens, the bot is off.");
    expect(run(undefined, [ON, { at: 6, type: "button" }], { features: ["clock"] }).entries.at(-1)!.text).toBe("Button pressed: nothing happens, this bot has no button.");
  });
  it("without a button, a rule's message leaves the screen by itself after a minute", () => {
    const t = run({ rules: [rule("l", { kind: "at", time: "09:00", days: [3] }, say("Lunch"))] }, [ON], { features: ["clock"] });
    expect(trace(t).at(-1)).toEqual({ name: "alert.stop", d: 3, t: "09:01" });
  });
});

describe("reminders added on the bot", () => {
  const add = (at: number, time: string, text: string): SimEvent => ({ at, type: "reminder-add", time, text });
  it("shows the reminder, gestures, and is used up; the reminder's rules join it", () => {
    const b: Behavior = { rules: [rule("r", { kind: "reminder" }, say("You can do it"), { kind: "happy" })] };
    const t = run(b, [ON, add(60, "09:10", "Call home")], { hours: 48 });
    expect(trace(t).slice(1)).toEqual([
      { name: "alert.start", d: 3, t: "09:10", from: "reminder", text: "Call home", sound: true },
      { name: "beh.fire", d: 3, t: "09:10", rule: "r" },
    ]);
    expect(viewAt(t, 901_000)).toEqual({ kind: "alert", title: "Reminder", text: "Call home", face: true });
    expect(viewAt(t, 905_000)).toMatchObject({ text: "You can do it" });
  });
  it("in quiet hours it shows its text without sound or motion", () => {
    const t = run({ quietHours: { from: "09:00", to: "10:00" }, rules: [rule("r", { kind: "reminder" }, { kind: "nod" }, { kind: "happy" })] }, [ON, add(60, "09:10", "Shh")], { features: NODDER, style: "rounded-cube" });
    expect(trace(t)[1]).toMatchObject({ name: "alert.start", sound: false });
    expect(ringingAt(t, 905_000)).toBe(false);
    expect(fx(t)).toEqual(["beeps", "nod", "smile"]); // no second nod: only the expression is left
  });
  it("speaks through the speaker, as a caption", () => {
    const t = run(undefined, [ON, add(60, "09:10", "Call home")], { features: ["clock", "reminders", "alarm-sound", "dismiss-button", "speech"] });
    expect(t.entries.find((e) => e.speech)).toMatchObject({ speech: "Call home", simulatedReply: true });
  });
  it("two in the same minute come one after the other", () => {
    const t = run(undefined, [ON, add(60, "09:10", "One"), add(61, "09:10", "Two")]);
    expect(trace(t).slice(1).map((e) => (e.name === "alert.start" ? e.text : e.name))).toEqual(["One", "Two"]);
    expect(viewAt(t, 902_000)).toMatchObject({ text: "Two" });
  });
  it("one added for the current minute goes off at once", () => {
    const t = run(undefined, [ON, add(330, "09:00", "Now")]);
    expect(t.entries.find((e) => e.trace?.name === "alert.start")!.ms).toBe(331_000);
  });
  it("cannot be added without the reminders feature, or while the bot's page can't be reached", () => {
    expect(run(undefined, [ON, add(60, "09:10", "x")], { features: ["clock"] }).entries.at(-1)!.text).toContain("this bot doesn't have reminders");
    expect(run(undefined, [ON, { at: 50, type: "wifi-off" }, add(60, "09:10", "x")]).entries.at(-1)!.text).toContain("needs Wi-Fi");
  });
});

describe("alarms and quiet hours", () => {
  it("an alarm that is sounding when quiet hours start goes silent; the message stays", () => {
    const t = run({ quietHours: { from: "09:00", to: "10:00" }, rules: [rule("a", { kind: "at", time: "08:59", days: [3] }, say("Bed time"), ALARM)] }, [ON], { start: { day: 3, time: "08:58" } });
    // 08:59:00 to 09:00:00 is exactly a minute, so it had stopped by itself; one that starts late is cut short
    const late = run({ quietHours: { from: "09:00", to: "10:00" }, rules: [rule("a", { kind: "at", time: "08:59", days: [3] }, say("Bed time"), ALARM)] }, [{ at: 80, type: "power-on" }], { start: { day: 3, time: "08:58" } });
    expect(ringingAt(t, 90_000)).toBe(true);
    expect(ringingAt(late, 119_000)).toBe(true);
    expect(ringingAt(late, 121_000)).toBe(false);
    expect(viewAt(late, 121_000).kind).toBe("alert");
    expect(log(late)).toContain("Wed 09:00:00 Quiet hours start: the alarm goes silent. The message stays.");
  });
  it("an alarm asked for with the button sounds in quiet hours too", () => {
    const t = run({ quietHours: { from: "08:00", to: "10:00" }, rules: [rule("b", { kind: "button" }, ALARM)] }, [ON, { at: 60, type: "button" }]);
    expect(ringingAt(t, 61_000)).toBe(true);
    expect(viewAt(t, 61_000)).toEqual({ kind: "alert", title: "Alarm", text: "Press the button to stop", face: false });
  });
});

describe("a rule that runs while an old reminder is still on the screen", () => {
  const add: SimEvent = { at: 60, type: "reminder-add", time: "08:57", text: "Call home" };
  const nine = 300_000;
  it("its alarm rings for its own minute, and the log says what the screen shows", () => {
    const t = run(water, [ON, add]);
    expect(ringingAt(t, 299_000)).toBe(false); // the reminder's own minute is over
    expect(ringingAt(t, nine + 1000)).toBe(true);
    expect(ringingAt(t, nine + 59_000)).toBe(true);
    expect(ringingAt(t, nine + 61_000)).toBe(false);
    expect(viewAt(t, nine + 1000)).toMatchObject({ title: "Reminder", text: "Call home" });
    expect(viewAt(t, nine + 5000)).toMatchObject({ title: "Reminder", text: "Time to drink some water" });
    expect(log(t).filter((l) => l > "Wed 09:00")).toEqual([
      'Wed 09:00:00 Rule 1 runs: show "Time to drink some water" and sound the alarm.',
      'Wed 09:00:00 The screen shows "Time to drink some water" in turn with the reminder, and the alarm sounds.',
      "Wed 09:01:00 The alarm stops after a minute. The message stays until the button is pressed.",
    ]);
  });
  it("a reminder's own rule with an alarm: one minute of sound, and it stops once", () => {
    const t = run({ rules: [rule("r", { kind: "reminder" }, ALARM)] }, [ON, add]);
    expect(log(t).filter((l) => l.includes("The alarm stops"))).toHaveLength(1);
  });
  it("a message without the alarm does not start the reminder's sound again", () => {
    const t = run({ rules: [rule("s", { kind: "at", time: "09:00", days: [3] }, say("Stand up"))] }, [ON, add]);
    expect(ringingAt(t, nine + 1000)).toBe(false);
    expect(log(t).at(-1)).toBe('Wed 09:00:00 The screen shows "Stand up" in turn with the reminder.');
  });
  it("shows each text once, however often the rule runs", () => {
    const t = run(water, [ON, add], { hours: 14 * 24 });
    expect(stateAt(t, 14 * 24 * HOUR * 1000).alert!.pages).toEqual(["Call home", "Time to drink some water"]);
  });
});

describe("what reaches the bot", () => {
  it("runs only the rules in the settings image: not the ones that are off or can't run", () => {
    const b: Behavior = { rules: [rule("n", { kind: "button" }, { kind: "nod" }), { ...rule("o", { kind: "button" }, say("off")), on: false }] };
    const t = run(b, [ON, { at: 60, type: "button" }]);
    expect(trace(t)).toEqual([{ name: "boot", rules: 0 }, { name: "button", d: 3, t: "08:56" }]);
  });
  it("a bot without a screen has nothing to show", () => {
    expect(viewAt(run(undefined, [ON], { features: ["dismiss-button"] }), 10_000)).toEqual({ kind: "none" });
    expect(viewAt(run(undefined, []), 10_000)).toEqual({ kind: "off" });
  });
});

describe("one meaning of the rules", () => {
  type Vector = { name: string; behavior: Behavior; at: FiringMoment; fired: FiredState; expect: string[] };
  /** Vectors the clock can reach: a set clock, and no stored stamps. */
  const timed = (vectors as unknown as Vector[]).filter((v) => !v.at.event && v.at.minute >= 0 && !Object.keys(v.fired).length);
  it.each(timed.map((v) => [v.name, v] as const))("the engine fires what the shared vector says: %s", (_n, v) => {
    // Start 60 s before the vector's minute, on a bot whose image holds every rule of the vector.
    const doc = { ...designWith(NODDER, "rounded-cube"), behavior: v.behavior };
    const settings = { ...settingsFor(doc, { timeZone: "UTC" }), beh: { r: v.behavior.rules.filter((r) => r.on).map((r) => ({ i: r.id, w: "b" as const, x: [] })), ...(v.behavior.quietHours ? { q: [0, 0] as [number, number] } : {}) } };
    const before = (v.at.weekday * 1440 + v.at.minute - 1 + 7 * 1440) % (7 * 1440);
    const start = { day: Math.floor(before / 1440), time: `${String(Math.floor((before % 1440) / 60)).padStart(2, "0")}:${String(before % 60).padStart(2, "0")}` };
    const t = simulate(settings, v.behavior, [ON], { start, until: 90_000 });
    const got = t.entries.filter((e) => e.ms >= 60_000).flatMap((e) => (e.trace?.name === "beh.fire" ? [e.trace.rule] : []));
    expect(got).toEqual(v.expect.map((x) => x.split(":")[0]));
    expect(got).toEqual(rulesFiring(v.behavior, v.at, v.fired).map((f) => f.ruleId));
  });
  it("there are enough of them to mean something", () => expect(timed.length).toBeGreaterThan(15));
});
