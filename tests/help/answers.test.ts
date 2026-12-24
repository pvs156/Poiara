import { expect, it } from "vitest";
import { hydrationReminder } from "@/behavior/preset";
import { answersFor } from "@/help/answers";
import type { FeatureId } from "@/model/ids";
import type { ProjectDoc } from "@/model/project";
import { designWith } from "../v1/_kit/docs";

const SETS: FeatureId[][] = [["face", "dismiss-button"], ["face", "alarm-sound"], ["clock", "alarm-sound", "dismiss-button"], ["clock", "speech"], ["face", "voice"]];

it("every check the last step can ask has its own words in Help", () => {
  for (const set of SETS) {
    const d = { ...designWith(set), behavior: { rules: [hydrationReminder("water"), hydrationReminder("tea")] } } as ProjectDoc;
    const list = answersFor(d, "test");
    expect(list.length).toBeGreaterThan(0);
    for (const a of list) expect(a.question, set.join()).toMatch(/\w/);
    expect(new Set(list.map((a) => a.question)).size, set.join()).toBe(list.length);
  }
});
it("Wi-Fi help says what the robot now does by itself, and how to change the network", () => {
  const all = answersFor(designWith(["clock"]), "wifi").flatMap((a) => a.fixes).join(" ");
  expect(all).toMatch(/Unplug the robot and plug it in again/);
  expect(all).toMatch(/plug it in three times/i);
});
