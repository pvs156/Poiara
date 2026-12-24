/** Item 11, scope 4, 5 and 9: the purchase status of a part, receiving it, and the revisions it was bought for. */
import { describe, it, expect } from "vitest";
import { ProjectDocSchema } from "@/model/project";
import { SourcingSchema, acquiredQty, type Sourcing } from "@/model/v1/sourcing";
import { partSpec } from "@/catalog/partSpecs";
import { revisionOf } from "@/model/v1/revision";
import { STATUS_LABEL, failedTexts, markOrdered, orderReplacement, resetPart, saveChecks, setAnswer, setReceived, statusOf, summaryOf } from "@/sourcing/status";
import type { OwnedItem } from "@/inventory/types";
import { olderWith as designWith, saved } from "../_kit/docs";

const NOW = "2026-12-21T10:00:00.000Z";
const doc = designWith(["clock", "face", "nod"]);
const SCREEN = "ips-2.4-st7789" as const;
const all = (id: typeof SCREEN | "servo-sg90", yes: boolean) => Object.fromEntries(partSpec(id)!.checks.map((c) => [c.id, yes]));
const ordered = (id: "servo-sg90" | typeof SCREEN | "screws-m2x8", qty = 1) => markOrdered(doc, id, qty, NOW).sourcing;

describe("purchase status", () => {
  it("no entry is Not ordered; the five labels are the ones the builder reads", () => {
    expect(statusOf(undefined, "servo-sg90")).toBe("needed");
    expect(statusOf({ lines: {} }, "servo-sg90")).toBe("needed");
    expect(STATUS_LABEL).toEqual({ needed: "Not ordered", ordered: "Ordered", received: "Received", verified: "Checked by you", mismatch: "Does not match" });
  });
  it("Ordered stores the quantity, the spec's revision and the time, and changes nothing it was given", () => {
    const before = saved(doc);
    const { sourcing } = markOrdered(doc, "screws-m2x8", 10, NOW);
    expect(sourcing.lines["screws-m2x8"]).toEqual({ status: "ordered", qty: 10, specRev: partSpec("screws-m2x8")!.specRev, updatedAt: NOW });
    expect(acquiredQty(sourcing, "screws-m2x8")).toBe(10);
    expect(doc).toEqual(before);
  });
  it("Received keeps the quantity already ordered, and takes one when nothing was ordered", () => {
    expect(setReceived(ordered("screws-m2x8", 12), "screws-m2x8", 10, NOW).lines["screws-m2x8"]).toMatchObject({ status: "received", qty: 12 });
    expect(setReceived(undefined, "screws-m2x8", 10, NOW).lines["screws-m2x8"]).toMatchObject({ status: "received", qty: 10 });
  });
  it("Not ordered removes the entry and leaves the others", () => {
    const s = resetPart(markOrdered({ ...doc, sourcing: ordered("servo-sg90") }, "screws-m2x8", 10, NOW).sourcing, "servo-sg90");
    expect(statusOf(s, "servo-sg90")).toBe("needed");
    expect(statusOf(s, "screws-m2x8")).toBe("ordered");
  });
});

