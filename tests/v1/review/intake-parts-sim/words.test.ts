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
