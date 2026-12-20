import { describe, it, expect } from "vitest";
import { mapPromptRules, withDependencies } from "@/ai/mapPrompt";

describe("speech and voice features", () => {
  it("voice pulls in speech, reminders and the button", () => {
    expect(withDependencies(["voice"])).toEqual(expect.arrayContaining(["voice", "speech", "reminders", "clock", "dismiss-button"]));
  });
  it("rules map spoken words to the new features", () => {
    expect(mapPromptRules("a bot that speaks my reminders out loud").features).toContain("speech");
    expect(mapPromptRules("a clock I can ask with my voice").features).toContain("voice");
  });
});
