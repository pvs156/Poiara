/** Item 5, behaviour 3: which owned parts a design can use. */
import { describe, it, expect } from "vitest";
import { classifyItem, matchKind } from "@/inventory/fit";
import { matchInventory } from "@/inventory/match";
import type { OwnedItem } from "@/inventory/types";
import { buildGuide } from "@/guide/steps";
import type { PartId } from "@/model/ids";
import { olderWith as designWith, saved } from "../_kit/docs";
import { fittingAnswers, owned } from "./items";

const doc = designWith(["clock", "face", "nod"]);
const BOARD = "esp32s3-devkitc1";
const matchOf = (partId: PartId, items: OwnedItem[], parts = doc.parts) => matchInventory(parts, items).find((m) => m.partId === partId)!;
const board = (over: Partial<OwnedItem> = {}) => owned(BOARD, over);

describe("matchInventory", () => {
  it("one checked, fitting board: nothing to buy for the board, and every other line unchanged", () => {
    const without = matchInventory(doc.parts, []);
    const withBoard = matchInventory(doc.parts, [board()]);
    expect(withBoard.find((m) => m.partId === BOARD)).toEqual({ partId: BOARD, required: 1, reuse: 1, uncertain: 0, rejected: 0, toBuy: 0 });
    expect(withBoard.filter((m) => m.partId !== BOARD)).toEqual(without.filter((m) => m.partId !== BOARD));
  });
  it("owning a board changes neither the design nor its guide: the board is still in the steps", () => {
    const parts = saved(doc.parts);
    const guide = saved(buildGuide(doc));
    matchInventory(doc.parts, [board()]);
    expect(saved(doc.parts)).toEqual(parts);
    expect(saved(buildGuide(doc))).toEqual(guide);
    expect(buildGuide(doc).some((s) => s.id === "board")).toBe(true);
  });
  it("two such boards still remove exactly one, in one row or in two", () => {
    for (const items of [[board({ qty: 2 })], [board(), board()]]) expect(matchOf(BOARD, items)).toMatchObject({ required: 1, reuse: 1, toBuy: 0 });
  });
  it("a board that is not checked does not count: it is uncertain, with the reason", () => {
    const m = matchOf(BOARD, [board({ checked: false })]);
    expect(m).toMatchObject({ reuse: 0, uncertain: 1, rejected: 0, toBuy: 1 });
    expect(m.reason).toMatch(/not checked/i);
  });
  it("a checked board with a Not sure, a missing answer or an answer this version does not know is uncertain", () => {
    for (const variant of [{ ...fittingAnswers(BOARD), memory: "not-sure" }, { memory: "N8R8" }, {}, { ...fittingAnswers(BOARD), usb: "thunderbolt-9" }]) {
      const m = matchOf(BOARD, [board({ variant })]);
      expect(m, JSON.stringify(variant)).toMatchObject({ reuse: 0, uncertain: 1, rejected: 0, toBuy: 1 });
      expect(m.reason).toBeTruthy();
    }
    expect(matchOf(BOARD, [board({ variant: { ...fittingAnswers(BOARD), memory: "not-sure" } })]).reason).toContain("memory");
  });
  it("a checked board with N8R2 memory is rejected, with the reason, also when another answer is Not sure", () => {
    for (const usb of ["usb-c-two", "not-sure"]) {
      const m = matchOf(BOARD, [board({ variant: { memory: "N8R2", usb } })]);
      expect(m).toMatchObject({ reuse: 0, uncertain: 0, rejected: 1, toBuy: 1 });
      expect(m.reason).toContain("N8R2");
    }
  });
  it("4 of 10 screws owned gives 6 to buy", () => {
    expect(matchOf("screws-m2x8", [owned("screws-m2x8", { qty: 4 })])).toMatchObject({ required: 10, reuse: 4, toBuy: 6 });
  });
  it("mixed rows: the fitting ones count, the rest are reported, and a covered line needs no reason", () => {
    const screws = (qty: number, checked: boolean) => owned("screws-m2x8", { qty, checked });
    expect(matchOf("screws-m2x8", [screws(4, true), screws(20, false)])).toMatchObject({ reuse: 4, uncertain: 20, toBuy: 6 });
    const m = matchOf(BOARD, [board({ variant: { memory: "N8R2", usb: "usb-c-two" } }), board()]);
    expect(m).toMatchObject({ reuse: 1, rejected: 1, toBuy: 0 });
    expect(m.reason).toBeUndefined();
  });
  it("a part listed twice is not covered twice by one owned part", () => {
    const line = doc.parts.find((l) => l.partId === BOARD)!;
    expect(matchInventory([line, line], [board()]).map((m) => m.toBuy)).toEqual([0, 1]);
  });
  it("an owned part the design does not use matches nothing", () => {
    expect(matchInventory(doc.parts, [owned("mic-inmp441")])).toEqual(matchInventory(doc.parts, []));
  });
});

describe("what the screens show for a match", () => {
  const kind = (items: OwnedItem[], partId: PartId = BOARD) => matchKind(matchOf(partId, items));
  it("one word per line: have, maybe, no-fit, part of it, or nothing owned", () => {
    expect(kind([])).toBe("none");
    expect(kind([board()])).toBe("have");
    expect(kind([board({ checked: false })])).toBe("maybe");
    expect(kind([board({ variant: { memory: "N8", usb: "usb-c-two" } })])).toBe("no-fit");
    expect(kind([owned("screws-m2x8", { qty: 4 })], "screws-m2x8")).toBe("some");
  });
  it("an unsure one is worth checking before one that is known not to fit", () => {
    expect(kind([board({ variant: { memory: "N8", usb: "usb-c-two" } }), board({ checked: false })])).toBe("maybe");
  });
  it("classifyItem: an unchecked part with an answer that does not fit stays uncertain, and says so", () => {
    const c = classifyItem(board({ checked: false, variant: { memory: "N8R2", usb: "usb-c-two" } }));
    expect(c.kind).toBe("uncertain");
    expect(c.reason).toContain("N8R2");
  });
});
