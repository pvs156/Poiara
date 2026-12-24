/** Item 6: what a swap would change (worked out without changing anything), the patch that makes it, and the way back. */
import { describe, it, expect } from "vitest";
import { bomCsv } from "@/derive/selectParts";
import { assignPins, pinTable, wiringSvg } from "@/derive/assignPins";
import { deriveFor, restyle } from "@/derive/design";
import { settingsFor } from "@/firmware/settings";
import { placementsFor } from "@/geometry/fit";
import { buildGuide } from "@/guide/steps";
import { shownDone, stepFingerprint, tick } from "@/guide/progress";
import type { FeatureId, PartId, StyleId } from "@/model/ids";
import type { ProjectDoc } from "@/model/project";
import { SUBSTITUTES, type SubstituteOption } from "@/catalog/substitutes";
import type { invalidateFor } from "@/commission/invalidate";
import { designMark } from "@/substitution/mark";
import { previewSubstitute, substitutePatch } from "@/substitution/preview";
import { switchBackPatch, unchangedSince } from "@/substitution/switchBack";
import { STYLES } from "@/geometry/styles";
import { olderWith as designWith, saved, LEGACY_DOC } from "../_kit/docs";

const BIG = "ips-2.4-st7789" as const;
const SMALL = "ips-1.69-st7789" as const;
const AT = "2026-12-21T12:00:00.000Z";

const MADE_UP: SubstituteOption[] = [{ from: "buzzer-passive-12mm", to: "speaker-28mm", label: "Made up. Not built and tested.", evidence: "datasheet", note: "Only in this test." }];
const PAIRS: { name: string; registry: SubstituteOption[]; from: PartId; to: PartId }[] = [
  { name: "the approved pair", registry: SUBSTITUTES, from: BIG, to: SMALL },
  { name: "a made-up pair", registry: MADE_UP, from: "buzzer-passive-12mm", to: "speaker-28mm" },
];
const FEATURES: FeatureId[] = ["clock", "face", "nod", "alarm-sound"];
const bot = (style: StyleId = "rounded-cube") => designWith(FEATURES, style);
const ids = (d: ProjectDoc) => d.parts.map((l) => l.partId);
/** Every guide step ticked, as the guide ticks them. */
function allTicked(doc: ProjectDoc): ProjectDoc {
  return buildGuide(doc).reduce((d, s) => ({ ...d, ...tick(d, s, true) }), doc);
}
/** The guide stream's answer is injected everywhere: what its real one unticks is its own business, and not this file's. */
const NOTHING: typeof invalidateFor = () => ({});
const apply = (doc: ProjectDoc, from: PartId, registry: SubstituteOption[], checkpoint: string | null = null, invalidate = NOTHING): ProjectDoc => {
  const p = previewSubstitute(doc, from, registry, { invalidate, at: AT });
  expect(p.refusals).toEqual([]);
  return { ...doc, ...substitutePatch(p, checkpoint) };
};

