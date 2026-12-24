/** Item 11, scope 6 and 10: what a design change does to parts already bought, and the check that reports it. */
import { describe, it, expect } from "vitest";
import { deriveFor } from "@/derive/design";
import type { ProjectDoc } from "@/model/project";
import type { Sourcing, SourcingLine } from "@/model/v1/sourcing";
import type { PartId } from "@/model/ids";
import { partSpec } from "@/catalog/partSpecs";
import { upgradeSaved } from "@/model/upgradeParts";
import { restore, snapshotOf } from "@/chat/edits";
import { checks } from "@/feasibility/checks/d2";
import type { Check } from "@/feasibility/types";
import { changeText, dismissChange, orderMore, purchaseChanges, returnedParts } from "@/sourcing/changes";
import { previewSubstitute } from "@/substitution/preview";
import { olderWith as designWith, saved } from "../_kit/docs";

const NOW = "2026-12-21T10:00:00.000Z";
const line = (id: PartId, status: SourcingLine["status"], qty = 1, specRev = partSpec(id)!.specRev): Sourcing["lines"] => ({ [id]: { status, qty, specRev, updatedAt: NOW } });
const nodding = designWith(["clock", "face", "nod"]);
const without = (doc: ProjectDoc): ProjectDoc => ({ ...doc, ...deriveFor(doc, ["clock", "face"], doc.shell.styleId).patch });
const withQty = (doc: ProjectDoc, id: PartId, qty: number): ProjectDoc => ({ ...doc, parts: doc.parts.map((l) => (l.partId === id ? { ...l, qty } : l)) });
const check = (doc: ProjectDoc): Check => {
  const out = checks.flatMap((c) => c({ doc, designName: "x", fitIssues: [], pinError: null, inventory: [], pieces: null }));
  expect(out).toHaveLength(1);
  return out[0];
};

