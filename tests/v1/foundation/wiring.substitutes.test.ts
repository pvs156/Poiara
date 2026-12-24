/** The foundation's wiring of applySubstitutes and hasPurchases, proven with an injected fake (not stream D2's code). */
import { describe, it, expect, vi, beforeEach } from "vitest";
import type { PartLine } from "@/model/project";

const fake = vi.hoisted(() => ({ apply: vi.fn() }));
vi.mock("@/substitution/apply", () => ({ applySubstitutes: fake.apply }));

import { deriveFor, restyle } from "@/derive/design";
import { selectParts } from "@/derive/selectParts";
import { assignPins } from "@/derive/assignPins";
import { upgradeSaved } from "@/model/upgradeParts";
import { withDependencies } from "@/ai/mapPrompt";
import type { ProjectDoc } from "@/model/project";
import { designWith, olderWith } from "../_kit/docs";
import { GOOD } from "../_kit/fields";

const NOW = "2026-12-21T12:00:00.000Z";
/** A fake swap that is harmless to fit and power: it re-labels the screen's line. */
const relabel = (parts: PartLine[], subs: unknown) => (Array.isArray(subs) && subs.length ? parts.map((l) => (l.partId === "ips-2.4-ili9341" ? { ...l, role: "SWAPPED" } : l)) : parts);

fake.apply.mockImplementation(relabel);
/** Fixtures are made here, so the calls counted in a test are only the ones the code under test makes. */
const CLOCK = designWith(["clock", "face"]);
const OLD = olderWith(["clock", "face"]);

beforeEach(() => {
  fake.apply.mockReset();
  fake.apply.mockImplementation(relabel);
});

const onOldScreen = (doc: ProjectDoc): ProjectDoc => {
  const parts = doc.parts.map((l) => (l.partId === "ips-2.4-st7789" ? { ...l, partId: "ips-1.69-st7789" as const } : l));
  return { ...doc, parts, pins: assignPins(parts) };
};

describe("derive/design.ts passes every re-derive through applySubstitutes", () => {
  it("deriveFor: the derived parts are what applySubstitutes returns, called with the design's substitutes", () => {
    const doc = { ...CLOCK, substitutes: GOOD.substitutes };
    const change = deriveFor(doc, ["clock", "face", "reminders"], "rounded-cube");
    expect(fake.apply).toHaveBeenCalledTimes(1);
    const [given, subs] = fake.apply.mock.calls[0];
    expect(given).toEqual(selectParts(withDependencies(["clock", "face", "reminders"]), "rounded-cube"));
    expect(subs).toBe(doc.substitutes);
    expect(change.patch.parts!.find((l) => l.partId === "ips-2.4-ili9341")!.role).toBe("SWAPPED");
    expect(change.patch.pins).toEqual(assignPins(change.patch.parts!));
  });
  it("restyle: a body change keeps the swap too", () => {
    const doc = { ...CLOCK, substitutes: GOOD.substitutes };
    const change = restyle(doc, "retro-tv");
    expect(fake.apply).toHaveBeenCalled();
    expect(fake.apply.mock.calls[0][1]).toBe(doc.substitutes);
    expect(change.patch.parts!.find((l) => l.partId === "ips-2.4-ili9341")!.role).toBe("SWAPPED");
  });
  it("a design with no substitutes is passed `undefined`, and comes out as selectParts made it", () => {
    const doc = CLOCK;
    const change = deriveFor(doc, ["clock", "face", "nod"], "rounded-cube");
    expect(fake.apply.mock.calls[0][1]).toBeUndefined();
    expect(change.patch.parts).toEqual(selectParts(["clock", "face", "nod"], "rounded-cube"));
  });
});

describe("load-time upgrades leave purchases and swaps alone", () => {
  const line = (status: "ordered" | "received" | "verified" | "mismatch") => ({ lines: { "ips-1.69-st7789": { status, qty: 1, specRev: 1, updatedAt: NOW } } });

  it.each(["ordered", "received", "verified"] as const)("a design with an %s part is returned unchanged", (status) => {
    const old = { ...onOldScreen(OLD), sourcing: line(status) };
    expect(upgradeSaved(old, NOW)).toBe(old);
    expect(fake.apply).not.toHaveBeenCalled();
  });
  it("a mismatch alone is not a purchase: the upgrade still runs", () => {
    const old = { ...onOldScreen(OLD), sourcing: line("mismatch") };
    expect(upgradeSaved(old, NOW)).not.toBe(old);
  });
  it("an old screen that is the target of a substitute is kept: the design is returned unchanged", () => {
    const old = { ...onOldScreen(OLD), substitutes: GOOD.substitutes };
    expect(upgradeSaved(old, NOW)).toBe(old);
    expect(fake.apply).not.toHaveBeenCalled();
  });
  it("an old design with another swap still moves, through applySubstitutes", () => {
    const subs = [{ from: "buzzer-passive-12mm" as const, to: "speaker-28mm" as const, at: NOW }];
    const up = upgradeSaved({ ...onOldScreen(OLD), substitutes: subs }, NOW);
    expect(fake.apply).toHaveBeenCalledTimes(1);
    expect(fake.apply.mock.calls[0][1]).toEqual(subs);
    expect(up.parts.find((l) => l.partId === "ips-2.4-ili9341")!.role).toBe("SWAPPED");
  });
});