describe.each(PAIRS)("$name", ({ registry, from, to }) => {
  const doc = bot();
  const p = previewSubstitute(doc, from, registry, { at: AT });

  it("the preview does not change its input", () => {
    const d = allTicked(bot());
    const copy = saved(d);
    previewSubstitute(d, from, registry, { invalidate: () => ({ guide: { ...d.guide, completed: [] } }) });
    expect(saved(d)).toEqual(copy);
  });
  it("the next design has the other part in the same line, its own pins, cleared firmware and the swap recorded", () => {
    expect(p.refusals).toEqual([]);
    expect(p.nextDoc.parts).toEqual(doc.parts.map((l) => (l.partId === from ? { ...l, partId: to } : l)));
    expect(p.nextDoc.pins).toEqual(assignPins(p.nextDoc.parts));
    expect(p.nextDoc.firmware).toEqual({ status: "none", files: {} });
    expect(p.nextDoc.substitutes).toMatchObject([{ from, to, at: AT }]);
  });
  it("the parts list, bom.csv, wiring, settings image, guide and placements all follow", () => {
    const after = apply(doc, from, registry);
    const csv = bomCsv(after.parts, "US");
    expect(csv).not.toBe(bomCsv(doc.parts, "US"));
    expect(pinTable(after.pins)).not.toEqual(pinTable(doc.pins));
    expect(wiringSvg(after.parts, after.pins)).not.toBe(wiringSvg(doc.parts, doc.pins));
    expect(settingsFor(after)).not.toEqual(settingsFor(doc));
    expect(buildGuide(after).map(stepFingerprint)).not.toEqual(buildGuide(doc).map(stepFingerprint));
    expect(placementsFor(after).some((x) => x.partId === to)).toBe(true);
    expect(placementsFor(after).some((x) => x.partId === from)).toBe(false);
  });
  it("only the steps that changed lose their tick, and the preview names exactly those", () => {
    const d = allTicked(bot());
    const steps = buildGuide(d);
    const after = apply(d, from, registry);
    const still = shownDone(after, buildGuide(after));
    const lost = steps.filter((s) => !still.has(s.id)).map((s) => s.id);
    expect(lost).toContain("kit");
    expect(lost).not.toContain("board");
    expect(lost).not.toContain("prep");
    const same = new Set(buildGuide(after).map((s) => `${s.id} ${stepFingerprint(s)}`));
    // The install and Test steps read the same, but the bot still has the settings for the other part.
    const software = (s: { action?: string }) => s.action === "flash" || s.action === "test";
    expect(lost).toEqual(steps.filter((s) => software(s) || !same.has(`${s.id} ${stepFingerprint(s)}`)).map((s) => s.id));
    expect(previewSubstitute(d, from, registry, { invalidate: NOTHING }).stepsToUntick.map((s) => s.id)).toEqual(lost);
    expect(after.guide.completed).toEqual(d.guide.completed);
  });
  it("what invalidateFor returns is applied and named too, and nothing else is touched", () => {
    const d: ProjectDoc = { ...allTicked(bot()), commission: { checks: { "c-1": { status: "pass", source: "person", fp: "f", at: AT } } } };
    const asked: [ProjectDoc, PartId[]][] = [];
    const fake: typeof invalidateFor = (x, partIds) => {
      asked.push([x, partIds]);
      return { guide: { ...x.guide, completed: x.guide.completed.filter((id) => id !== "board") }, commission: { checks: { "c-1": { status: "recheck", source: "person", fp: "f", at: AT } } } };
    };
    const pre = previewSubstitute(d, from, registry, { invalidate: fake });
    expect(asked[0][1]).toEqual([from, to]);
    expect(pre.stepsToUntick.map((s) => s.id)).toContain("board");
    const after = apply(d, from, registry, null, fake);
    expect(after.commission?.checks?.["c-1"]?.status).toBe("recheck");
    expect(shownDone(after, buildGuide(after)).has("board")).toBe(false);
    expect(shownDone(after, buildGuide(after)).has("prep")).toBe(true);
  });
  it("ticks saved before steps were stamped lose only the changed steps too", () => {
    const d = allTicked(bot());
    const old: ProjectDoc = { ...d, guide: { completed: d.guide.completed, current: 2 } };
    const after = apply(old, from, registry);
    const still = shownDone(after, buildGuide(after));
    expect(still.has("kit")).toBe(false);
    expect(still.has("board")).toBe(true);
    expect(after.guide.current).toBe(2);
  });
  it("test answers stay", () => {
    const d: ProjectDoc = { ...bot(), guide: { completed: [], current: 0, tests: { time: { answer: "yes", fp: "x" } } } };
    expect(apply(d, from, registry).guide.tests).toEqual(d.guide.tests);
  });
  it("switching back without a saved version puts the part back and forgets the swap", () => {
    const after = apply(doc, from, registry);
    const back = switchBackPatch(after, after.substitutes![0]);
    expect(back.refusals).toEqual([]);
    const d = { ...after, ...back.patch };
    expect({ parts: d.parts, pins: d.pins, shell: d.shell }).toEqual({ parts: doc.parts, pins: doc.pins, shell: doc.shell });
    expect(saved(d)).not.toHaveProperty("substitutes");
  });
  it("switching back after later edits keeps them", () => {
    const after = apply(doc, from, registry);
    const edited: ProjectDoc = { ...after, shell: { ...after.shell, params: { ...after.shell.params, width: after.shell.params.width + 6, color: "#112233" } }, prompt: "a new sentence" };
    expect(unchangedSince(after, after.substitutes![0])).toBe(true);
    expect(unchangedSince(edited, edited.substitutes![0])).toBe(false);
    const d = { ...edited, ...switchBackPatch(edited, edited.substitutes![0]).patch };
    expect(ids(d)).toEqual(ids(doc));
    expect(d.shell).toEqual(edited.shell);
    expect(d.prompt).toBe("a new sentence");
  });
});

