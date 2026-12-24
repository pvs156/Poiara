/** What a message becomes, with a model that answers well: its valid answer is kept, and the reply says what is true. */
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Edit } from "@/chat/edits";
import { exclusionsOf } from "@/model/v1/brief";
import { fitIssuesFor } from "@/geometry/fit";
import { messageOf } from "@/behavior/say";
import { colourName } from "@/model/plastics";
import { displayName } from "@/model/designs";
import { json, load } from "../c/_load";

vi.mock("@/stores/checkpoint", () => ({ checkpoint: () => "v1", restoreVersion: () => false }));
beforeEach(() => vi.unstubAllGlobals());

const ALL = [0, 1, 2, 3, 4, 5, 6];
const WORK = [1, 2, 3, 4, 5];
type Do = Extract<Edit, { kind: "set_rule" }>["do"];
const at = (time: string, text: string, days = ALL, more: Do = [], id?: string): Edit => ({ kind: "set_rule", ...(id ? { id } : {}), on: true, when: { kind: "at", time, days }, do: [{ kind: "message", text }, ...more] });
const feats = (...add: string[]) => ({ kind: "set_features", add, remove: [] }) as Edit;

/** Each turn is what the person says and what the model answers. */
async function talk(...turns: [say: string, edits: Edit[], reply?: string, map?: { features?: string[]; unsupported?: string[] }][]) {
  let now = turns[0];
  const t = await load((url) => (url === "/api/map" ? json({ source: "claude", features: ["clock"], unsupported: [], styleId: "rounded-cube", ...now[3] }) : json({ source: "claude", reply: now[2] ?? "Done.", edits: now[1] })));
  for (const turn of turns) {
    now = turn;
    await t.send(turn[0]);
  }
  const d = t.s().project;
  const rules = (d.behavior?.rules ?? []).map((r) => ({ on: r.on, when: r.when, text: messageOf(r), does: r.do.map((a) => a.kind) }));
  return { t, d, rules, text: t.last().text, refused: t.last().refused ?? [], actions: t.last().actions ?? [], out: exclusionsOf(d), quiet: d.behavior?.quietHours, on: t.on(), name: displayName(t.s().designs.find((x) => x.id === t.s().openId)!) };
}
const CLOCK: [string, Edit[]] = ["a clock", [feats("clock")]];
const STRETCH: [string, Edit[]] = ["A silent clock that reminds me to stretch at 3 pm on weekdays", [feats("clock"), { kind: "set_exclusions", add: [{ what: "sound" }], remove: [] }, at("15:00", "Stretch", WORK)]];

