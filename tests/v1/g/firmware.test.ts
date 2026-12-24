/** The rules on the bot: the C++ evaluator against the TypeScript one, the settings image there and back, and mod_behavior.h. */
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { behaviorImage } from "@/behavior/image";
import { rulesFiring, type FiredState, type FiringMoment } from "@/behavior/eval";
import { ruleMoments } from "@/behavior/schedule";
import { hydrationReminder } from "@/behavior/preset";
import { decodeSettings, encodeSettings, settingsFor } from "@/firmware/settings";
import type { Action, Behavior, Rule } from "@/model/v1/behavior";
import type { FeatureId } from "@/model/ids";
import type { ProjectDoc } from "@/model/project";
import { describeHost, hostCpp, FIRMWARE_DIR } from "../_kit/hostCpp";
import { olderWith as designWith } from "../_kit/docs";
import { GOOD } from "../_kit/fields";
import { bot, mod } from "./moduleHost";
import vectors from "./vectors.json";

type Vector = { name: string; behavior: Behavior; at: FiringMoment; fired: FiredState; expect: string[] };
const VECTORS = vectors as unknown as Vector[];
const lines = (s: string) => s.split("\n").filter(Boolean);
const src = (f: string) => readFileSync(`${FIRMWARE_DIR}/${f}`, "utf8");
const REMINDER_POD: FeatureId[] = ["clock", "reminders", "alarm-sound", "dismiss-button"];

const core = hostCpp("tests/v1/g/host/behavior_host.cpp");
/** A settings JSON that holds only these rules, as the browser compiles them. */
const rulesFile = (b: Behavior) => core.file(JSON.stringify({ beh: behaviorImage(b) ?? undefined }), "settings.json");

describeHost(core, "behavior_core.h", () => {
  it.each(VECTORS.map((v) => [v.name, v] as const))("vector: %s", (_name, v) => {
    const fired = Object.entries(v.fired).flatMap(([id, s]) => [id, String(s!.day), String(s!.minute)]);
    const r = core.run("fire", rulesFile(v.behavior), String(v.at.weekday), String(v.at.minute), String(v.at.day ?? v.at.weekday), v.at.event ?? "-", ...fired);
    expect(r.status).toBe(0);
    expect(lines(r.stdout)).toEqual(v.expect);
  });

  it("agrees with rulesFiring on every minute of the week", () => {
    const chime: Action = { kind: "sound", sound: "chime" };
    const rules: Rule[] = [
      hydrationReminder("water"),
      { id: "odd", on: true, when: { kind: "every", everyMin: 37, from: "08:11", to: "19:59", days: [0, 2, 6] }, do: [chime] },
      { id: "night", on: true, when: { kind: "every", everyMin: 50, from: "21:30", to: "04:10", days: [3, 6] }, do: [chime] },
      { id: "once", on: true, when: { kind: "at", time: "00:00", days: [1] }, do: [chime] },
    ];
    for (const quietHours of [undefined, { from: "22:00", to: "07:00" }, { from: "12:00", to: "13:30" }]) {
      const behavior: Behavior = { quietHours, rules };
      const ours: string[] = [];
      for (let m = 0; m < 7 * 1440; m++) for (const f of rulesFiring(behavior, { weekday: Math.floor(m / 1440), minute: m % 1440 }, {})) ours.push(`${m} ${f.ruleId}`);
      expect(ours.length).toBeGreaterThan(50);
      expect(lines(core.run("week", rulesFile(behavior)).stdout)).toEqual(ours);
      expect(ours.filter((l) => l.endsWith(" odd"))).toHaveLength(ruleMoments(rules[1].when, quietHours).size);
    }
  });

  it("with a stored stamp, a restart in the same minute does not fire again; the next interval and the next week do", () => {
    expect(core.run("restart", rulesFile({ rules: [hydrationReminder("water")] }), "3", "600", "19000").stdout).toBe("1 0 1 1");
  });
  it("stored stamps that are missing, cut short or garbage are no stamps", () => {
    for (const bytes of [["0"], ["1", "9"], Array.from({ length: 200 }, () => "255")]) expect(core.run("stamps", ...bytes).stdout, bytes.length + " bytes").toBe("0");
  });
});