describe("the screen swap, in the words and numbers the builder sees", () => {
  const doc = bot();
  const p = previewSubstitute(doc, BIG);
  it("sizes, mounting, pins, wiring, software and price", () => {
    expect(p.size).toEqual({ before: [70, 43, 4.6], after: [31.5, 39, 4.5] });
    expect(p.bodyNote).toBeNull();
    expect(p.mounting.before).toBe("Behind the window in the head, held by printed rails. Window 49 × 36.7 mm. Pins on the left, seen from the front.");
    expect(p.mounting.after).toBe("Behind the window in the head, held by printed rails. Window 28 × 32.6 mm. Pins at the top.");
    expect(p.connectorPins.after).toEqual(["VCC", "GND", "SCL", "SDA", "RES", "DC", "CS", "BLK"]);
    expect(p.connectorPins.before).toEqual(p.connectorPins.after);
    expect(p.pinChanges).toEqual([]);
    expect(p.settingsChange).toEqual({ before: "ips-2.4", after: "ips-1.69" });
    expect(p.priceDeltaCents).toBe(-200);
    expect(p.affectedPieces).toEqual(["head", "frame"]);
  });
  it("says that the catalogue has no current figure for the new screen", () => {
    expect(p.powerUnknown).toBe(true);
    expect(previewSubstitute(doc, "buzzer-passive-12mm", MADE_UP).powerUnknown).toBe(false);
  });
  it("the wiring uses the new part id with the same GPIOs, and the settings image names the new screen", () => {
    const after = apply(doc, BIG, SUBSTITUTES);
    const wires = (d: ProjectDoc, id: PartId) => d.pins.filter((x) => x.partId === id).map((x) => [x.partPin, x.boardPin, x.color]);
    expect(wires(after, SMALL)).toEqual(wires(doc, BIG));
    expect(settingsFor(after).display).toBe("ips-1.69");
    expect(settingsFor(after).pins.tft).toEqual(settingsFor(doc).pins.tft);
    expect(bomCsv(after.parts, "US")).toContain("1.69");
    expect(bomCsv(after.parts, "US")).not.toContain("320×240");
    const step = buildGuide(after).find((s) => s.id === "display")!;
    expect(step.needs).toEqual(['1.69" colour screen']);
    expect(step.instructions.join(" ")).toContain("pins at the top");
  });
  it("names a wire that moves", () => {
    const moved = previewSubstitute(doc, "buzzer-passive-12mm", MADE_UP).pinChanges;
    expect(moved).toContainEqual({ pin: "buzzer +", before: "GPIO4", after: null });
  });
  it("the note that the design moved to the bigger screen goes away with that screen", () => {
    const d = { ...doc, screenUpgradedAt: AT };
    expect(apply(d, BIG, SUBSTITUTES).screenUpgradedAt).toBeUndefined();
    expect(apply(d, "buzzer-passive-12mm", MADE_UP).screenUpgradedAt).toBe(AT);
  });
  it.each(["rounded-cube", "retro-tv", "pod"] as const)("%s takes it without changing size", (style) => {
    const q = previewSubstitute(bot(style), BIG);
    expect(q.refusals).toEqual([]);
    expect(q.nextDoc.shell).toEqual(bot(style).shell);
  });
});

