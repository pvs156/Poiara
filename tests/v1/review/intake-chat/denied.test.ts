/** What the person says the bot is not, in the short forms people type. */
import { describe, it, expect } from "vitest";
import { mapPromptRules } from "@/ai/mapPrompt";
import { deriveFor } from "@/derive/design";
import { newProject } from "@/model/project";

describe("words that deny a feature", () => {
  it.each([
    "a reminder bot that isn't loud",
    "a reminder bot that isnt loud",
    "a reminder bot that isn’t loud",
    "a reminder bot that isn't too loud",
    "a reminder bot that is not very loud",
    "reminders that aren't loud",
    "reminders that won't be loud",
  ])("%s: no speech, no amplifier and no speaker", (s) => {
    const { features } = mapPromptRules(s);
    expect(features).toEqual(["clock", "reminders", "alarm-sound", "dismiss-button"]);
    const parts = deriveFor(newProject(""), features, "rounded-cube").patch.parts!.map((p) => p.partId);
    expect(parts).not.toContain("amp-max98357a");
    expect(parts).not.toContain("speaker-28mm");
  });
  it("neither … nor denies both", () => {
    expect(mapPromptRules("a clock with neither sound nor a face").features).toEqual(["clock"]);
    expect(mapPromptRules("a clock with no sound nor face").features).toEqual(["clock"]);
  });
  it("what isn't denied stays", () => {
    expect(mapPromptRules("a loud clock that isn't cute").features).toEqual(["clock", "speech"]);
    expect(mapPromptRules("a bot that isn't just a clock").features).toEqual(["clock"]);
  });
});