describeHost(core, "the rules in settings_core.h", () => {
  const cube = designWith(["clock", "face", "nod", "reminders", "alarm-sound", "dismiss-button"]);
  const settings = (doc: ProjectDoc) => settingsFor(doc, { timeZone: "Europe/London", server: "https://poiara.example", device: "k".repeat(43) });
  const roundTrip = (s: unknown) => lines(core.run("roundtrip", core.file(JSON.stringify(s), "settings.json")).stdout);

  it("parse, write, parse gives equal rules, and the JSON the bot writes is the one the browser wrote", () => {
    const s = settings({ ...cube, behavior: GOOD.behavior });
    expect(s.beh?.r).toHaveLength(4);
    expect(roundTrip(s)).toEqual([JSON.stringify(s)]);
    expect(decodeSettings(encodeSettings(JSON.parse(roundTrip(s)[0])))).toEqual(s);
  });
  it("the longest rules survive: eight of them, four actions each, 47 letters of three bytes, an id of forty", () => {
    const behavior: Behavior = {
      quietHours: { from: "23:59", to: "00:00" },
      rules: Array.from({ length: 8 }, (_, i): Rule => ({ id: `${i}`.repeat(40), on: true, when: { kind: "every", everyMin: 240, from: `0${i}:00`, to: "23:59", days: [i % 7] }, do: [{ kind: "message", text: "\u4e2d".repeat(47) }, { kind: "happy" }, { kind: "sound", sound: "alarm" }, { kind: "nod" }] })),
    };
    const s = settings({ ...cube, behavior });
    expect(s.beh?.r).toHaveLength(8);
    expect(roundTrip(s)).toEqual([JSON.stringify(s)]);
  });
  it("quiet hours alone are kept, and settings without rules are written without the key", () => {
    const quiet = settings({ ...cube, behavior: { quietHours: { from: "22:00", to: "07:00" }, rules: [] } });
    expect(quiet.beh).toEqual({ q: [1320, 420], r: [] });
    expect(roundTrip(quiet)).toEqual([JSON.stringify(quiet)]);
    const none = settings(cube);
    expect("beh" in none).toBe(false);
    expect(roundTrip(none)).toEqual([JSON.stringify(none)]);
  });
  it("a rule the bot cannot make sense of is dropped alone", () => {
    const good = { i: "ok", w: "b", x: ["c"] };
    const bad = [{ i: "a", w: "e", t: 0, u: 60, n: 0, d: 127, x: ["c"] }, { i: "b", w: "a", t: 1440, d: 127, x: ["c"] }, { i: "c", w: "?", x: ["c"] }, { i: "d", w: "b", x: [] }, { i: "e", w: "b", x: ["?"] }, { w: "b", x: ["c"] }, 7, null];
    const out = roundTrip({ beh: { q: [5], r: [...bad, good] } });
    expect(JSON.parse(out[0]).beh).toEqual({ r: [good] });
    for (const beh of [null, 3, [], {}, { r: "x" }]) expect("beh" in JSON.parse(roundTrip({ beh })[0])).toBe(false);
  });
});

const QUIET = { from: "22:00", to: "07:00" };
const one = (when: Rule["when"], ...does: Action[]): Rule => ({ id: "r1", on: true, when, do: does });
const say = (text: string): Action => ({ kind: "message", text });
const CHIME: Action = { kind: "sound", sound: "chime" };
const ALARM: Action = { kind: "sound", sound: "alarm" };

