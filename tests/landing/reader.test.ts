/** What the landing page shows for a sentence is what the app would build from it. */
import { describe, expect, it } from "vitest";
import { applyEdits } from "@/chat/edits";
import { planEdits } from "@/chat/plan";
import { chatRules } from "@/chat/rules";
import { mapPromptRules } from "@/ai/mapPrompt";
import { restyle } from "@/derive/design";
import { noddingBlocked } from "@/catalog/nodding";
import { STARTERS } from "@/ui/workspace/ChatPanel";
import { GALLERY, nameFor, OPENING } from "@/landing/gallery";
import { designOf, readSentence } from "@/landing/reader";
import { TONES, toneOf } from "@/landing/tones";
import { piecesOf } from "@/geometry/styles";
import { does, piecesFor, sheetOf } from "@/landing/words";
import { newProject } from "@/model/project";
import { PLASTICS, plasticIn, plasticsIn } from "@/model/plastics";

const read = (s: string) => readSentence(s).bot;

describe("the colours a sentence names", () => {
  it("takes the last one", () => {
    expect(plasticIn("a red bot, no, a Blue bot")).toBe("blue");
    expect(plasticsIn("coral cube").map((x) => [x.plastic, x.at, x.word])).toEqual([["red", 0, "coral"]]);
  });
  it.each(["a clock with green eyes", "a bot with a red light", "a bot that is not blue", "a clock"])("finds none in “%s”", (s) => expect(plasticIn(s)).toBeNull());
  it("each has a room, and any other colour gets the nearest one's", () => {
    for (const [k, hex] of Object.entries(PLASTICS)) expect(toneOf(hex)).toBe(TONES[k as keyof typeof TONES]);
    expect(toneOf("#0000ff")).toBe(TONES.blue);
  });
});

describe("the sentence", () => {
  it("opens with a bot that has everything the headline sentence asks for", () => {
    expect(read(OPENING)).toMatchObject({ style: "rounded-cube", plastic: "red", face: true, clock: true, moments: [{ text: "Good morning!", min: 480 }] });
  });
  it("offers only what can be built today", () => {
    for (const say of [OPENING, ...GALLERY.map((g) => g.say), ...STARTERS]) expect(noddingBlocked(designOf(say)), say).toBe(false);
  });
  it.each(GALLERY.map((g) => [g.say]))("“%s” has nothing Poiara can't build, and shows its face only when it has one", (say) => {
    const r = readSentence(say);
    expect(r.cant).toBeNull();
    expect(r.bot.face).toBe(!/no face/.test(say));
    expect(r.bot.nod).toBe(/nods/.test(say));
    expect(r.bot.moments).toHaveLength(/ at \d/.test(say) ? 1 : 0);
    expect(does(r.bot)).toMatch(/^[A-Z].*\.$/);
  });
  it("has the design the builder makes from the same words", () => {
    for (const { say } of GALLERY) {
      const start = newProject(say);
      const styled = { ...start, ...restyle(start, mapPromptRules(say).styleId).patch };
      const made = applyEdits(styled, planEdits(say, styled, chatRules(say, styled).edits, "rules").edits).doc;
      const shown = designOf(say);
      for (const k of ["features", "parts", "pins", "behavior"] as const) expect(shown[k], `${say}: ${k}`).toEqual(made[k]);
      expect(shown.shell.styleId).toBe(made.shell.styleId);
      if (plasticIn(say)) expect(made.shell.params.color).toBe(PLASTICS[plasticIn(say)!]);
    }
  });
  it("says plainly what can't be done", () => {
    expect(readSentence("Green pod that nods").cant).toBe("The Pod doesn't have a neck. Pick the Rounded cube or Retro TV to nod.");
    expect(readSentence("a robot that flies and makes coffee").cant ?? "").not.toMatch(/undefined|\.”? yet/);
  });
  it("reads anything without failing", () => {
    for (const s of ["", " ", "?!", "<b>hi</b>", "a".repeat(200), "🤖 at 25:99 pm"]) expect(() => readSentence(s)).not.toThrow();
  });
  it("underlines words that are really there", () => {
    const say = GALLERY[1].say;
    for (const h of readSentence(say).hits) expect(say.slice(h.at, h.end)).toBe(h.word);
  });
  it("gives the same sentence the same name", () => expect(nameFor(OPENING)).toBe(nameFor(OPENING)));
});

describe("the parts sheet", () => {
  it("is the design's own list: every wire once, its real total, no wiring problem", () => {
    for (const { say } of GALLERY) {
      const { doc } = readSentence(say);
      const s = sheetOf(doc);
      expect(s.rows.flatMap((r) => r.wires)).toHaveLength(doc.pins.length);
      expect(s.problems).toBe(0);
      expect(s.power.ok).toBe(true);
      expect(s.total).toBeCloseTo(s.rows.reduce((a, r) => a + r.price, 0));
      // Every piece the printer makes, the small ones that hold the parts included.
      expect(piecesFor(doc)).toHaveLength(piecesOf(doc).length);
      expect(piecesFor(doc).map((p) => p.name).join()).not.toContain("undefined");
    }
  });
});
