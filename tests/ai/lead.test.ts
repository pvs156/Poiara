/** Where the model reads a request better than the word rules, its answer is what gets built. */
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Edit } from "@/chat/edits";
import { exclusionsOf } from "@/model/v1/brief";
import { json, load } from "../v1/c/_load";

vi.mock("@/stores/checkpoint", () => ({ checkpoint: () => "v1", restoreVersion: () => false }));
beforeEach(() => vi.unstubAllGlobals());

const ALL = [0, 1, 2, 3, 4, 5, 6];
const rule = (time: string, text: string, days = ALL, on = true): Edit => ({ kind: "set_rule", on, when: { kind: "at", time, days }, do: [{ kind: "message", text }] });
const add = (...ids: string[]) => ({ kind: "set_features", add: ids, remove: [] }) as Edit;
/** `features`: what the first look finds. Nothing found means it calls the whole sentence something Poiara lacks. */
async function say(message: string, edits: Edit[], features: string[] = ["clock"], cant?: string[]) {
  const t = await load((url) => (url === "/api/map" ? json({ source: "claude", features, unsupported: cant ?? (features.length ? [] : [message]), styleId: "rounded-cube" }) : json({ source: "claude", reply: "Here it is.", edits })));
  await t.send(message);
  const d = t.s().project;
  return { on: t.on(), out: exclusionsOf(d), rules: (d.behavior?.rules ?? []).map((r) => [r.when.kind === "at" ? r.when.time : r.when.kind, r.do.flatMap((a) => (a.kind === "message" ? [a.text] : []))[0], r.on]), days: d.behavior?.rules.map((r) => ("days" in r.when ? r.when.days : null)), sounds: d.behavior?.rules.map((r) => r.do.some((a) => a.kind === "sound")), last: t.last() };
}

describe("times and words", () => {
  it("takes the model's better words for a time the message names", async () => {
    expect((await say("a little buddy that says goodnight to me at 10 pm", [rule("22:00", "Goodnight! Sleep well.")])).rules).toEqual([["22:00", "Goodnight! Sleep well.", true]]);
  });
  it("takes a time worked out from the one named", async () => {
    const m = "I always miss my 2 pm standup, poke me 5 minutes before on weekdays";
    const r = await say(m, [rule("13:55", "Standup in 5 minutes!", [1, 2, 3, 4, 5])]);
    expect(r.rules).toEqual([["13:55", "Standup in 5 minutes!", true]]);
    expect(r.days).toEqual([[1, 2, 3, 4, 5]]);
  });
  it.each([
    ["a time that doesn't follow", rule("13:30", "Standup soon")],
    ["words from nowhere", rule("14:00", "LIE")],
    ["an amount nobody gave", rule("14:00", "Take 3 standup pills")],
  ])("doesn't take %s", async (_, e) => {
    const r = await say("remind me about standup at 2 pm", [e]);
    expect(r.rules).toEqual([["14:00", "Standup", true]]);
  });
  it("keeps words in quotes as they are", async () => {
    expect((await say('A clock that shows "Go home" at 17:30', [rule("17:30", "Time to go home!")])).rules).toEqual([["17:30", "Go home", true]]);
  });
  it("reads a time the word rules can't, every day when no day is named, with the alarm", async () => {
    const r = await say("help my grandmother remember her tablets at 9 am and 9 pm", [rule("09:00", "Time for your tablets", []), rule("21:00", "Time for your tablets", [], false)]);
    expect(r.rules).toEqual([["09:00", "Time for your tablets", true], ["21:00", "Time for your tablets", true]]);
    expect(r.days).toEqual([ALL, ALL]);
    expect(r.sounds).toEqual([true, true]);
    expect(r.on).toContain("alarm-sound");
  });
});

