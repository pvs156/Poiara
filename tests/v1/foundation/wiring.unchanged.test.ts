/**
 * The wired-in contracts change nothing for a design that does not use them: one with no behavior, no substitutes
 * and no purchases gets what the app produced before V1. (What they change for a design that does use them is
 * proven with injected fakes in wiring.settings.test.ts and wiring.substitutes.test.ts.)
 */
import { describe, it, expect } from "vitest";
import { settingsFor, encodeSettings, crc32 } from "@/firmware/settings";
import { deriveFor, restyle } from "@/derive/design";
import { selectParts } from "@/derive/selectParts";
import { assignPins } from "@/derive/assignPins";
import { allowedFeatures } from "@/geometry/styles";
import { upgradeSaved } from "@/model/upgradeParts";
import { upgradeScreen } from "@/model/upgradeScreen";
import { withDependencies } from "@/ai/mapPrompt";
import { newProject, type ProjectDoc } from "@/model/project";
import type { FeatureId, StyleId } from "@/model/ids";
import { designWith } from "../_kit/docs";
import { GOOD } from "../_kit/fields";

// The settings JSON and image checksums as they were before the V1 foundation.
const PINNED: [ProjectDoc, Parameters<typeof settingsFor>[1], string, string][] = [
  [
    designWith(["clock", "face", "nod", "reminders", "alarm-sound", "dismiss-button"], "rounded-cube", "a cute desk robot that nods"),
    { timeZone: "Europe/London" },
    '{"features":["clock","reminders","face","alarm-sound","dismiss-button","nod"],"pins":{"sda":-1,"scl":-1,"buzzer":4,"button":5,"servo":6,"tft":{"sck":12,"mosi":11,"cs":10,"dc":13,"rst":14,"bl":21}},"tz":"GMT0BST,M3.5.0/1,M10.5.0","name":"a cute desk robot that n","nod":{"min":70,"max":110,"every":0},"blink":5,"body":"rounded-cube","display":"ips-2.4"}',
    "74a75ed0",
  ],
  [
    designWith(["clock", "face", "speech", "voice"], "pod", "  pod that talks  "),
    { timeZone: "Asia/Kolkata", server: "https://poiara.example", device: "k".repeat(43) },
    '{"features":["clock","reminders","face","alarm-sound","dismiss-button","speech","voice"],"pins":{"sda":-1,"scl":-1,"buzzer":-1,"button":5,"servo":-1,"tft":{"sck":12,"mosi":11,"cs":10,"dc":13,"rst":14,"bl":21},"amp":{"bclk":15,"lrc":16,"din":17},"mic":{"sck":39,"ws":40,"sd":41}},"tz":"IST-5:30","name":"pod that talks","nod":{"min":70,"max":110,"every":0},"blink":5,"body":"pod","display":"ips-2.4","server":"https://poiara.example","device":"kkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkk"}',
    "a32c708a",
  ],
  [
    designWith(["clock"], "retro-tv", ""),
    undefined,
    '{"features":["clock"],"pins":{"sda":-1,"scl":-1,"buzzer":-1,"button":-1,"servo":-1,"tft":{"sck":12,"mosi":11,"cs":10,"dc":13,"rst":14,"bl":21}},"tz":"UTC0","name":"Poiara","nod":{"min":70,"max":110,"every":0},"blink":5,"body":"retro-tv","display":"ips-2.4"}',
    "201455d9",
  ],
];

describe("settingsFor without the new options", () => {
  it.each(PINNED.map((p, i) => [i, ...p] as const))("design %i: the settings image is byte-identical to before", (_i, doc, opts, json, crc) => {
    const s = settingsFor(doc, opts);
    expect(JSON.stringify(s)).toBe(json);
    expect(crc32(encodeSettings(s)).toString(16)).toBe(crc);
  });
  it("the V1 fields other than behavior never reach the image: a design carrying all of them gives the same one", () => {
    const [doc, opts, json] = PINNED[0];
    const { behavior: _behavior, ...others } = GOOD;
    void _behavior;
    expect(Object.keys(others)).toHaveLength(10);
    expect(JSON.stringify(settingsFor({ ...doc, ...others }, opts))).toBe(json);
  });
});

describe("deriving parts for a design with no substitutes", () => {
  const cases: [FeatureId[], StyleId][] = [
    [["clock", "face"], "rounded-cube"],
    [["clock", "face", "nod", "reminders"], "retro-tv"],
    [["clock", "face", "speech", "voice"], "pod"],
  ];
  it.each(cases)("%j in %s: parts and pins are exactly selectParts and assignPins", (features, styleId) => {
    const start = newProject("x");
    const doc = { ...start, ...restyle(start, styleId).patch };
    const parts = selectParts(allowedFeatures(styleId, withDependencies(features)), styleId);
    const change = deriveFor(doc, features, styleId);
    expect(change.refusals).toEqual([]);
    expect(change.patch.parts).toEqual(parts);
    expect(change.patch.pins).toEqual(assignPins(parts));
    const again = restyle({ ...doc, ...change.patch }, styleId);
    expect(again.patch.parts).toEqual(parts);
  });
});

describe("load-time upgrades with no purchases and no substitutes", () => {
  const NOW = "2026-12-21T12:00:00.000Z";
  it("an unbuilt design on the old screen still moves to the 2.4-inch one", () => {
    const doc = designWith(["clock", "face"]);
    const old: ProjectDoc = { ...doc, parts: doc.parts.map((l) => (l.partId === "ips-2.4-st7789" ? { ...l, partId: "ips-1.69-st7789" as const } : l)) };
    old.pins = assignPins(old.parts);
    const up = upgradeScreen(old, NOW);
    expect(up).not.toBe(old);
    expect(up.parts.map((l) => l.partId)).toContain("ips-2.4-st7789");
    expect(up.screenUpgradedAt).toBe(NOW);
    expect(upgradeSaved(old, NOW).parts).toEqual(up.parts);
  });
  it("a current design is returned as it is", () => {
    const doc = designWith(["clock", "face", "nod"]);
    expect(upgradeSaved(doc, NOW)).toBe(doc);
    expect(upgradeSaved({ ...doc, ...GOOD, sourcing: undefined, substitutes: undefined }, NOW).parts).toEqual(doc.parts);
  });
});
