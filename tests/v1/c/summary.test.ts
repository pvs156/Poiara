/** The requirements summary: what the bot should do, the questions still open, honest conflicts, and what saving changes. */
import { describe, it, expect } from "vitest";
import { mapPromptRules } from "@/ai/mapPrompt";
import type { PartSpec } from "@/catalog/partSpecs";
import type { CostInput } from "@/cost/types";
import { allowanceText } from "@/cost/allowance";
import { estimateCost } from "@/cost/estimate";
import { gatedDraft, IntakeDraftSchema, openDraft, type IntakeDraft } from "@/intake/draft";
import { readIntent } from "@/intake/intent";
import { allowanceFor, answersOf, choicesOf, conflictsFor, neededBy, pickChoice, planSave, QUESTIONS, answerText, wantsOf } from "@/intake/summary";
import { newProject, type ProjectDoc } from "@/model/project";
import type { PartId } from "@/model/ids";
import { designWith } from "../_kit/docs";

const draftFor = (s: string) => gatedDraft(readIntent(s, mapPromptRules(s)), s);
const pick = (d: IntakeDraft, label: string) => pickChoice(d, choicesOf(d).find((c) => c.label === label)!.id);
/** A cost with one price per part, so the numbers don't move with the catalogue. */
const cost = (prices: Partial<Record<PartId, number>>) => (input: CostInput) => {
  const cents = input.doc.parts.reduce((a, l) => a + (prices[l.partId] ?? 0) * 100, 0);
  const e = estimateCost(input);
  // Only shipping and tax have no price.
  return { ...e, lines: e.lines.filter((l) => l.group === "shipping" || l.group === "tax"), fullCents: cents, remainingCents: cents, unknown: ["shipping", "tax"] };
};
const noSpec = () => null;
const conflicts = (doc: ProjectDoc, draft: IntakeDraft, deps: Parameters<typeof conflictsFor>[2] = {}) => conflictsFor(doc, draft, { inventory: [], cost: cost({}), spec: noSpec, ...deps });

describe("what the bot should do", () => {
  it("a picked choice becomes must and nice, with what it depends on", () => {
    const d = pick(draftFor("Help me focus"), "Break reminders at times you set");
    expect(wantsOf(newProject(""), d)).toEqual({ must: ["clock", "reminders", "alarm-sound", "dismiss-button"], nice: [] });
    const c = pick(d, "A big clock to keep time in view");
    expect(wantsOf(newProject(""), c)).toEqual({ must: ["clock"], nice: ["face"] });
  });
  it("starts from the design as it is, with the stored nice-to-haves", () => {
    const doc = { ...designWith(["clock", "face", "nod"]), intake: { must: ["clock" as const], nice: ["face" as const, "speech" as const] } };
    expect(wantsOf(doc, openDraft())).toEqual({ must: ["clock", "nod"], nice: ["face"] });
  });
  it("a behaviour another one needs stays, and says what needs it", () => {
    const doc = designWith(["reminders"]);
    const w = wantsOf(doc, { ...openDraft(), marks: { clock: "out", "alarm-sound": "nice", face: "nice" } });
    expect(w.must).toContain("clock");
    expect(w.must).toContain("alarm-sound");
    expect(neededBy("clock", w)).toEqual(["reminders"]);
    expect(neededBy("face", w)).toEqual([]);
  });
  it("leaves out what the body can't do", () => {
    const doc = designWith(["clock"], "pod");
    expect(wantsOf(doc, { ...openDraft(), marks: { nod: "must" } })).toEqual({ must: ["clock"], nice: [] });
  });
  it("after an undo empties the design, the stored behaviours come back", () => {
    const doc = { ...newProject("x"), intake: { must: ["clock" as const], nice: ["face" as const], confirmedAt: "2026-12-21T10:00:00.000Z" } };
    expect(wantsOf(doc, openDraft())).toEqual({ must: ["clock"], nice: ["face"] });
    expect(planSave(doc, openDraft()).kind).toBe("save");
  });
});