describe("refusals: nothing can be applied", () => {
  const refused = (doc: ProjectDoc, from: PartId, registry?: SubstituteOption[]) => {
    const q = previewSubstitute(doc, from, registry);
    expect(q.refusals.length).toBeGreaterThan(0);
    expect(q.nextDoc).toBe(doc);
    expect(substitutePatch(q, null)).toEqual({});
    return q;
  };
  it("a part with no entry: the reason", () => {
    expect(refused(bot(), "amp-max98357a").refusals[0]).toContain("No approved alternative yet for the amplifier board.");
  });
  it("a part the design doesn't have, and a swap to one it already has", () => {
    expect(refused(designWith(["clock"]), "buzzer-passive-12mm", MADE_UP).refusals[0]).toBe("This design doesn't use the buzzer.");
    expect(refused(bot(), BIG, [{ ...MADE_UP[0], from: BIG, to: "servo-sg90" }]).refusals[0]).toBe("This design already has the SG90 servo.");
  });
  it("a bot built with the older layout", () => {
    expect(refused({ ...bot(), layout: "legacy" }, BIG).refusals[0]).toMatch(/older body/);
    refused(saved(LEGACY_DOC) as unknown as ProjectDoc, "oled-1.3-sh1106", [{ ...MADE_UP[0], from: "oled-1.3-sh1106", to: SMALL }]);
  });
  it("a part that does not fit even in the largest body, with the fit check's own words", () => {
    // The Pod's window sits high: with a very flat body the bigger screen can never fit.
    const flat = { ...bot("pod"), shell: { styleId: "pod" as const, params: { ...STYLES.pod.defaults, height: 45, width: 60, depth: 60 } } };
    const q = refused(flat, BIG);
    expect(q.fitIssues.length).toBeGreaterThan(0);
    expect(q.refusals).toEqual(q.fitIssues);
  });
  it("a budget that is used up, in the budget's own words", () => {
    const crowded = { ...bot(), parts: bot().parts.map((l) => (l.partId === "servo-sg90" ? { ...l, qty: 40 } : l)) };
    expect(refused(crowded, BIG).refusals).toContain("This draws more than a 3A adapter can give.");
  });
  it("a fifth swap: a design keeps at most four", () => {
    const pair = { from: "mic-inmp441" as const, to: "speaker-28mm" as const, at: AT };
    expect(refused({ ...bot(), substitutes: [pair, pair, pair, pair] }, BIG).refusals[0]).toMatch(/four swaps/);
  });
});

describe("a body that has to grow", () => {
  const BACK: SubstituteOption[] = [{ from: SMALL, to: BIG, label: "Bigger", evidence: "datasheet", note: "Only in this test." }];
  const small = () => {
    const d = apply(designWith(["clock", "face"]), BIG, SUBSTITUTES);
    // Narrow enough for the small screen and not for the big one.
    return { ...d, substitutes: undefined, shell: { ...d.shell, params: { ...d.shell.params, headHeight: 46 } } };
  };
  it("says so, resizes, remembers it, and asks for every piece again", () => {
    const d = small();
    const p = previewSubstitute(d, SMALL, BACK);
    expect(p.refusals).toEqual([]);
    expect(p.bodyNote).toMatch(/^Body grew \d+% to fit /);
    expect(p.nextDoc.shell.params.headHeight).toBeGreaterThan(d.shell.params.headHeight);
    expect(p.nextDoc.substitutes![0].resized).toBe(true);
    expect(p.affectedPieces).toEqual(["body", "head", "neck", "back", "frame"]);
  });
  it("switching back to a bigger part grows the body when it must, and is refused when it can't", () => {
    const d = { ...small(), substitutes: [{ from: BIG, to: SMALL, at: AT }] };
    const grown = { ...d, ...switchBackPatch(d, d.substitutes[0]).patch };
    expect(ids(grown)).toContain(BIG);
    expect(grown.shell.params.headHeight).toBeGreaterThan(46);
    const flat: ProjectDoc = { ...d, ...restyle(d, "pod").patch };
    const tiny = { ...flat, shell: { ...flat.shell, params: { ...flat.shell.params, height: 45, width: 60, depth: 60 } } };
    const no = switchBackPatch(tiny, tiny.substitutes![0]);
    expect(no.refusals.length).toBeGreaterThan(0);
    expect(no.patch).toEqual({});
  });
});

describe("designMark", () => {
  const d = apply(bot(), BIG, SUBSTITUTES, "v-1");
  it("is the same after a save, whatever the key order, and ignores the swap's own record and progress", () => {
    const flipped = Object.fromEntries(Object.entries(saved(d)).reverse()) as unknown as ProjectDoc;
    expect(designMark(flipped)).toBe(designMark(d));
    expect(designMark({ ...d, substitutes: undefined })).toBe(designMark(d));
    expect(designMark({ ...d, guide: { completed: ["kit"], current: 1 }, region: "GB" })).toBe(designMark(d));
    expect(d.substitutes![0]).toMatchObject({ checkpoint: "v-1", mark: designMark(d) });
  });
  it("changes with a colour, a sentence, a feature or a size", () => {
    const others = [
      { ...d, shell: { ...d.shell, params: { ...d.shell.params, color: "#000000" } } },
      { ...d, prompt: "x" },
      { ...d, ...deriveFor(d, ["clock", "face"], "rounded-cube").patch },
    ];
    for (const o of others) expect(designMark(o)).not.toBe(designMark(d));
  });
  it("a swap saved without a mark counts as changed", () => {
    expect(unchangedSince(d, { from: BIG, to: SMALL, at: AT })).toBe(false);
  });
});
