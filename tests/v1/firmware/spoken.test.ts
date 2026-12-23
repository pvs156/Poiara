/** A rule's message is spoken on a bot with speech; its speech is fetched once; and a fixed time wins its minute. */
import { it, expect } from "vitest";
import type { Action, Behavior, Rule, When } from "@/model/v1/behavior";
import type { FeatureId } from "@/model/ids";
import { describeHost, hostCpp } from "../_kit/hostCpp";
import { bot, botAsIs, mod } from "../g/moduleHost";

const ALL = [0, 1, 2, 3, 4, 5, 6];
const say = (text: string): Action => ({ kind: "message", text });
const rule = (id: string, when: When, ...actions: Action[]): Rule => ({ id, on: true, when, do: actions });
const at = (time: string, days = ALL): When => ({ kind: "at", time, days });
const every = (everyMin: number, from = "08:00", to = "20:00"): When => ({ kind: "every", everyMin, from, to, days: ALL });
const TALKS: FeatureId[] = ["clock", "reminders", "speech", "dismiss-button"];
const talker = (b: Behavior, features = TALKS) => bot(b, features);
const spoken = (out: string[]) => [...out.join("\n").matchAll(/(?:^|; )speech ([^;\n]+)/g)].map((m) => m[1]);
const fetched = (out: string[]) => [...out.join("\n").matchAll(/fetch speech ([^;\n]+)/g)].map((m) => m[1]);
const fired = (out: string[]) => [...out.join("\n").matchAll(/beh\.fire \{[^}]*"rule":"([^"]+)"/g)].map((m) => m[1]);

describeHost(mod, "a rule's message on a bot with speech", () => {
  const lunch = { rules: [rule("lunch", at("13:00"), say("Lunch"))] };
  it("is spoken once, on the pass after the screen has shown it", () => {
    const out = talker(lunch).run("clock:3:13:0", "boot", "loop", "loop", "wait:5000");
    expect(out[2]).toContain("beh.fire");
    expect(spoken([out[2]])).toEqual([]);
    expect(spoken([out[3]])).toEqual(["Lunch"]);
    expect(spoken(out)).toEqual(["Lunch"]);
  });
  it("without the speech feature it stays text", () => {
    expect(spoken(talker(lunch, ["clock", "reminders", "alarm-sound"]).run("clock:3:13:0", "boot", "loop", "wait:3000"))).toEqual([]);
  });
  it("several messages are all spoken, one a pass; a button press ends them", () => {
    const b = { rules: [rule("r", at("13:00"), say("One"), say("Two"), say("Three"))] };
    expect(spoken(talker(b).run("clock:3:13:0", "boot", "loop", "wait:3000"))).toEqual(["One", "Two", "Three"]);
    expect(spoken(talker(b).run("clock:3:13:0", "boot", "loop", "loop", "press", "wait:3000"))).toEqual(["One"]);
  });
  it("waits for a recording to end", () => {
    const out = talker(lunch).run("clock:3:13:0", "boot", "loop", "listen:1", "wait:2000", "listen:0", "wait:2000");
    expect(spoken([out[4]])).toEqual([]);
    expect(spoken([out[6]])).toEqual(["Lunch"]);
  });
  it("quiet hours: a button's message is shown and not spoken", () => {
    const b = { quietHours: { from: "22:00", to: "07:00" }, rules: [rule("b", { kind: "button" }, say("Hello"))] };
    const night = talker(b).run("clock:3:23:0", "boot", "press", "wait:2000", "look");
    expect(night[4]).toContain("/Hello/");
    expect(spoken(night)).toEqual([]);
    expect(spoken(talker(b).run("clock:3:12:0", "boot", "press", "wait:2000"))).toEqual(["Hello"]);
  });
  it("a start-up message is not spoken: the clock is not set yet, so it could be the middle of the night", () => {
    expect(spoken(talker({ rules: [rule("s", { kind: "startup" }, say("Hi"))] }).run("noclock", "boot", "wait:3000"))).toEqual([]);
  });
  it("a chime in the same rule is not played on top of the one that comes before the words", () => {
    const b = { rules: [rule("r", at("13:00"), say("Lunch"), { kind: "sound", sound: "chime" } as Action)] };
    const out = talker(b).run("clock:3:13:0", "boot", "loop", "wait:2000").slice(2).join("; ");
    expect(out.match(/(?:^|; )(chime|speech)/g)).toHaveLength(1);
  });
  it("asks for its words when the bot comes onto a network, start-up messages left out", () => {
    const b = { rules: [rule("a", at("13:00"), say("Lunch")), rule("w", every(60, "08:30"), say("Water")), rule("s", { kind: "startup" }, say("Hi"))] };
    expect(fetched(talker(b).run("clock:3:7:0", "boot", "online"))).toEqual(["Lunch", "Water"]);
    expect(fetched(talker(b, ["clock", "reminders"]).run("clock:3:7:0", "boot", "online"))).toEqual([]);
  });
});