describe("the questions", () => {
  it("cover the seven topics, each with choices", () => {
    expect(QUESTIONS.map((q) => q.key)).toEqual(["budgetUsd", "skill", "tools", "ownsParts", "printerAccess", "wifi", "canSolder"]);
    for (const q of QUESTIONS) expect(q.options.length, q.key).toBeGreaterThanOrEqual(2);
  });
  it("what the sentence said counts as answered; the rest stays open; a skip is an answer", () => {
    const s = "A clock for under $40, no Wi-Fi at my desk";
    const doc = { ...designWith(["clock"]), intake: readIntent(s, mapPromptRules(s)).answers };
    const a = answersOf(doc, openDraft());
    expect(QUESTIONS.filter((q) => a[q.key] === undefined).map((q) => q.key)).toEqual(["skill", "tools", "ownsParts", "printerAccess", "canSolder"]);
    const skipped = answersOf(doc, { ...openDraft(), answers: { skill: "unknown" } });
    expect(skipped.skill).toBe("unknown");
    expect(answerText("skill", "unknown")).toBe("Not sure");
  });
  it("answers read as words", () => {
    expect(answerText("budgetUsd", 40)).toBe("Up to $40");
    expect(answerText("budgetUsd", 37.5)).toBe("Up to $37.50");
    expect(answerText("tools", [])).toBe("None yet");
    expect(answerText("tools", ["screwdriver", "usb-cable", "tongs"])).toBe("Small screwdriver, USB-C data cable, tongs");
    expect(answerText("wifi", "restricted")).toBe("Yes, with a sign-in page");
  });
});