describe("receiving", () => {
  it("every check passed: Checked by you, with no failed ids", () => {
    const s = saveChecks(setReceived(ordered(SCREEN), SCREEN, 1, NOW), SCREEN, all(SCREEN, true), NOW);
    expect(s.lines[SCREEN]).toMatchObject({ status: "verified", qty: 1 });
    expect(s.lines[SCREEN]!.failedChecks).toBeUndefined();
  });
  it("any check failed: mismatch, the failed ids are stored, and the part no longer counts as bought", () => {
    const s = saveChecks(setReceived(ordered(SCREEN), SCREEN, 1, NOW), SCREEN, { ...all(SCREEN, true), driver: false, pins: false }, NOW);
    expect(s.lines[SCREEN]).toMatchObject({ status: "mismatch", failedChecks: ["driver", "pins"] });
    expect(acquiredQty(s, SCREEN)).toBe(0);
  });
  it("one failure is enough: the rest may be left unanswered. No failure and something unanswered saves nothing", () => {
    const received = setReceived(ordered(SCREEN), SCREEN, 1, NOW);
    expect(saveChecks(received, SCREEN, { driver: false }, NOW).lines[SCREEN]).toMatchObject({ status: "mismatch", failedChecks: ["driver"] });
    expect(saveChecks(received, SCREEN, { driver: true }, NOW)).toBe(received);
    expect(saveChecks(received, SCREEN, {}, NOW)).toBe(received);
  });
  it("the stored result survives a save and reload through the design's own schema", () => {
    const s = saveChecks(setReceived(ordered(SCREEN), SCREEN, 1, NOW), SCREEN, { driver: false }, NOW);
    expect(ProjectDocSchema.parse(saved({ ...doc, sourcing: s })).sourcing).toEqual(s);
  });
  it("Order a replacement goes back to Not ordered and remembers what failed, until the next one passes", () => {
    const bad = saveChecks(setReceived(ordered(SCREEN), SCREEN, 1, NOW), SCREEN, { driver: false }, NOW);
    const again = orderReplacement(bad, SCREEN);
    expect(statusOf(again, SCREEN)).toBe("needed");
    expect(again.replacing?.[SCREEN]).toEqual(["driver"]);
    expect(failedTexts(SCREEN, again.replacing?.[SCREEN])).toEqual([partSpec(SCREEN)!.checks.find((c) => c.id === "driver")!.text]);
    // still remembered while the new one is on its way, and through a reload
    const reordered = markOrdered({ ...doc, sourcing: again }, SCREEN, 1, NOW).sourcing;
    expect(ProjectDocSchema.parse(saved({ ...doc, sourcing: reordered })).sourcing?.replacing?.[SCREEN]).toEqual(["driver"]);
    const ok = saveChecks(setReceived(reordered, SCREEN, 1, NOW), SCREEN, all(SCREEN, true), NOW);
    expect(ok.replacing?.[SCREEN]).toBeUndefined();
  });
  it("marking a part that did not match as Ordered again also remembers what failed", () => {
    const bad = saveChecks(setReceived(ordered(SCREEN), SCREEN, 1, NOW), SCREEN, { size: false }, NOW);
    expect(markOrdered({ ...doc, sourcing: bad }, SCREEN, 1, NOW).sourcing.replacing?.[SCREEN]).toEqual(["size"]);
  });
  it("a failed id this version of the spec does not know is left out of the text, never shown raw", () => {
    expect(failedTexts(SCREEN, ["gone-check"])).toEqual([]);
    expect(failedTexts(SCREEN, undefined)).toEqual([]);
  });
});

describe("answers given before the checks are saved", () => {
  const received = setReceived(ordered(SCREEN), SCREEN, 1, NOW);
  const half = setAnswer(setAnswer(received, SCREEN, "driver", true), SCREEN, "size", false);
  it("are kept with the design, through a save and reload, and change no status", () => {
    expect(half.answers?.[SCREEN]).toEqual({ driver: true, size: false });
    expect(statusOf(half, SCREEN)).toBe("received");
    expect(ProjectDocSchema.parse(saved({ ...doc, sourcing: half })).sourcing).toEqual(half);
    expect(received.answers).toBeUndefined();
  });
  it("are forgotten once saved, or when the part's status changes; another part's stay", () => {
    const two = setAnswer(half, "servo-sg90", "model", true);
    const later = [
      saveChecks(two, SCREEN, { size: false }, NOW),
      markOrdered({ ...doc, sourcing: two }, SCREEN, 1, NOW).sourcing,
      setReceived(two, SCREEN, 1, NOW),
      resetPart(two, SCREEN),
      orderReplacement(two, SCREEN),
    ];
    for (const s of later) expect(s.answers).toEqual({ "servo-sg90": { model: true } });
  });
});

