import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { EMOJI } from "@/emoji/art";
import { cutText, emojiFor, emojiFromWords, screenText, splitEmoji, undrawable, unknownEmoji } from "@/emoji/text";
import { EMOJI_HEADER, emojiHeader } from "../../scripts/build-emoji";

describe("the emoji the screen draws", () => {
  it("the firmware's table is the one written from art.ts", () => expect(readFileSync(EMOJI_HEADER, "utf8")).toBe(emojiHeader()));
  it("every picture is on the grid, and every emoji has one picture only", () => {
    for (const e of EMOJI) for (const s of e.shapes) for (const n of s.slice(1, -1) as number[]) expect(Number.isInteger(n) && n >= 0 && n <= 100, `${e.names[0]} ${s}`).toBe(true);
    const all = EMOJI.flatMap((e) => [...(e.char + (e.same ?? "")).replace(/\ufe0f/g, "")]);
    expect(all.filter((c, i) => all.indexOf(c) !== i)).toEqual([]);
    const names = EMOJI.flatMap((e) => e.names);
    expect(names.filter((c, i) => names.indexOf(c) !== i)).toEqual([]);
  });
  it("splits a text into pictures and words", () => {
    const of = (t: string) => { const { arts, words } = splitEmoji(t); return [arts.map((a) => a.names[0]), words]; };
    expect(of("💧 Drink water")).toEqual([["water drop"], "Drink water"]);
    expect(of("Good ☀️ morning ☕")).toEqual([["sun", "coffee"], "Good morning"]);
    expect(of("👍🏽 ok")).toEqual([["thumbs up"], "ok"]);
    expect(of("Drink water")).toEqual([[], "Drink water"]);
  });
  it("keeps what it can draw and names what it can't", () => {
    expect(screenText("💦 Café ☀")).toBe("💧 Caf  ☀️");
    expect(undrawable("☀️ 🦄é a")).toEqual(["🦄", "é"]);
    expect(unknownEmoji("☀️ 🦄é a")).toEqual(["🦄"]);
    expect(cutText("ab💧c", 3)).toBe("ab");
  });
  it.each([["Time to drink some water!", "💧"], ["Good morning", "☀️"], ["Take my pills", "💊"], ["Stretch", null], ["Walk the dog", "🐶"], ["Go to sleep", "😴"]])("%s goes with %s", (m, e) => expect(emojiFor(m)).toBe(e));
  it.each([
    ["At 3 pm show a water drop emoji 💧 with the words Drink water", "At 3 pm show 💧 Drink water"],
    ["At 3 pm show a water drop emoji with the words Drink water", "At 3 pm show 💧 Drink water"],
    ["show the heart emoji at 9", "show ❤️ at 9"],
    ["show an emoji 🎉 and the text Party time at 6 pm", "show 🎉 Party time at 6 pm"],
    ["a clock that shows emoji and short texts", "a clock that shows emoji and short texts"],
  ])("%s", (said, read) => expect(emojiFromWords(said)).toBe(read));
});
