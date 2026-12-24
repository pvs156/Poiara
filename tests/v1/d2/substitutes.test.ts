/** Item 6: the registry of approved alternatives, the screen's placement rule, and how a swap enters a parts list. */
import { describe, it, expect } from "vitest";
import { getPart } from "@/catalog/parts";
import { SUBSTITUTES, partWord, substituteFor, type SubstituteOption } from "@/catalog/substitutes";
import { applyEdits } from "@/chat/edits";
import { assignPins } from "@/derive/assignPins";
import { deriveFor, restyle } from "@/derive/design";
import { olderParts as selectParts } from "../_kit/docs";
import { fitIssuesFor, placementsFor } from "@/geometry/fit";
import { allowedFeatures } from "@/geometry/styles";
import { FEATURE_IDS, PART_IDS, STYLE_IDS, type FeatureId } from "@/model/ids";
import { upgradeSaved } from "@/model/upgradeParts";
import type { ProjectDoc } from "@/model/project";
import { SubstitutesSchema } from "@/model/v1/substitutes";
import { applySubstitutes } from "@/substitution/apply";
import { olderWith as designWith, saved } from "../_kit/docs";

const BIG = "ips-2.4-st7789" as const;
const SMALL = "ips-1.69-st7789" as const;
const NOW = "2026-12-21T12:00:00.000Z";
const SWAP = [{ from: BIG, to: SMALL, at: NOW }];
const ids = (parts: ProjectDoc["parts"]) => parts.map((l) => l.partId);

/** The same design with the swap made, as a re-derive makes it. */
function swapped(features: FeatureId[], styleId: (typeof STYLE_IDS)[number]): ProjectDoc {
  const doc = { ...designWith(features, styleId), substitutes: SWAP };
  return { ...doc, ...deriveFor(doc, doc.features.map((f) => f.id), styleId).patch };
}

describe("the registry", () => {
  it("has the one approved entry, labelled as not built and tested", () => {
    expect(SUBSTITUTES).toHaveLength(1);
    expect(SUBSTITUTES[0]).toMatchObject({ from: BIG, to: SMALL, label: "Alternative screen. Not built and tested.", evidence: "datasheet" });
    expect(SUBSTITUTES[0].note).toMatch(/smaller/i);
    expect(substituteFor(BIG)).toBe(SUBSTITUTES[0]);
  });
  it.each(PART_IDS.filter((id) => id !== BIG))("%s has no entry, and says why in words of its own", (id) => {
    const reason = substituteFor(id);
    expect(typeof reason).toBe("string");
    expect(reason).toContain(`No approved alternative yet for the ${partWord(id)}.`);
    expect((reason as string).length).toBeGreaterThan(60);
  });
  it("the amplifier's reason says to buy the exact module and why", () => {
    expect(substituteFor("amp-max98357a")).toBe("No approved alternative yet for the amplifier board. Buy the exact module; the print and wiring are made for it.");
  });
  it("reads an injected list, and an emptied list leaves the screen with a reason too", () => {
    const made: SubstituteOption = { from: "buzzer-passive-12mm", to: "speaker-28mm", label: "Made up", evidence: "datasheet", note: "Only here." };
    expect(substituteFor("buzzer-passive-12mm", [made])).toBe(made);
    expect(substituteFor(BIG, [])).toContain("No approved alternative yet for the 2.4-inch screen.");
  });
});

describe("the 1.69-inch screen's placement rule", () => {
  it("is the 2.4-inch screen's rule, and the part stays unapproved", () => {
    expect(getPart(SMALL).placement).toEqual(getPart(BIG).placement);
    expect(getPart(SMALL).approved).toBe(false);
  });
  it("no new design ever picks it: every feature alone and all together, on every body", () => {
    for (const style of STYLE_IDS)
      for (const f of [...FEATURE_IDS.map((x) => [x]), [...FEATURE_IDS]]) expect(ids(selectParts(allowedFeatures(style, f), style)), `${style} ${f}`).not.toContain(SMALL);
  });
  it.each(STYLE_IDS)("%s: it is placed where the 2.4-inch screen was, and everything fits", (style) => {
    const before = designWith([...FEATURE_IDS], style);
    const after = swapped([...FEATURE_IDS], style);
    const at = (d: ProjectDoc, id: string) => placementsFor(d).find((p) => p.partId === id);
    expect(at(after, SMALL)!.piece).toBe(at(before, BIG)!.piece);
    expect(placementsFor(after)).toHaveLength(placementsFor(before).length);
    expect(fitIssuesFor(after)).toEqual([]);
    expect(after.shell).toEqual(before.shell);
  });
});