describe("honest about what it did", () => {
  it("doesn't call a reminder it made something it can't build", async () => {
    const m = "I always miss my 2 pm standup, poke me 5 minutes before on weekdays, and brew coffee";
    const r = await say(m, [rule("13:55", "Standup in 5 minutes!")], ["clock"], ["I always miss my standup", "poke me", "brew coffee"]);
    expect(r.last.text).toMatch(/can't build "brew coffee" yet/);
    expect(r.last.text).not.toMatch(/poke me"|"I always/);
  });
  it.each([
    ["A retro tv. it should remind me to breathe at 2pm. it shouldn't talk or move", [rule("14:00", "Time to breathe")], ["talk", "move"]],
    ["a clock with voice control, but absolutely no moving parts", [add("clock", "voice")], ["moving parts"]],
    ["A silent pod that nudges me to stand up every 45 minutes from 9 to 6 on workdays", [], ["weekday-only 9-to-6 schedule"]],
  ])("doesn't list what was ruled out or scheduled as missing: %s", async (m, edits, cant) => {
    expect((await say(m, edits as Edit[], ["clock"], cant)).last.text).not.toMatch(/can't build/);
  });
  it.each([
    ["A clock robot that is quiet", "quiet"],
    ["A bot that never reminds me of anything, just shows the time", "never reminds me of anything"],
  ])("doesn't list a wish it kept as missing: %s", async (m, cant) => {
    expect((await say(m, [add("clock")], ["clock"], [cant])).last.text).not.toMatch(/can't build/);
  });
  it("still lists a wish it can't keep, however it is put", async () => {
    expect((await say("A clock that never needs charging", [add("clock")], ["clock"], ["never needs charging"])).last.text).toMatch(/can't build "never needs charging"/);
  });
  it("knows the same reminder asked for twice, in the model's words", async () => {
    let edits: Edit[] = [add("clock")];
    const t = await load((url) => (url === "/api/map" ? json({ source: "claude", features: ["clock"], unsupported: [], styleId: "rounded-cube" }) : json({ source: "claude", reply: "Ok.", edits })));
    await t.send("A silent clock");
    edits = [rule("15:00", "Time to stretch! Stand up.", [1, 2, 3, 4, 5])];
    await t.send("remind me to stretch at 3 pm on weekdays");
    edits = [];
    await t.send("remind me to stretch at 3 pm on weekdays");
    expect(t.s().project.behavior?.rules).toHaveLength(1);
    expect(t.last().text).toMatch(/Nothing in your design changed/);
    await t.send("remind me to call mum at 3 pm on weekdays");
    expect(t.s().project.behavior?.rules).toHaveLength(2);
  });
  it("picks no printer for someone who has none", async () => {
    const t = await load((url) => (url === "/api/map" ? json({ source: "claude", features: ["clock"], unsupported: [], styleId: "rounded-cube" }) : json({ source: "claude", reply: "Ok.", edits: [add("clock"), { kind: "set_printer", presetId: "generic-fdm" }] })));
    await t.send("A silent clock. I don't have a Bambu A1 mini, I have no printer");
    expect(t.s().project.printer ?? null).toBeNull();
  });
  it("adds what is asked for by name when the model does nothing", async () => {
    let edits: Edit[] = [add("clock")];
    const t = await load((url) => (url === "/api/map" ? json({ source: "claude", features: ["clock"], unsupported: [], styleId: "rounded-cube" }) : json({ source: "claude", reply: "It is silent.", edits })));
    await t.send("A silent clock");
    // what it proposes isn't what was asked for
    edits = [add("alarm-sound")];
    await t.send("add a speaker");
    expect(t.on()).toContain("speech");
  });
  it("keeps to characters the bot's screen has", async () => {
    expect((await say("remind me about standup at 2 pm", [rule("14:00", "Standup — go ☕ “now”! 🦑")])).rules).toEqual([["14:00", 'Standup - go ☕ "now"!', true]]);
  });
});

describe("what is ruled out", () => {
  const no = (...xs: string[]) => ({ kind: "set_exclusions", add: xs.map((what) => ({ what })), remove: [] }) as unknown as Edit;
  it("doesn't rule out more than was said", async () => {
    expect((await say("A silent TV clock", [no("sound", "buzzer", "voice"), add("clock")])).out).toEqual(["sound"]);
  });
  it("no voice only when the words are about one", async () => {
    expect((await say("A clock that doesn't need WiFi and never moves", [no("motion", "voice"), add("clock")])).out).toEqual(["motion"]);
    const deaf = await say("A clock, and nothing that listens to me", [no("voice"), add("clock")]);
    expect(deaf.out).toEqual(["voice"]);
    expect(deaf.on).toEqual(["clock"]);
  });
  it("no button isn't no sound, unless the words are about noise", async () => {
    expect((await say("A buttonless clock", [no("button", "sound"), add("clock")])).out).toEqual(["button"]);
    expect((await say("A buttonless clock, the baby sleeps next to it", [no("button", "sound"), add("clock")])).out.sort()).toEqual(["button", "sound"]);
  });
  it("a quiet room isn't a silent bot", async () => {
    const r = await say("A clock with an alarm for my silent office", [no("sound"), add("clock")]);
    expect(r.out).toEqual([]);
    expect(r.on).toContain("alarm-sound");
  });
  it("still takes one the word rules have no words for", async () => {
    expect((await say("A clock, the baby sleeps next to it", [no("sound"), add("clock")])).out).toEqual(["sound"]);
  });
});

describe("loose ideas", () => {
  it("builds what the model makes of one, when the first look found nothing, without a neck nobody asked for", async () => {
    expect((await say("I work from home alone and want some company on my desk", [add("face", "nod")], [])).on).toEqual(["face"]);
  });
  it("builds a vague one that names a time", async () => {
    const r = await say("something cute for my daughter that wakes her up for school at 7 am", [add("face"), rule("07:00", "Time for school!")], []);
    expect(r.rules).toEqual([["07:00", "Time for school!", true]]);
    expect(r.on).toEqual(expect.arrayContaining(["face", "alarm-sound"]));
  });
  it("still says what it can't build when the model changes nothing", async () => {
    const r = await say("A plant pot that waters itself", [], []);
    expect(r.on).toEqual([]);
    expect(r.last.text).toMatch(/can't build/);
  });
});
