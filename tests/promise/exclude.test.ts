import { describe, expect, it } from "vitest";
import { resolveFeatures } from "@/derive/resolve";
import { statedExclusions } from "@/intake/exclude";

const ruledOut = (s: string) => statedExclusions(s).exclude.map((e) => e.what);

describe("what a sentence rules out", () => {
  it.each([
    ["Make a silent retro TV that reminds me to stretch. No buzzer, no voice, no motion.", ["sound", "buzzer", "voice", "motion"]],
    ["a clock with no buzzer, voice or motion", ["buzzer", "voice", "motion"]],
    ["a clock without sound", ["sound"]],
    ["I don't want any noise", ["sound"]],
    ["it shouldn't make any noise", ["sound"]],
    ["a pod that doesn’t beep and has no moving parts", ["motion"]],
    ["remove the buzzer", ["buzzer"]],
    ["get rid of the speaker and the button", ["voice", "button"]],
    ["a quiet little robot for my desk", ["sound"]],
    ["no sound. Actually, sound is fine", []],
    ["a bot with no sound and a nodding head", ["sound"]],
  ])("%s", (s, want) => expect(ruledOut(s).filter((x) => want.includes(x))).toEqual(want));

  it.each(["a clock for my quiet office", "a bot with quiet hours", "it should not be silent", "no wifi at my desk", "a talking robot with a button", "I have no printer", "don't let me forget the alarm"])("nothing in: %s", (s) => expect(ruledOut(s)).toEqual([]));

  it("keeps what is wanted beside it", () => {
    expect(ruledOut("a bot with no sound and a nodding head")).toEqual(["sound"]);
    expect(statedExclusions("a silent clock, no motion").rest).toMatch(/clock/);
    expect(statedExclusions("a silent clock, no motion").rest).not.toMatch(/silent|motion/);
  });
  it("says what is allowed again", () => expect(statedExclusions("sound is fine").allow).toEqual(["sound"]));
});

describe("the resolver", () => {
  it("leaves the default alarm out of reminders when sound is ruled out", () => {
    expect(resolveFeatures(["reminders"])).toEqual({ features: ["clock", "reminders", "alarm-sound", "dismiss-button"], dropped: [] });
    expect(resolveFeatures(["reminders"], ["sound"])).toEqual({ features: ["clock", "reminders", "dismiss-button"], dropped: [] });
  });
  it("drops a feature whose need is ruled out, and says which", () => {
    expect(resolveFeatures(["voice", "clock"], ["sound"])).toEqual({ features: ["clock"], dropped: [{ id: "voice", by: "sound" }] });
    expect(resolveFeatures(["reminders"], ["button"])).toEqual({ features: [], dropped: [{ id: "reminders", by: "button", needs: "dismiss-button" }] });
  });
});
