/** Which settings come from the design and which stay the bot's own. Pure. */
import { describe, it, expect } from "vitest";
import { mergeSettings, ownValues } from "@/firmware/merge";
import { settingsFor, type BotSettings } from "@/firmware/settings";
import { KEY, LONDON, NODDER, NYC, POD } from "./fixtures";

const design = settingsFor(NODDER, { name: "Nodder", tz: NYC });
const found: BotSettings = { ...settingsFor(POD, { name: "Rosie", tz: LONDON, blink: 9 }), nod: { min: 80, max: 100, every: 60 }, device: KEY, server: "https://poiara.example" };

describe("mergeSettings", () => {
  it("keeping: name, time zone, blink and nod are the bot's; features, pins, display and body are the design's", () => {
    const m = mergeSettings(design, found, true);
    expect(m).toEqual({ ...design, name: "Rosie", tz: LONDON, blink: 9, nod: { min: 80, max: 100, every: 60 } });
    expect([m.features, m.pins, m.display, m.body]).toEqual([design.features, design.pins, design.display, design.body]);
  });
  it("not keeping, or nothing found: the design's values", () => {
    expect(mergeSettings(design, found, false)).toEqual(design);
    expect(mergeSettings(design, null, true)).toEqual(design);
  });
  it("never takes the key or the server from what was found", () => {
    expect(JSON.stringify(mergeSettings(design, found, true))).not.toMatch(/"device"|"server"/);
  });
  it("nod is clamped to the safe angles, whoever it comes from", () => {
    expect(mergeSettings(design, { ...found, nod: { min: 10, max: 170, every: 5 } }, true).nod).toEqual({ min: 70, max: 110, every: 5 });
    expect(mergeSettings({ ...design, nod: { min: 10, max: 170, every: 0 } }, found, false).nod).toEqual({ min: 70, max: 110, every: 0 });
  });
  it("a value the bot could not use is not carried over, field by field", () => {
    const broken = { name: 7, tz: "", blink: "x", nod: { min: 80 } } as unknown as BotSettings;
    expect(mergeSettings(design, broken, true)).toEqual(design);
    expect(mergeSettings(design, { ...broken, name: "Rosie" }, true)).toEqual({ ...design, name: "Rosie" });
  });
});

describe("ownValues: what the robot is recorded as having of its own", () => {
  it("the kept values that differ from the design's, and those that were its own before", () => {
    const merged = mergeSettings(design, { ...found, tz: NYC }, true);
    expect(ownValues(design, merged, {})).toEqual({ name: "Rosie", blink: 9, nod: { min: 80, max: 100, every: 60 } });
    expect(ownValues(design, merged, { tz: NYC })).toEqual({ name: "Rosie", tz: NYC, blink: 9, nod: { min: 80, max: 100, every: 60 } });
    expect(ownValues(design, design, {})).toEqual({});
  });
});