describe("honest conflicts", () => {
  it("no Wi-Fi with a clock", () => {
    const doc = { ...designWith(["clock"]), intake: { budgetUsd: 40, wifi: "no" as const } };
    expect(conflicts(doc, openDraft()).map((c) => c.id)).toEqual(["wifi"]);
    expect(conflicts(doc, openDraft())[0].text).toBe("The clock needs Wi-Fi to keep time. Without it, that won't work.");
  });
  it("no Wi-Fi with reminders and voice names both reasons; a face alone has no conflict", () => {
    const doc = { ...designWith(["voice"]), intake: { wifi: "no" as const } };
    const text = conflicts(doc, openDraft())[0].text;
    expect(text).toContain("The clock and reminders need Wi-Fi to keep time");
    expect(text).toContain("Speaking out loud and voice commands need Wi-Fi to reach Poiara's server");
    expect(conflicts({ ...designWith(["face"]), intake: { wifi: "no" } }, openDraft())).toEqual([]);
  });
  it("does not say the person has no Wi-Fi when they only asked for a clock that works offline", () => {
    const s = "a clock that works offline";
    const doc = { ...designWith(["clock"]), intake: readIntent(s, mapPromptRules(s)).answers };
    expect(conflicts(doc, openDraft())[0].text).not.toMatch(/you said/i);
  });
  it("a network with a sign-in page is a warning, not a no", () => {
    expect(conflicts({ ...designWith(["clock"]), intake: { wifi: "restricted" } }, openDraft())[0]).toMatchObject({ id: "wifi" });
  });
  it("over budget: the estimate, and only the nice-to-haves that would lower it", () => {
    const doc = { ...designWith(["clock", "face", "nod"]), intake: { must: ["clock" as const], nice: ["face" as const, "nod" as const], budgetUsd: 40 } };
    const prices = cost({ "esp32s3-waveshare": 38, "servo-sg90": 6 });
    const [c] = conflicts(doc, openDraft(), { cost: prices });
    expect(c.id).toBe("budget");
    expect(c.text).toBe('Priced parts are about $44, $4 over your $40 budget, before shipping and tax. Leaving out Nodding head would save about $6.00.');
    // leaving it out clears the conflict before anything is saved
    expect(conflicts(doc, { ...openDraft(), marks: { nod: "out" } }, { cost: prices })).toEqual([]);
  });
  it("under budget with something unpriced is no conflict, and is never called affordable", () => {
    const doc = { ...designWith(["clock"]), intake: { budgetUsd: 45 } };
    const prices = cost({ "esp32s3-waveshare": 40.5 });
    expect(conflicts(doc, openDraft(), { cost: prices })).toEqual([]);
    expect(allowanceText(allowanceFor(doc, openDraft(), { cost: prices })!)).toBe("Priced parts are about $40.50, leaving $4.50 of your $45 for what has no price yet: shipping and tax. I can't confirm the full budget yet.");
    expect(allowanceFor(designWith(["clock"]), openDraft())).toBeNull();
  });
  it("over budget with nothing to drop says so", () => {
    const doc = { ...designWith(["clock"]), intake: { budgetUsd: 10 } };
    expect(conflicts(doc, openDraft(), { cost: cost({ "esp32s3-waveshare": 15 }) })[0].text).toContain("Nothing here marked Nice to have would lower it.");
  });
  it("no budget, an unknown budget or a total inside it: no budget conflict", () => {
    const doc = designWith(["clock"]);
    for (const budgetUsd of [undefined, "unknown" as const, 15]) expect(conflicts({ ...doc, intake: { budgetUsd } }, openDraft(), { cost: cost({ "esp32s3-waveshare": 15 }) })).toEqual([]);
  });
  it("new to this, or can't solder, with a part that may need soldering", () => {
    const spec = (id: PartId) => (id === "ips-2.4-ili9341" ? ({ solder: "may-need" } as PartSpec) : null);
    const doc = { ...designWith(["clock"]), intake: { skill: "new" as const } };
    expect(conflicts(doc, openDraft(), { spec })).toEqual([{ id: "solder", text: expect.stringMatching(/^You're new to this, and the Waveshare 2\.4inch LCD Module.* may need soldering\./) }]);
    expect(conflicts({ ...doc, intake: { canSolder: "no" } }, openDraft(), { spec })[0].text).toMatch(/^You can't solder, and/);
    expect(conflicts({ ...doc, intake: { skill: "confident" } }, openDraft(), { spec })).toEqual([]);
    expect(conflicts(doc, openDraft())).toEqual([]);
  });
  it("an empty design is priced from the choice that was picked", () => {
    const d = pick(draftFor("Help me focus, under $10"), "A big clock to keep time in view");
    expect(conflicts(newProject(""), d, { cost: cost({ "esp32s3-waveshare": 15 }) }).map((c) => c.id)).toEqual(["budget"]);
  });
});

describe("what saving changes", () => {
  const confirmed = (): ProjectDoc => {
    const d = designWith(["clock", "face"]);
    return { ...d, intake: { must: ["clock"], nice: ["face"], budgetUsd: 60, confirmedAt: "2026-12-21T10:00:00.000Z" } };
  };
  it("nothing, when nothing was changed, also after hand edits to size, colour and features", () => {
    const doc = confirmed();
    expect(planSave(doc, openDraft())).toEqual({ kind: "unchanged" });
    const edited = { ...doc, shell: { ...doc.shell, params: { ...doc.shell.params, width: 131, color: "#112233" } } };
    expect(planSave(edited, openDraft())).toEqual({ kind: "unchanged" });
    expect(planSave(edited, { ...openDraft(), marks: { clock: "must", face: "nice" }, answers: { budgetUsd: 60 } })).toEqual({ kind: "unchanged" });
    const noFace = { ...designWith(["clock"]), intake: doc.intake };
    expect(planSave(noFace, openDraft())).toEqual({ kind: "unchanged" });
  });
  it("nothing, on a design whose card was never saved before either", () => {
    expect(planSave(designWith(["clock"]), openDraft())).toEqual({ kind: "unchanged" });
    expect(planSave({ ...designWith(["clock"]), intake: { budgetUsd: 40 } }, openDraft())).toEqual({ kind: "unchanged" });
  });
  it("only the behaviour that changed becomes an edit", () => {
    expect(planSave(confirmed(), { ...openDraft(), marks: { nod: "nice", face: "out" } })).toMatchObject({ kind: "save", edits: [{ kind: "set_features", add: ["nod"], remove: ["face"] }] });
  });
  it("must to nice, or a new budget, changes the answers and not the design", () => {
    expect(planSave(confirmed(), { ...openDraft(), marks: { face: "must" } })).toMatchObject({ edits: [], wants: { must: ["clock", "face"], nice: [] } });
    expect(planSave(confirmed(), { ...openDraft(), answers: { budgetUsd: 80 } })).toMatchObject({ edits: [], answers: { budgetUsd: 80 } });
  });
  it("an empty design gets a body and features, what is left out, and its description", () => {
    const s = "a retro tv that helps me focus and plays music";
    const p = planSave(newProject(""), pick(draftFor(s), "A big clock to keep time in view"));
    expect(p).toMatchObject({ kind: "save", unsupported: ["plays music"], prompt: s, choice: "A big clock to keep time in view" });
    expect(p.kind === "save" && p.edits).toEqual([
      { kind: "set_body", styleId: "retro-tv" },
      { kind: "set_features", add: ["clock", "face"], remove: [] },
    ]);
  });
  it("an alternative to something Poiara can't build is named after what it is", () => {
    const s = "A plant pot that waters itself";
    expect(planSave(newProject(s), pick(draftFor(s), "A desk clock"))).toMatchObject({ prompt: "A desk clock", unsupported: [s] });
    expect(planSave(newProject("my own words"), pick(draftFor(s), "A desk clock"))).not.toHaveProperty("prompt");
  });
});

describe("the draft on a chat message", () => {
  it("survives JSON, and a broken one is refused", () => {
    const d = { ...pick(draftFor("Help me focus"), "A big clock to keep time in view"), answers: { budgetUsd: 40, skill: "unknown" as const, tools: ["screwdriver"] } };
    expect(IntakeDraftSchema.parse(JSON.parse(JSON.stringify(d)))).toEqual(JSON.parse(JSON.stringify(d)));
    for (const bad of [null, {}, { stage: "open" }, { ...d, marks: { teleport: "must" } }, { ...d, stage: "later" }]) expect(IntakeDraftSchema.safeParse(bad).success).toBe(false);
  });
});
