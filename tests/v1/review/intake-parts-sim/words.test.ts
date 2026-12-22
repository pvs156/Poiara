/** The rules' reading of a first sentence: a longer word is not the feature it starts with, and what a feature's own words ask for beside it is listed. */
import { describe, it, expect } from "vitest";
import { mapPromptRules } from "@/ai/mapPrompt";
import { chatRules } from "@/chat/rules";
import { designWith } from "../../_kit/docs";

describe("words that only look like a feature", () => {
  it.each([
    "A headphone stand",
    "a tape dispenser",
    "a pressure gauge",
    "an eyeglass holder",
    "a mic stand",
    "a watch stand",
    "a cute lamp",
    "a ring light",
    "a motion sensor",
    "a motion-activated light",
    "a white noise machine",
    "a bot that waters my plants on schedule",
    "a scheduled cat feeder",
    "something that feeds my cat every 4 hours",
  ])("%s: nothing Poiara can build, and it is listed", (s) => {
    expect(mapPromptRules(s)).toMatchObject({ features: [], unsupported: [s] });
  });
  it.each([
    ["two clocks", "clock"],
    ["a bot that nodded", "nod"],
    ["a talking bot", "speech"],
    ["it beeps", "alarm-sound"],
    ["a buzzer", "alarm-sound"],
    ["an hourly chime", "clock"],
    ["a smiley", "face"],
    ["a desk-clock", "clock"],
    ["a voice-controlled bot", "voice"],
    ["a cute robot", "face"],
    ["a cute pet", "face"],
    ["a bot that keeps me on schedule", "reminders"],
    ["a clock that chimes every hour", "clock"],
    ["a schedule for my day", "reminders"],
  ] as const)("%s still names %s", (s, id) => {
    expect(mapPromptRules(s).features).toContain(id);
    expect(mapPromptRules(s).unsupported).toEqual([]);
  });
  it("the same words on a design with parts add nothing", () => {
    const doc = designWith(["clock"]);
    for (const s of ["add a headphone stand", "add a tape dispenser", "add a mic stand"]) expect(chatRules(s, doc).edits, s).toEqual([]);
    expect(chatRules("add a mic", doc).edits).toEqual([{ kind: "set_features", add: expect.arrayContaining(["voice"]), remove: [] }]);
  });
});

describe("what is asked for beside a feature, in the same words", () => {
  it.each([
    ["A bluetooth speaker", "speech", ["bluetooth"]],
    ["battery powered clock", "clock", ["battery powered"]],
    ["a clock that is battery-powered and has a face", "clock", ["is battery-powered"]],
    ["a solar powered clock", "clock", ["solar powered"]],
    ["a waterproof clock", "clock", ["waterproof"]],
    ["a touchscreen clock", "clock", ["touchscreen"]],
    ["a weather clock", "clock", ["weather"]],
    ["a clock radio", "clock", ["radio"]],
    ["a projector clock", "clock", ["projector"]],
    ["a clock lamp", "clock", ["lamp"]],
    ["a clock light", "clock", ["light"]],
    ["I want to have a waterproof clock", "clock", ["waterproof"]],
    ["a wireless bluetooth speaker", "speech", ["wireless bluetooth"]],
    ["a solar weather clock", "clock", ["solar weather"]],
    ["a radio countdown clock", "clock", ["a countdown or pomodoro timer", "radio"]],
    ["play my music on a speaker", "speech", ["music"]],
  ] as const)("%s", (s, id, unsupported) => {
    const r = mapPromptRules(s);
    expect(r.features).toContain(id);
    expect(r.unsupported).toEqual(unsupported);
  });
  it.each([
    "a light blue clock",
    "an old radio style clock",
    "a clock to stand on my desk",
    "a clock for a football fan",
    "a non battery powered clock",
    "a wooden alarm clock with big numbers on the face",
    "a clock without bluetooth",
    "reminders to charge my bluetooth headphones",
    "a clock for my solar powered cabin",
  ])("nothing is left out of: %s", (s) => {
    const r = mapPromptRules(s);
    expect(r.features.length).toBeGreaterThan(0);
    expect(r.unsupported).toEqual([]);
  });
});
