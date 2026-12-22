/** Writing answers into doc.intake (shared with the requirements card), and when a fix needs the built-bot confirm. */
import { describe, it, expect } from "vitest";
import { parseBudget, withAnswers } from "@/check/answers";
import { changesDesign, needsBuiltConfirm } from "@/check/patch";
import { designWith } from "../_kit/docs";
import { GOOD } from "../_kit/fields";

describe("withAnswers", () => {
  it("changes only the answer given and keeps everything else the requirements card wrote", () => {
    expect(withAnswers(GOOD.intake, { wifi: "no" })).toEqual({ ...GOOD.intake, wifi: "no" });
    expect(withAnswers(undefined, { canSolder: "yes" })).toEqual({ canSolder: "yes" });
  });
  it("clearing an answer removes its key: a missing key means not asked yet", () => {
    const out = withAnswers(GOOD.intake, { budgetUsd: undefined })!;
    expect("budgetUsd" in out).toBe(false);
    expect(out.must).toEqual(GOOD.intake.must);
    expect(withAnswers({ budgetUsd: 40 }, { budgetUsd: undefined })).toBeUndefined();
  });
});

describe("parseBudget", () => {
  it("takes dollars and cents, and an empty box as no budget", () => {
    expect(parseBudget("40")).toEqual({ ok: true, usd: 40 });
    expect(parseBudget(" 39.99 ")).toEqual({ ok: true, usd: 39.99 });
    expect(parseBudget("0")).toEqual({ ok: true, usd: 0 });
    expect(parseBudget("")).toEqual({ ok: true, usd: undefined });
  });
  it("refuses what could not be saved or compared", () => {
    for (const bad of ["-5", "abc", "1e999", "Infinity", "10000000"]) expect(parseBudget(bad).ok, bad).toBe(false);
  });
});

describe("applying a fix", () => {
  const doc = designWith(["clock", "nod"]);
  const built = { ...doc, installedAt: "2026-12-01T00:00:00.000Z" };
  const pins = doc.pins.slice(1);
  it("asks first only when a built bot's parts, pins, features or body would change", () => {
    expect(needsBuiltConfirm(built, { pins })).toBe(true);
    expect(needsBuiltConfirm(doc, { pins })).toBe(false);
    expect(needsBuiltConfirm(built, { pins: structuredClone(doc.pins) })).toBe(false);
    expect(needsBuiltConfirm(built, { printer: GOOD.printer })).toBe(false);
  });
  it("knows a patch that changes the design from one that does not", () => {
    expect(changesDesign(doc, { pins })).toBe(true);
    expect(changesDesign(doc, { pins: structuredClone(doc.pins) })).toBe(false);
    expect(changesDesign(doc, { measured: ["servo-sg90"], intake: { wifi: "no" } })).toBe(false);
    expect(changesDesign(doc, {})).toBe(false);
  });
});