describeHost(mod, "mod_behavior.h", () => {
  it("a bot without rules greets, and its button and reminders do what they always did", () => {
    const [, boot, press, remind, look, stop, after] = bot(undefined).run("noclock", "boot", "press", "remind:Call home", "look", "press", "look");
    expect(boot).toBe('greeting; @evt boot {"rules":0}');
    expect(press).toBe("@evt button {}; tone 2000; tone off; gesture");
    expect(remind).toBe('log "Reminder: Call home"; gesture; @evt alert.start {"from":"reminder","text":"Call home","sound":true}');
    expect(look).toBe('Reminder/Call home/; status ""; not smiling; not quiet; writes 0');
    expect(stop).toBe("@evt alert.stop {}");
    expect(after).toMatch(/^nothing;/);
  });

  it("the hydration reminder: message and alarm on the hour, dismissed by the button, once per minute", () => {
    const out = bot({ rules: [hydrationReminder("water")] }).run("clock:3:8:59", "boot", "loop", "clock:3:9:0", "loop", "look", "wait:400", "press", "look", "loop", "clock:3:10:0", "loop");
    expect(out[2]).toBe("");
    expect(out[4]).toBe('@evt beh.fire {"d":3,"t":"09:00","rule":"water"}; log "Rule: Time to drink some water"; @evt alert.start {"d":3,"t":"09:00","from":"rule","text":"Time to drink some water","sound":true}');
    expect(out[5]).toContain("/Time to drink some water/;");
    expect(out[6]).toContain("tone 2400");
    expect(out[7]).toContain('@evt alert.stop {"d":3,"t":"09:00"}');
    expect(out[8]).toMatch(/^nothing;/);
    expect(out[9]).toBe(""); // still 09:00: not again
    expect(out[11]).toContain('"t":"10:00","rule":"water"');
  });
  it("not on a Saturday, and not inside quiet hours", () => {
    expect(bot({ rules: [hydrationReminder("water")] }).run("clock:6:9:0", "boot", "loop")[2]).toBe("");
    expect(bot({ quietHours: { from: "08:00", to: "10:00" }, rules: [hydrationReminder("water")] }).run("clock:3:9:0", "boot", "loop", "clock:3:10:0", "loop")).toMatchObject({ 2: "", 4: expect.stringContaining("beh.fire") });
  });

  it("a restart inside the firing minute does not fire again; the stamp is stored before the rule acts", () => {
    const b = bot({ rules: [hydrationReminder("water")] });
    expect(b.all("clock:3:9:0:200", "boot", "loop", "look")).toMatch(/beh\.fire[\s\S]*writes 1/);
    expect(b.all("clock:3:9:0:200", "boot", "loop", "loop")).not.toContain("beh.fire");
    expect(b.all("clock:3:10:0:200", "boot", "loop")).toContain("beh.fire");
    // a week later at the same minute the old stamp does not count
    const weekly = bot({ rules: [one({ kind: "at", time: "09:00", days: [3] }, CHIME)] });
    expect(weekly.all("clock:3:9:0:200", "boot", "loop")).toContain("beh.fire");
    expect(weekly.all("clock:3:9:0:207", "boot", "loop")).toContain("beh.fire");
  });

  it("before the clock is set no timed rule fires and the screen says so; a missed time is not caught up", () => {
    const out = bot({ rules: [hydrationReminder("water")] }).run("noclock", "boot", "loop", "look", "clock:3:9:30", "loop", "loop", "look");
    expect(out[2]).toBe("");
    expect(out[3]).toContain('status "time not set"');
    expect(out[5] + out[6]).toBe("");
    expect(out[7]).toContain('status ""');
    // rules that need no clock do not make it say that
    expect(bot({ rules: [one({ kind: "button" }, CHIME)] }).run("noclock", "boot", "loop", "look")[3]).toContain('status ""');
  });

  it("a startup rule replaces the default greeting and runs once", () => {
    const out = bot({ rules: [one({ kind: "startup" }, say("Good morning"), CHIME)] }).run("noclock", "boot", "look", "loop");
    expect(out[1]).toMatch(/^no greeting; @evt boot \{"rules":1,"hash":"[0-9a-f]{8}"\}; @evt beh\.fire \{"rule":"r1"\}; log "Rule: Good morning"; @evt alert\.start .*"sound":false\}; tone 1800; tone off; tone 2600; tone off$/);
    expect(out[2]).toContain("/Good morning/;");
    expect(out[3]).toBe("");
    expect(bot({ rules: [{ ...one({ kind: "startup" }, CHIME), on: false }] }).run("boot")[0]).toMatch(/^greeting;/);
  });

  it("a button rule replaces the default beep and gesture; a press that dismisses an alert runs no button rule", () => {
    const b = bot({ rules: [one({ kind: "button" }, say("Hi there"))] });
    const out = b.run("noclock", "boot", "press", "press", "press");
    expect(out[2]).toBe('@evt button {}; @evt beh.fire {"rule":"r1"}; log "Rule: Hi there"; @evt alert.start {"from":"rule","text":"Hi there","sound":false}');
    expect(out[3]).toBe("@evt alert.stop {}");
    expect(out[4]).toContain("beh.fire");
  });

  it("in quiet hours the button still dismisses, and a reminder shows its text without sound or motion", () => {
    const b = bot({ quietHours: QUIET, rules: [] });
    const out = b.run("clock:3:23:0", "boot", "remind:Lock the door", "look", "wait:2000", "press", "look");
    expect(out[2]).toBe('log "Reminder: Lock the door"; @evt alert.start {"d":3,"t":"23:00","from":"reminder","text":"Lock the door","sound":false}');
    expect(out[3]).toMatch(/^Reminder\/Lock the door\/;.* quiet;/);
    expect(out[4]).toBe("");
    expect(out[5]).toContain("alert.stop");
    expect(out[6]).toMatch(/^nothing;/);
    // the first minute of quiet hours is already quiet, even before the next loop pass
    expect(b.run("clock:3:21:59", "boot", "loop", "clock:3:22:0", "remind:Late")[4]).not.toContain("gesture");
  });
  it("an alarm that is sounding when quiet hours start goes silent and stays on the screen", () => {
    const out = bot({ quietHours: QUIET, rules: [one({ kind: "at", time: "21:59", days: [3] }, say("Bed time"), ALARM)] }).run("clock:3:21:59", "boot", "loop", "wait:50", "clock:3:22:0", "wait:3000", "look");
    expect(out[3]).toContain("tone 2400");
    expect(out[5]).toBe("tone off");
    expect(out[6]).toContain("/Bed time/;");
  });
  it("an alarm someone asked for with the button sounds in quiet hours too", () => {
    const out = bot({ quietHours: QUIET, rules: [one({ kind: "button" }, ALARM)] }).run("clock:3:23:0", "boot", "press", "wait:1000");
    expect(out[3]).toContain("tone 2400");
  });

  it("a message without the alarm makes no sound, and does not hush a reminder that comes after it", () => {
    const out = bot({ rules: [one({ kind: "at", time: "09:00", days: [3] }, say("Stand up"))] }).run("clock:3:9:0", "boot", "loop", "wait:3000", "remind:Call home", "wait:1000");
    expect(out[3]).toBe("");
    expect(out[4]).toContain("gesture");
    expect(out[5]).toContain("tone 2400");
  });
  it("an alarm without a message can be stopped with the button, and the screen says how", () => {
    const out = bot({ rules: [one({ kind: "at", time: "09:00", days: [3] }, ALARM)] }).run("clock:3:9:0", "boot", "loop", "look", "press");
    expect(out[3]).toMatch(/^Alarm\/Press the button to stop\/;/);
    expect(out[4]).toContain("alert.stop");
  });

  it("a reminder's own words stay on the screen: a rule's message takes turns with them", () => {
    const b = bot({ rules: [one({ kind: "reminder" }, say("You can do it"), { kind: "happy" })] });
    const out = b.run("clock:3:9:0", "boot", "remind:Call home", "look", "wait:4000", "look", "wait:4000", "look");
    expect(out[2]).toContain('"rule":"r1"');
    expect(out[3]).toMatch(/^Reminder\/Call home\/face;/);
    expect(out[5]).toMatch(/^Reminder\/You can do it\/face;/);
    expect(out[7]).toMatch(/^Reminder\/Call home\/face;/);
  });
  it("a timed rule that fires while a reminder is showing does not wipe the reminder", () => {
    const out = bot({ rules: [hydrationReminder("water")] }).run("clock:3:9:0", "boot", "remind:Call home", "loop", "look", "wait:4000", "look");
    expect(out[4]).toMatch(/^Reminder\/Call home\/;/);
    expect(out[6]).toMatch(/^Reminder\/Time to drink some water\/;/);
  });
  it("a rule's alarm rings for its own minute when an old reminder is still on the screen", () => {
    const b = { rules: [hydrationReminder("water")] };
    // The reminder came at 08:50 and nobody pressed the button: its own minute of sound is long over.
    const steps = ["clock:3:8:50", "boot", "remind:Call home", "wait:120000", "wait:2000", "clock:3:9:0", "loop", "wait:1000", "wait:57000", "wait:3000", "wait:2000", "look"];
    const out = bot(b).run(...steps);
    expect(out[4]).toBe("");
    expect(out[6]).toContain("beh.fire");
    expect(out[7]).toContain("tone 2400");
    expect(out[8]).toContain("tone 2400");
    expect(out[10]).toBe("");
    expect(out[11]).toMatch(/^Reminder\/(Call home|Time to drink some water)\/;/);
    // the same through a speaker, with Alarm sound off
    const spoken = bot(b, ["clock", "reminders", "speech", "dismiss-button"]).run(...steps);
    expect(spoken[7]).toContain("speaker 2400");
    expect(spoken[10]).toBe("");
  });
  it("a rule without the alarm does not start an old reminder's sound again", () => {
    const out = bot({ rules: [one({ kind: "at", time: "09:00", days: [3] }, say("Stand up"))] }).run("clock:3:8:50", "boot", "remind:Call home", "wait:120000", "clock:3:9:0", "loop", "wait:3000");
    expect(out[5]).toContain("beh.fire");
    expect(out[5] + out[6]).not.toContain("tone 2400");
  });
  it("a text is shown once however often its rule runs, so the reminder's own words keep their turn", () => {
    const b = bot({ rules: [hydrationReminder("water")] });
    const hours = Array.from({ length: 9 }, (_, i) => [`clock:3:${9 + i}:0`, "loop"]).flat();
    const days = [1, 2, 3, 4, 5].flatMap((d) => hours.map((h) => h.replace("clock:3", `clock:${d}`) + (h === "loop" ? "" : `:${200 + d}`)));
    const out = b.run("clock:1:8:0", "boot", "remind:Call home", ...days, "look", "wait:4000", "look", "wait:4000", "look");
    const [first, , second, , third] = out.slice(-5).map((l) => l.split("/")[1]);
    expect([first, second, third]).toEqual(["Call home", "Time to drink some water", "Call home"]);
  });
  it("a reminder in quiet hours runs its rules without their sound and motion", () => {
    const rules = [one({ kind: "reminder" }, say("Shh"), { kind: "nod" }, CHIME)];
    const cube: FeatureId[] = [...REMINDER_POD, "face", "nod"];
    expect(bot({ quietHours: QUIET, rules }, cube, "rounded-cube").run("clock:3:12:0", "boot", "remind:Hi")[2]).toMatch(/nod; tone 1800/);
    const quiet = bot({ quietHours: QUIET, rules }, cube, "rounded-cube").run("clock:3:23:0", "boot", "remind:Hi")[2];
    expect(quiet).toContain("beh.fire");
    expect(quiet).not.toMatch(/nod|tone|gesture/);
  });

  it("nod and smile: the servo nods, the face smiles, and a bot with a screen but no face draws one for the smile", () => {
    const rules = [one({ kind: "button" }, { kind: "nod" }, { kind: "happy" })];
    expect(bot({ rules }, ["clock", "face", "nod", "dismiss-button"], "rounded-cube").run("boot", "press")[1]).toMatch(/smile; nod$/);
    const smile = bot({ rules: [one({ kind: "button" }, { kind: "happy" })] }).run("boot", "press", "look", "wait:3000", "look");
    expect(smile[2]).toContain("; smiling;");
    expect(smile[4]).toContain("; not smiling;");
  });

  it("the drawn smile stays gone, also when the bot has run for weeks", () => {
    const out = bot({ rules: [one({ kind: "startup" }, { kind: "happy" })] }).run("noclock", "boot", "look", "wait:3000", "look", "later:2200000000", "look");
    expect(out[2]).toContain("; smiling;");
    expect(out[4]).toContain("; not smiling;");
    expect(out[6]).toContain("; not smiling;");
  });
  it("without a button, a rule's message leaves the screen by itself after a minute", () => {
    const out = bot({ rules: [one({ kind: "at", time: "09:00", days: [3] }, say("Lunch"))] }, ["clock"]).run("clock:3:9:0", "boot", "loop", "wait:59000", "look", "wait:2000", "look");
    expect(out[4]).toContain("/Lunch/;");
    expect(out[5]).toContain("alert.stop");
    expect(out[6]).toMatch(/^nothing;/);
    // with a button it stays until it is pressed
    expect(bot({ rules: [one({ kind: "at", time: "09:00", days: [3] }, say("Lunch"))] }).run("clock:3:9:0", "boot", "loop", "wait:90000", "look")[4]).toContain("/Lunch/;");
  });
  it("a bot with a speaker plays the chime and the alarm through it, with Alarm sound off too", () => {
    const rules = [one({ kind: "startup" }, CHIME), { ...one({ kind: "at", time: "09:00", days: [3] }, say("Up"), ALARM), id: "r2" }];
    const out = bot({ rules }, ["clock", "speech"]).run("clock:3:9:0", "boot", "loop", "wait:2500", "wait:60000", "wait:3000");
    expect(out[1]).toContain("chime");
    expect(out[3]).toContain("speaker 2400");
    expect(out[5]).toBe(""); // the alarm stops after a minute
  });
});

describe("the firmware files around the rules", () => {
  it("the screen draws the alert view and the status line", () => {
    const display = src("mod_display.h");
    expect(display).toContain("behavior_alert_view()");
    expect(display).toContain("behavior_status()");
    expect(display).toContain("behavior_smiling()");
  });
  it("the bot's own page says what quiet hours do to its reminders", () => {
    expect(src("mod_reminders.h")).toMatch(/Quiet hours/);
  });
  it("loading settings keeps no copy of them on the stack: the rules live on the heap", () => {
    expect(src("settings_core.h")).toMatch(/BehRules\* beh;/);
    expect(src("settings.h")).not.toMatch(/S = defaults\(\)/);
  });
});