describe("the revision a purchase belongs to", () => {
  it("the first part ordered at a revision is announced; the next one at the same revision is not", () => {
    const first = markOrdered(doc, "servo-sg90", 1, NOW);
    expect(first.newRevision).toBe(revisionOf(doc));
    const second = markOrdered({ ...doc, sourcing: first.sourcing }, "screws-m2x8", 10, NOW);
    expect(second.newRevision).toBeNull();
  });
  it("a changed design announces again, once; going back to the first design does not", () => {
    const first = markOrdered(doc, "servo-sg90", 1, NOW);
    const changed = { ...designWith(["clock", "face", "nod", "alarm-sound"]), sourcing: first.sourcing };
    const second = markOrdered(changed, "buzzer-passive-12mm", 1, NOW);
    expect(second.newRevision).toBe(revisionOf(changed));
    expect(markOrdered({ ...changed, sourcing: second.sourcing }, "screws-m2x8", 10, NOW).newRevision).toBeNull();
    expect(markOrdered({ ...doc, sourcing: second.sourcing }, "screws-m2x8", 10, NOW).newRevision).toBeNull();
  });
  it("is remembered through a reload", () => {
    const { sourcing } = markOrdered(doc, "servo-sg90", 1, NOW);
    const loaded = ProjectDocSchema.parse(saved({ ...doc, sourcing }));
    expect(markOrdered(loaded, "screws-m2x8", 10, NOW).newRevision).toBeNull();
  });
});

describe("the summary above the parts list", () => {
  const n = doc.parts.length;
  it("counts checked parts out of the design's parts", () => {
    expect(summaryOf(doc.parts, undefined, []).text).toBe(`0 of ${n} checked`);
    let s: Sourcing = ordered("screws-m2x8", 10);
    s = saveChecks(setReceived(s, "servo-sg90", 1, NOW), "servo-sg90", all("servo-sg90", true), NOW);
    s = saveChecks(setReceived(s, SCREEN, 1, NOW), SCREEN, { driver: false }, NOW);
    expect(summaryOf(doc.parts, s, []).text).toBe(`1 of ${n} checked · 1 ordered · 1 does not match`);
  });
  it("a part that left the design is not counted", () => {
    const s = saveChecks(setReceived(undefined, "mic-inmp441", 1, NOW), "mic-inmp441", Object.fromEntries(partSpec("mic-inmp441")!.checks.map((c) => [c.id, true])), NOW);
    expect(summaryOf(doc.parts, s, []).text).toBe(`0 of ${n} checked`);
  });
  it("a part fully covered by what the builder owns is named as such, from the inventory match", () => {
    const items: OwnedItem[] = [{ id: "i", partId: "servo-sg90", variant: {}, qty: 1, checked: true, addedAt: NOW, updatedAt: NOW }];
    const match = (parts: typeof doc.parts) => parts.map((l) => ({ partId: l.partId, required: l.qty, reuse: l.partId === "servo-sg90" ? 1 : 0, uncertain: 0, rejected: 0, toBuy: l.partId === "servo-sg90" ? 0 : l.qty }));
    expect(summaryOf(doc.parts, undefined, items, match).text).toBe(`0 of ${n} checked · 1 you already have`);
  });
});

describe("the saved field", () => {
  it("a bad value in one of the added keys is dropped alone; the lines survive", () => {
    const lines = ordered("servo-sg90").lines;
    const parsed = SourcingSchema.parse({ lines, bought: "x", replacing: 4, answers: "yes", spareOk: { "servo-sg90": -1, "screws-m2x8": 2 } });
    expect(parsed.lines).toEqual(lines);
    expect(parsed.bought).toBeUndefined();
    expect(parsed.replacing).toBeUndefined();
    expect(parsed.answers).toBeUndefined();
    expect(parsed.spareOk).toEqual({ "screws-m2x8": 2 });
  });
});