describe("the model's own rules", () => {
  it("a nod in a rule survives, and the reply says once that the neck can't be built yet", async () => {
    const r = await talk(["a robot that nods and tells me to stretch at 3 pm", [feats("nod", "clock"), at("15:00", "Time to stretch!", ALL, [{ kind: "nod" }, { kind: "sound", sound: "chime" }])]]);
    expect(r.rules).toMatchObject([{ text: "Time to stretch!", does: ["message", "sound", "nod"] }]);
    expect(r.text.match(/neck can't be built yet/g)).toHaveLength(1);
    expect(r.actions).toContainEqual({ kind: "without-nodding", label: "Build it without nodding" });
    r.t.runAction({ kind: "without-nodding", label: "Build it without nodding" });
    expect(r.t.on()).not.toContain("nod");
    expect(r.t.s().project.behavior!.rules[0].do.map((a) => a.kind)).toEqual(["message", "sound"]);
  });
  it("a window the words only half give is the model's", async () => {
    const r = await talk(["nudge me every 20 minutes to look away from my screen, 9 to 5:30 on weekdays", [feats("clock"), { kind: "set_rule", on: true, when: { kind: "every", everyMin: 20, from: "09:00", to: "17:30", days: WORK }, do: [{ kind: "message", text: "Look away from the screen" }] }]]);
    expect(r.rules).toMatchObject([{ on: true, when: { kind: "every", everyMin: 20, from: "09:00", to: "17:30", days: WORK } }]);
  });
  it("two changes in one message are both made", async () => {
    const r = await talk(STRETCH, ["push the stretch one to 4:15 and add a lunch one at noon every day", [at("12:00", "Lunch time!")]]);
    expect(r.rules.map((x) => [x.when.kind === "at" && x.when.time, x.when.kind === "at" && x.when.days])).toEqual([["16:15", WORK], ["12:00", ALL]]);
  });
  it("another time zone is a draft that asks for the local time", async () => {
    const r = await talk(["Remind me at 9 am Pacific time on weekdays to join standup", [feats("clock"), at("12:00", "Join standup", WORK)]]);
    expect(r.rules).toMatchObject([{ on: false }]);
    expect(r.text).toMatch(/local time\. Is 9 AM Pacific time the same as 12 PM/);
  });
  it("one date is a draft, and says why", async () => {
    const r = await talk(["remind me of my wedding anniversary on 14 June at 9 am", [feats("clock"), at("09:00", "Anniversary!")]]);
    expect(r.rules).toMatchObject([{ on: false }]);
    expect(r.text).toMatch(/can't keep a single date/);
  });
  it("a bot that speaks keeps its message and says it out loud", async () => {
    const r = await talk(STRETCH, ["make it say the reminder out loud", [feats("speech")]]);
    expect(r.on).toContain("speech");
    expect(r.rules).toMatchObject([{ text: "Stretch", on: true }]);
    expect(r.text).toMatch(/out loud when they are due/);
  });
});

describe("the same minute", () => {
  it("keeps the first, and offers another time that works", async () => {
    const r = await talk(STRETCH, ["remind me to call home at 3 pm on weekdays", [at("15:00", "Call home", WORK)]]);
    expect(r.rules.map((x) => x.on)).toEqual([true, false]);
    expect(r.refused.join(" ")).toMatch(/“Stretch” already has 3 PM.*Would 3:05 PM do\?/);
    const move = r.actions.find((a) => a.kind === "move-rule")!;
    expect(move.label).toBe("Use 3:05 PM");
    r.t.runAction(move);
    expect(r.t.s().project.behavior!.rules[1]).toMatchObject({ on: true, when: { time: "15:05" } });
  });
});

describe("quiet hours", () => {
  it("are hours, not a silent bot, whichever way the model put it", async () => {
    for (const e of [{ kind: "set_quiet_hours", from: "20:00", to: "07:00" }, { kind: "set_exclusions", add: [{ what: "sound" }], remove: [] }] as Edit[]) {
      const r = await talk(["a clock with an alarm, and no noise after 8 at night", [feats("clock", "alarm-sound"), e]]);
      expect(r.quiet).toEqual({ from: "20:00", to: "07:00" });
      expect(r.out).toEqual([]);
      expect(r.on).toContain("alarm-sound");
      expect(r.text).toMatch(/quiet from 8 PM to 7 AM/);
    }
  });
  it("can be set, named with what they skip, and turned off later", async () => {
    const r = await talk(["a clock that reminds me to take my pill at 10 pm", [feats("clock"), at("22:00", "Take your pill")]], ["keep it quiet between 9 pm and 7 am", [{ kind: "set_quiet_hours", from: "21:00", to: "07:00" }]]);
    expect(r.quiet).toEqual({ from: "21:00", to: "07:00" });
    expect(r.text).toMatch(/“Take your pill” won't show/);
  });
  it("are never made up", async () => {
    expect((await talk(["a little clock with a friendly face", [feats("clock", "face"), { kind: "set_quiet_hours", from: "22:00", to: "07:00" }]])).quiet).toBeUndefined();
  });
});

describe("undo in words", () => {
  it("takes back the last change, then the one before", async () => {
    const r = await talk(CLOCK, ["make it blue", [{ kind: "set_color", hex: "#0000ff" }]], ["add a face", [feats("face")]], ["undo that", []]);
    expect(r.on).toEqual(["clock"]);
    expect(r.text).toMatch(/^Undone/);
    await r.t.send("actually no, go back to how it was");
    expect(r.t.s().project.shell.params.color).not.toBe("#0000ff");
  });
  it("says so when there is nothing to take back", async () => {
    expect((await talk(["undo", []])).text).toBe("There is no change to undo yet.");
  });
});

describe("sizes and looks", () => {
  it("goes as round as everything fits, and says that is all", async () => {
    const r = await talk(CLOCK, ["make it rounder", [{ kind: "set_size", param: "cornerRadius", value: 60 }]]);
    expect(fitIssuesFor(r.d)).toEqual([]);
    expect(r.text).toMatch(/as round as it can go/);
  });
  it("a bit taller is a bit", async () => {
    const r0 = await talk(CLOCK);
    const r = await talk(CLOCK, ["a bit taller please", [{ kind: "set_size", param: "height", value: 95 }]]);
    expect(r.d.shell.params.height).toBe(r0.d.shell.params.height + 10);
  });
  it("says a colour in words, and that there is only one", async () => {
    const r = await talk(["a two tone clock, orange and white", [feats("clock"), { kind: "set_color", hex: "#ef8a43" }]]);
    expect(r.text).toMatch(/one colour, so I chose orange/);
    expect(r.text).not.toMatch(/#[0-9a-f]{6}/i);
  });
  it("answers a wish for what is there", async () => {
    expect((await talk(CLOCK, ["can it show the time, please add a clock", [feats("clock")]])).text).toMatch(/already shows the time/);
  });
});

describe("names", () => {
  it("takes the name it is given, and only then", async () => {
    expect((await talk(["a robot named Max that shows the time", [feats("clock")]])).name).toBe("Max");
    expect((await talk(["a little clock with a friendly face", [feats("clock", "face"), { kind: "rename", name: "Tick Tock Buddy Deluxe" }]])).name).toBe("Friendly clock");
  });
  it("fits the robot, and ends on a whole word", async () => {
    const r = await talk(["a clock that reminds me to take my blood pressure medicine at 8 am", [feats("clock"), at("08:00", "Time to take your blood pressure medicine")]]);
    expect(r.name).toBe("Blood pressure bot");
  });
});

describe("what it can't do", () => {
  it("says so and builds the rest", async () => {
    const r = await talk(["a clock with a camera that knows my face", [feats("clock"), { kind: "cannot", wishes: ["a camera that knows my face"] }]]);
    expect(r.on).toContain("clock");
    expect(r.text).toMatch(/can't build "[^"]*camera/);
  });
  it("doesn't list what was done, ruled out or vague", async () => {
    const r = await talk(["surprise me with a silent clock called Bo", [feats("clock"), { kind: "cannot", wishes: ["surprise me", "silent", "called Bo", "show the time"] }]]);
    expect(r.text).not.toMatch(/can't build/);
  });
  it("a question changes nothing and is answered", async () => {
    const r = await talk(CLOCK, ["can it run on a battery?", [feats("face")], "No, it has no battery. It runs from one USB-C cable."]);
    expect(r.on).toEqual(["clock"]);
    expect(r.text).toBe("No, it has no battery. It runs from one USB-C cable.");
  });
  it("thanks gets a friendly word", async () => {
    expect((await talk(CLOCK, ["thanks, that's perfect!", []])).text).not.toMatch(/Nothing in your design/);
  });
});

describe("small things people say", () => {
  it("let it beep: the sound comes back, for the message too", async () => {
    const r = await talk(STRETCH, ["I changed my mind, let it beep", [{ kind: "set_exclusions", add: [], remove: ["sound"] }]]);
    expect(r.out).toEqual([]);
    expect(r.on).toContain("alarm-sound");
    expect(r.rules[0].does).toEqual(["message", "sound"]);
  });
  it("a baby that sleeps lifts nothing", async () => {
    const r = await talk(STRETCH, ["make it blue, my baby sleeps here", [{ kind: "set_exclusions", add: [], remove: ["sound"] }, { kind: "set_color", hex: "#0000ff" }]]);
    expect(r.out).toEqual(["sound"]);
  });
  it("thanks changes nothing, whatever the model makes of it", async () => {
    const r = await talk(STRETCH, ["thanks, that's perfect!", [feats("reminders", "face")]]);
    expect(r.on).toEqual(["clock"]);
  });
  it("a wish for coffee alone builds nothing, and says why", async () => {
    const r = await talk(["make me a robot that brews coffee", [feats("clock"), { kind: "cannot", wishes: ["brew coffee"] }], "", { features: [], unsupported: ["brews coffee"] }]);
    expect(r.on).toEqual([]);
    expect(r.text).toMatch(/can't build "brews coffee"/);
  });
  it("says one wish once, and never their printer", async () => {
    const r = await talk(["a clock that also shows the weather, I don't own a 3D printer", [feats("clock"), { kind: "cannot", wishes: ["show the weather", "print the body myself"] }], "", { unsupported: ["shows the weather"] }]);
    expect(r.text.match(/weather/g)).toHaveLength(1);
    expect(r.text).not.toMatch(/print the body myself/);
  });
  it("words beside timed messages are not called reminders without a time", async () => {
    const r = await talk(["pills at 8, 14 and 20 every day, loud please", ["08:00", "14:00", "20:00"].map((t) => at(t, "Time for your pills!"))]);
    expect(r.rules).toHaveLength(3);
    expect(r.text).not.toMatch(/gave no time/);
  });
  it("speaks when asked, though the model says it was ruled out for good", async () => {
    const r = await talk(STRETCH, ["make it say the reminder out loud", [{ kind: "cannot", wishes: ["say the reminder out loud"] }], "I can't add that here, because you ruled out sound for this bot for good."]);
    expect(r.on).toEqual(["clock", "speech"]); // "the reminder" is the message it has, not a new part
    expect(r.out).toEqual(["buzzer"]); // speaking is fine again, beeping was not asked for
    expect(r.text).not.toMatch(/can't add/);
  });
  it("asking whether it could speak still changes nothing", async () => {
    const r = await talk(STRETCH, ["why can't it say it out loud?", [{ kind: "cannot", wishes: ["say it out loud"] }], "You asked for no sound."]);
    expect(r.on).toEqual(["clock"]);
    expect(r.out).toEqual(["sound"]);
  });
  it("a wish is something wanted, not a remark about what is missing", async () => {
    const r = await talk(["a robot with a camera that says hi", [feats("speech"), { kind: "cannot", wishes: ["a camera", "it can't see me"] }]]);
    expect(r.text).toMatch(/can't build "a camera" yet/);
    expect(r.text).not.toMatch(/see me/);
  });
  it("a size asked for in the first message is answered", async () => {
    const size = (v: number) => (["width", "depth", "height"] as const).map((param): Edit => ({ kind: "set_size", param, value: v }));
    const small = await talk(["a tiny desk clock, no bigger than 7 cm in any direction", [feats("clock"), ...size(70)]]);
    expect(small.text).toMatch(/It is 111.5 × 84 × 70 mm\. That is as small as the parts inside allow\./);
    const wide = await talk(["a mint green clock, 12 cm wide", [feats("clock"), { kind: "set_size", param: "width", value: 120 }]]);
    expect(wide.text).toMatch(/It is 120 × 104 × 58 mm\./);
    expect(wide.text).not.toMatch(/as small as/);
    expect((await talk(CLOCK)).text).not.toMatch(/ mm/);
  });
  it("the words they give for a message keep their exclamation mark", async () => {
    const r = await talk(STRETCH, ["the text should say Up you get!", [at("15:00", "Up you get!", WORK)]]);
    expect(r.rules[0].text).toBe("Up you get!");
  });
  it("never says a silent design speaks", async () => {
    const r = await talk(CLOCK, ["can you connect it to Alexa?", [], "No, it can't work with Alexa. It can show the time and speak on its own."]);
    expect(r.text).toBe("No, it can't work with Alexa.");
  });
});

it("a dark colour keeps its name", () => {
  expect(["#1e3a24", "#111111", "#9ca3af", "#1f3864", "#ffb6c1", "#f4efe6"].map(colourName)).toEqual(["dark green", "black", "grey", "dark blue", "pink", "white"]);
});

describe("a voice without ears", () => {
  it("speaks and has no microphone", async () => {
    const r = await talk(["a clock that talks but has no microphone", [feats("clock", "speech")]]);
    expect(r.on).toContain("speech");
    expect(r.on).not.toContain("voice");
    expect(r.text).toMatch(/no microphone/);
  });
});