describe("applySubstitutes", () => {
  const parts = designWith(["clock", "face", "nod"]).parts;
  it("replaces the line in place, keeping its quantity and its role, and leaves its input alone", () => {
    const copy = saved(parts);
    const out = applySubstitutes(parts, SWAP);
    expect(parts).toEqual(copy);
    expect(out).toEqual(parts.map((l) => (l.partId === BIG ? { ...l, partId: SMALL } : l)));
  });
  it("changes nothing without a swap, for a part that isn't there, or when it is already applied", () => {
    expect(applySubstitutes(parts, undefined)).toBe(parts);
    expect(applySubstitutes(parts, [])).toBe(parts);
    expect(applySubstitutes(parts, [{ from: "mic-inmp441", to: "speaker-28mm", at: NOW }])).toEqual(parts);
    const once = applySubstitutes(parts, SWAP);
    expect(applySubstitutes(once, SWAP)).toEqual(once);
  });
  it("never leaves two lines of one part: a swap to a part the list already has is skipped", () => {
    expect(applySubstitutes(parts, [{ from: BIG, to: "servo-sg90", at: NOW }])).toEqual(parts);
  });
  it("works for a made-up pair too", () => {
    expect(ids(applySubstitutes(parts, [{ from: "servo-sg90", to: "buzzer-passive-12mm", at: NOW }]))).toContain("buzzer-passive-12mm");
  });
});

describe("a swap that is stored on the design", () => {
  const doc = swapped(["clock", "face", "nod"], "rounded-cube");
  it("survives a save and reload, and every load-time upgrade", () => {
    const back = saved(doc);
    expect(upgradeSaved(back, NOW)).toBe(back);
    expect(ids(back.parts)).toContain(SMALL);
  });
  it("survives adding a speaker", () => {
    const next = { ...doc, ...deriveFor(doc, ["clock", "face", "nod", "speech"], "rounded-cube").patch };
    expect(ids(next.parts)).toEqual(expect.arrayContaining([SMALL, "speaker-28mm"]));
    expect(ids(next.parts)).not.toContain(BIG);
    expect(next.pins).toEqual(assignPins(next.parts));
  });
  it("survives a chat edit, in the browser and in the Worker, which share this code", () => {
    const next = applyEdits(doc, [{ kind: "set_features", add: ["voice"], remove: ["nod"] }, { kind: "set_body", styleId: "pod" }]);
    expect(next.refused).toEqual([]);
    expect(ids(next.doc.parts)).toEqual(expect.arrayContaining([SMALL, "mic-inmp441"]));
    expect(next.doc.substitutes).toEqual(SWAP);
  });
  it.each(["retro-tv", "pod"] as const)("survives a change of body to %s", (style) => {
    const next = { ...doc, ...restyle(doc, style).patch };
    expect(ids(next.parts)).toContain(SMALL);
    expect(fitIssuesFor(next)).toEqual([]);
  });
  it("an old saved swap without the new fields still loads; a bad new field is dropped without losing the swap", () => {
    expect(SubstitutesSchema.parse(SWAP)).toEqual(SWAP);
    expect(SubstitutesSchema.parse([{ ...SWAP[0], mark: 7, resized: "yes" }])).toEqual(SWAP);
    expect(SubstitutesSchema.parse([{ ...SWAP[0], mark: "0a1b2c3d", resized: true }])).toEqual([{ ...SWAP[0], mark: "0a1b2c3d", resized: true }]);
  });
});