describeHost(mod, "a fixed time and an interval in the same minute", () => {
  const both = (first: "at" | "every") => {
    const r = [rule("standup", at("15:00", [1, 2, 3, 4, 5]), say("Stand-up")), rule("water", every(60), say("Water"))];
    return { rules: first === "at" ? r : r.reverse() };
  };
  it.each(["at", "every"] as const)("the fixed time has the minute to itself, whichever comes first in the list (%s)", (first) => {
    const out = botAsIs(both(first), TALKS).run("clock:3:14:0", "boot", "loop", "clock:3:15:0", "loop", "wait:50000", "clock:3:16:0", "loop");
    expect(fired([out[2]])).toEqual(["water"]);
    expect(fired(out.slice(3, 6))).toEqual(["standup"]); // the interval does not come later in that minute either
    expect(fired([out[7]])).toEqual(["water"]);
  });
  it("not on a day the fixed time does not run", () => {
    expect(fired(botAsIs(both("at"), TALKS).run("clock:0:15:0", "boot", "loop"))).toEqual(["water"]);
  });
  it("also after a restart in that minute", () => {
    const b = botAsIs(both("at"), TALKS);
    b.run("clock:3:15:0", "boot", "loop");
    expect(fired(b.run("clock:3:15:0", "boot", "loop", "wait:3000"))).toEqual([]);
  });
});

const speech = hostCpp("tests/v1/firmware/host/speech_host.cpp", { flags: ["-I", "tests/v1/firmware/host/speech"] });
describeHost(speech, "fetching speech", () => {
  const run = (...steps: string[]) => speech.run(...steps).stdout.split("\n").map((l) => l.slice(l.indexOf(" |") + 2).trim());
  const HOUR = 3_600_000;
  it("a text is fetched once, however often it is asked for, and then played from storage", () => {
    expect(run("ask:Water", "ask:Water", "wait:10", "wait:10", "ask:Water", "wait:10", "play:Water")).toEqual(["", "", "fetch Water", "", "", "", "chime file"]);
  });
  it("also when it is long and not in English: nothing is cut off", () => {
    const long = "€".repeat(47);
    expect(run(`ask:${long}`, "wait:10", `ask:${long}`, "wait:10", `play:${long}`)).toEqual(["", `fetch ${long}`, "", "", "chime file"]);
  });
  it("has room for every reminder and every rule", () => {
    const texts = Array.from({ length: 52 }, (_, i) => `ask:t${i}`);
    expect(run("room:10000000", ...texts, ...texts.map(() => "wait:10")).filter((l) => l.startsWith("fetch"))).toHaveLength(52);
  });
  it("without a clip it chimes", () => {
    expect(run("play:Water")).toEqual(["chime"]);
  });
  it("a refusal (the day's limit) rests an hour, over the counter's restart too, and nothing is lost", () => {
    expect(run("status:429", "ask:A", "ask:B", "wait:10", "wait:60000", `wait:${HOUR - 120000}`, "status:200", "wait:120000", "wait:10")).toEqual(["", "", "", "fetch A", "", "", "", "fetch B", "fetch A"]);
  });
  it("a site that cannot be reached rests ten minutes; a text the site will never speak is dropped", () => {
    expect(run("status:0", "ask:A", "wait:10", "wait:300000", "wait:310000")).toEqual(["", "", "fetch A", "", "fetch A"]);
    expect(run("status:400", "ask:A", "wait:10", `wait:${2 * HOUR}`)).toEqual(["", "", "fetch A", ""]);
  });
  it("full storage: clips of texts that are gone make room, and the others stay", () => {
    expect(run("keep:Water", "old:750000", "ask:New", "wait:10", "play:Water", "play:New")).toEqual(["", "", "", "fetch New", "chime file", "chime file"]);
  });
  it("storage full of clips that are still needed: nothing is thrown away or fetched for nothing", () => {
    const eight = Array.from({ length: 8 }, (_, i) => `keep:k${i}`);
    expect(run(...eight, "ask:New", "wait:10", "play:k0").slice(8)).toEqual(["", "", "chime file"]);
  });
  it("waits while an alert may still sound, not until someone presses the button", () => {
    expect(run("ask:A", "alert:1000", "wait:10", "wait:70000")).toEqual(["", "", "", "fetch A"]);
  });
});
