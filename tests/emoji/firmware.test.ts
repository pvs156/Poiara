/** emoji_core.h, compiled for this computer, against src/emoji/text.ts. */
import { it, expect } from "vitest";
import { EMOJI } from "@/emoji/art";
import { splitEmoji } from "@/emoji/text";
import { describeHost, hostCpp } from "../v1/_kit/hostCpp";

const host = hostCpp("tests/emoji/host.cpp", { arduinoJson: false });
describeHost(host, "emoji_core.h", () => {
  it.each(["💧 Drink water", "Good ☀️ morning ☕", "👍🏽 ok", "plain  words", "🎉🎂😊🔥 x", "🦄 is not known", "", ...EMOJI.map((e) => `${e.char}${[...(e.same ?? "")].at(-1) ?? ""} a`)])("splits %s as the browser does", (text) => {
    const { arts, words } = splitEmoji(text);
    expect(host.run(text).stdout).toBe(`${arts.map((a) => `${EMOJI.indexOf(a)},`).join("")}|${words}`);
  });
  it("keeps to its room, and never splits a character", () => expect(host.run("abcdefghij🦄k", "small").stdout).toBe("|abcdefghij"));
});