describe("a design change after buying", () => {
  it("nothing bought, or everything still fits: no findings", () => {
    expect(purchaseChanges(nodding)).toEqual([]);
    expect(purchaseChanges({ ...nodding, sourcing: { lines: line("servo-sg90", "ordered") } })).toEqual([]);
  });
  it("order the servo, then remove nod: the servo is no longer in this design, and d2.purchases fails", () => {
    const doc = without({ ...nodding, sourcing: { lines: line("servo-sg90", "ordered") } });
    expect(doc.parts.some((l) => l.partId === "servo-sg90")).toBe(false);
    const found = purchaseChanges(doc);
    expect(found).toEqual([{ kind: "gone", partId: "servo-sg90", qty: 1, status: "ordered" }]);
    expect(changeText(found[0]).title).toBe("No longer in this design");
    const c = check(doc);
    expect(c).toMatchObject({ id: "d2.purchases", group: "purchases", status: "fail" });
    expect(c.blocks).toBeFalsy();
    expect(c.detail).toMatch(/SG90 micro servo/);
    expect(c.detail).toMatch(/no longer in this design/i);
  });
  it.each(["ordered", "received", "verified"] as const)("a %s part that was dropped is reported; one that never matched is not", (status) => {
    expect(purchaseChanges(without({ ...nodding, sourcing: { lines: line("servo-sg90", status) } }))).toHaveLength(1);
    expect(purchaseChanges(without({ ...nodding, sourcing: { lines: line("servo-sg90", "mismatch") } }))).toEqual([]);
  });
  it("a part swapped for an approved alternative names the part that took its place", () => {
    const swapped: ProjectDoc = {
      ...nodding,
      parts: nodding.parts.map((l) => (l.partId === "ips-2.4-st7789" ? { ...l, partId: "ips-1.69-st7789" as const } : l)),
      substitutes: [{ from: "ips-2.4-st7789", to: "ips-1.69-st7789", at: NOW }],
      sourcing: { lines: line("ips-2.4-st7789", "received") },
    };
    const [found] = purchaseChanges(swapped);
    expect(found).toMatchObject({ kind: "gone", swappedFor: "ips-1.69-st7789" });
    expect(changeText(found).detail).toMatch(/1\.69/);
  });
  it("screws go from 10 to 12 after an order of 10: Buy 2 more", () => {
    const doc = withQty({ ...nodding, sourcing: { lines: line("screws-m2x8", "ordered", 10) } }, "screws-m2x8", 12);
    const found = purchaseChanges(doc);
    expect(found).toEqual([{ kind: "more", partId: "screws-m2x8", n: 2, have: 10, need: 12 }]);
    expect(changeText(found[0]).title).toBe("Buy 2 more");
    expect(check(doc).status).toBe("fail");
    // "I ordered 2 more" settles it
    const settled = { ...doc, sourcing: orderMore(doc.sourcing!, "screws-m2x8", 2, NOW) };
    expect(settled.sourcing.lines["screws-m2x8"]).toMatchObject({ status: "ordered", qty: 12 });
    expect(purchaseChanges(settled)).toEqual([]);
  });
  it("what the builder already owns counts towards the need, so it is not asked for twice", () => {
    const doc = withQty({ ...nodding, sourcing: { lines: line("screws-m2x8", "ordered", 6) } }, "screws-m2x8", 10);
    const own4 = (parts: ProjectDoc["parts"]) => parts.map((l) => ({ partId: l.partId, required: l.qty, reuse: l.partId === "screws-m2x8" ? 4 : 0, uncertain: 0, rejected: 0, toBuy: l.partId === "screws-m2x8" ? 6 : l.qty }));
    expect(purchaseChanges(doc, [], own4)).toEqual([]);
    expect(purchaseChanges(doc)).toMatchObject([{ kind: "more", n: 4 }]);
  });
  it("fewer needed than bought: N spare, until the builder says it is fine", () => {
    const doc = withQty({ ...nodding, sourcing: { lines: line("screws-m2x8", "ordered", 12) } }, "screws-m2x8", 10);
    const [found] = purchaseChanges(doc);
    expect(found).toEqual({ kind: "spare", partId: "screws-m2x8", n: 2, have: 12, need: 10 });
    expect(changeText(found).title).toBe("2 spare");
    const kept = { ...doc, sourcing: dismissChange(doc.sourcing!, found) };
    expect(purchaseChanges(kept)).toEqual([]);
    expect(kept.sourcing.lines).toEqual(doc.sourcing!.lines);
    expect(purchaseChanges(withQty(kept, "screws-m2x8", 8))).toMatchObject([{ kind: "spare", n: 4 }]);
  });
  it("a part bought against an older spec asks for a re-check; one that did not match does not", () => {
    const old = partSpec("servo-sg90")!.specRev - 1;
    const doc = { ...nodding, sourcing: { lines: line("servo-sg90", "verified", 1, old) } };
    const found = purchaseChanges(doc);
    expect(found).toEqual([{ kind: "recheck", partId: "servo-sg90", status: "verified" }]);
    expect(changeText(found[0]).title).toBe("Re-check");
    expect(purchaseChanges({ ...nodding, sourcing: { lines: line("servo-sg90", "mismatch", 1, old) } })).toEqual([]);
  });
  it("dismissing keeps the purchase record: bring the part back and it is still ordered", () => {
    const doc = without({ ...nodding, sourcing: { lines: line("servo-sg90", "ordered") } });
    const dismissed = { ...doc, sourcing: dismissChange(doc.sourcing!, purchaseChanges(doc)[0]) };
    expect(purchaseChanges(dismissed)).toEqual([]);
    expect(dismissed.sourcing.dismissed).toEqual(["servo-sg90"]);
    expect(dismissed.sourcing.lines["servo-sg90"]?.status).toBe("ordered");
    // back in the design, the dismissal has done its job: dropping the part again reports it again
    const back: ProjectDoc = { ...nodding, sourcing: dismissed.sourcing };
    const cleared = returnedParts(back.sourcing!, back.parts);
    expect(cleared?.dismissed).toEqual([]);
    expect(purchaseChanges(without({ ...back, sourcing: cleared! }))).toHaveLength(1);
    expect(returnedParts(cleared!, back.parts)).toBeNull();
  });
  it("does not change the design it is given", () => {
    const doc = without({ ...nodding, sourcing: { lines: line("servo-sg90", "ordered") } });
    const before = saved(doc);
    dismissChange(doc.sourcing!, purchaseChanges(doc)[0]);
    orderMore(doc.sourcing!, "servo-sg90", 1, NOW);
    expect(doc).toEqual(before);
  });
});

