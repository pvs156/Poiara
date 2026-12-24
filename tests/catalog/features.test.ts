import { describe, it, expect } from "vitest";
import { FEATURES, SPEECH_SERVER_LINE, usesSpeechServer } from "@/catalog/features";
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

describe("what leaves the bot", () => {
  it("speech says its reminder text goes to Cloudflare, and isn't kept", () => {
    expect(FEATURES.speech.description).toBe(
      "Says your reminders and answers out loud through a small speaker. Reminder text is sent to Poiara's server and the AI services it uses (Cloudflare) to be turned into speech. Poiara doesn't keep it.",
    );
  });
  it("voice says the recording goes to Cloudflare and OpenRouter, and isn't kept", () => {
    expect(FEATURES.voice.description).toBe(
      "Hold the button and ask for a reminder, the time or your next reminder. While you hold the button, your voice is recorded and sent to Poiara's server and the AI services it uses (Cloudflare, and an AI model through OpenRouter) to be understood. Poiara doesn't keep it.",
    );
  });
  it("the server line applies only to designs with speech or voice", () => {
    expect(SPEECH_SERVER_LINE).toBe("This bot uses Poiara's server for speech. Without Wi-Fi it still shows reminders and chimes.");
    expect(usesSpeechServer(["speech"])).toBe(true);
    expect(usesSpeechServer(["voice"])).toBe(true);
    expect(usesSpeechServer(["clock", "face"])).toBe(false);
  });
});