describe("the d2.purchases check", () => {
  it("nothing marked yet is unknown, never a pass", () => {
    expect(check(nodding).status).toBe("unknown");
    expect(check({ ...nodding, sourcing: { lines: {} } }).status).toBe("unknown");
  });
  it("purchases that still fit pass, and the sentence says it is the builder's own word", () => {
    const c = check({ ...nodding, sourcing: { lines: line("servo-sg90", "ordered") } });
    expect(c.status).toBe("pass");
    expect(c.detail).toMatch(/you marked/i);
  });
  const gone = (status: SourcingLine["status"], extra: Partial<Sourcing> = {}) => without({ ...nodding, sourcing: { lines: line("servo-sg90", status), ...extra } });
  const EVERY = /every part you marked as bought/i;
  it("a removed part whose note was dismissed: nothing to do, and it says the part is not in the design", () => {
    const doc = gone("ordered");
    const c = check({ ...doc, sourcing: dismissChange(doc.sourcing!, purchaseChanges(doc)[0]) });
    expect(c.status).toBe("pass");
    expect(c.detail).toBe("Nothing you bought needs action. 1 part you bought is not in this design (SG90 micro servo); you dismissed that note.");
  });
  it("spare ones the builder accepted: says how many, not that the number is right", () => {
    const doc = withQty({ ...nodding, sourcing: { lines: line("screws-m2x8", "ordered", 12) } }, "screws-m2x8", 10);
    const c = check({ ...doc, sourcing: dismissChange(doc.sourcing!, purchaseChanges(doc)[0]) });
    expect(c.status).toBe("pass");
    expect(c.detail).toBe("Nothing you bought needs action. You have 2 spare (M2×8 mm self-tapping screws); you said that is fine.");
  });
  it("a removed part that never matched: says so, and does not call it bought", () => {
    const c = check(gone("mismatch"));
    expect(c.status).toBe("pass");
    expect(c.detail).toBe("Nothing you bought needs action. 1 part that did not match is not in this design any more (SG90 micro servo).");
  });
  it("several at once are all named, and none of these ever reads as every part being in the design", () => {
    const both = { ...line("servo-sg90", "received"), ...line("mic-inmp441", "ordered"), ...line("buzzer-passive-12mm", "mismatch"), ...line("screws-m2x8", "ordered", 13) };
    const c = check(without({ ...nodding, sourcing: { lines: both, dismissed: ["servo-sg90", "mic-inmp441"], spareOk: { "screws-m2x8": 3 } } }));
    expect(c.status).toBe("pass");
    expect(c.detail).toContain("2 parts you bought are not in this design (SG90 micro servo, INMP441 I²S microphone board (pins soldered))");
    expect(c.detail).toContain("1 part that did not match");
    expect(c.detail).toContain("You have 3 spare");
    expect(c.detail).not.toMatch(EVERY);
    expect(check({ ...nodding, sourcing: { lines: line("servo-sg90", "ordered") } }).detail).toMatch(EVERY);
  });
  it("a delivery that did not match fails and names the part", () => {
    const c = check({ ...nodding, sourcing: { lines: line("servo-sg90", "mismatch") } });
    expect(c.status).toBe("fail");
    expect(c.detail).toMatch(/SG90 micro servo/);
    expect(c.fix).toMatchObject({ tab: "parts" });
  });
  it("a design with no parts has nothing to check", () => {
    expect(checks.flatMap((c) => c({ doc: { ...nodding, parts: [] }, designName: "x", fitIssues: [], pinError: null, inventory: [], pieces: null }))).toEqual([]);
  });
  it("no status claims a physical test", () => {
    for (const status of ["ordered", "received", "verified", "mismatch"] as const) expect(JSON.stringify(check({ ...nodding, sourcing: { lines: line("servo-sg90", status) } }))).not.toMatch(/\b(tested|verified|qualified)\b/i);
  });
});

describe("the check for a part without a current figure", () => {
  const run = (doc: ProjectDoc) => checks.flatMap((c) => c({ doc, designName: "x", fitIssues: [], pinError: null, inventory: [], pieces: null })).filter((c) => c.id === "d2.power-figure");
  it("after the swap to the 1.69-inch screen the power total is not the whole story, so it is unknown", () => {
    const [c, ...rest] = run(previewSubstitute(nodding, "ips-2.4-st7789").nextDoc);
    expect(rest).toEqual([]);
    expect(c).toMatchObject({ group: "power", status: "unknown", detail: "There is no current figure for the 1.69-inch screen yet, so Poiara's power total leaves it out." });
    expect(c.blocks).toBeFalsy();
  });
  it("is not there when every part that takes power has a figure", () => {
    expect(run(nodding)).toEqual([]);
    expect(run(designWith(["clock", "face", "nod", "voice"], "pod"))).toEqual([]);
  });
});

describe("a bought design is left alone", () => {
  const old: ProjectDoc = { ...nodding, parts: nodding.parts.map((l) => (l.partId === "ips-2.4-st7789" ? { ...l, partId: "oled-1.3-sh1106" as const } : l)) };
  it.each(["ordered", "received", "verified"] as const)("a design whose old screen is %s is returned unchanged by upgradeSaved", (status) => {
    expect(upgradeSaved(old, NOW)).not.toBe(old);
    const bought = { ...old, sourcing: { lines: line("oled-1.3-sh1106", status) } };
    expect(upgradeSaved(bought, NOW)).toBe(bought);
  });
  it("chat Undo leaves the purchases as they are", () => {
    const undo = snapshotOf(nodding);
    const later = without({ ...nodding, sourcing: { lines: line("servo-sg90", "ordered") } });
    const back = restore(later, undo);
    expect(back.parts).toEqual(nodding.parts);
    expect(back.sourcing).toEqual(later.sourcing);
  });
});
