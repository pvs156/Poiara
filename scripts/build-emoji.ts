/** Writes firmware/poiara/emoji_art.h from src/emoji/art.ts: npx tsx scripts/build-emoji.ts */
import { writeFileSync } from "node:fs";
import { pathToFileURL } from "node:url";
import { EMOJI, EMOJI_COLOURS, type EmojiColour } from "../src/emoji/art";
import { EMOJI_CHARS } from "../src/emoji/text";

export const EMOJI_HEADER = "firmware/poiara/emoji_art.h";

export function rgb565(hex: string): number {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
  return ((r >> 3) << 11) | ((g >> 2) << 5) | (b >> 3);
}
const hex = (n: number, digits: number) => `0x${n.toString(16).toUpperCase().padStart(digits, "0")}`;

export function emojiHeader(): string {
  const colours = Object.keys(EMOJI_COLOURS) as EmojiColour[];
  let at = 0;
  const starts = EMOJI.map((e) => [at, (at += e.shapes.length)][0]);
  const shape = (s: (typeof EMOJI)[number]["shapes"][number]) => {
    const n = s.slice(1, -1) as number[];
    return `{${s[0] === "disc" ? "EMOJI_DISC" : s[0] === "box" ? "EMOJI_BOX" : "EMOJI_TRI"}, ${colours.indexOf(s[s.length - 1] as EmojiColour)}, {${[...n, 0, 0, 0].slice(0, 6).join(", ")}}},`;
  };
  return `#pragma once
// Written by scripts/build-emoji.ts from src/emoji/art.ts. Change that file, not this one.
// The pictures: discs, boxes and triangles on a 100 x 100 grid.
#include <stdint.h>

enum : uint8_t { EMOJI_DISC, EMOJI_BOX, EMOJI_TRI };
struct EmojiShape {
  uint8_t kind, colour;
  uint8_t at[6];
};
/** RGB565, and whether the one-colour screen lights it. */
struct EmojiColour {
  uint16_t rgb;
  bool lit;
};
static const EmojiColour EMOJI_COLOURS[] = {
${colours.map((c) => `  {${hex(rgb565(EMOJI_COLOURS[c].hex), 4)}, ${EMOJI_COLOURS[c].lit}},  // ${c}`).join("\n")}
};
static const EmojiShape EMOJI_SHAPES[] = {
${EMOJI.map((e) => `  // ${e.names[0]}\n${e.shapes.map((s) => `  ${shape(s)}`).join("\n")}`).join("\n")}
};
struct EmojiArt {
  uint16_t first;
  uint8_t count;
};
static const EmojiArt EMOJI_ARTS[] = {
${EMOJI.map((e, i) => `  {${starts[i]}, ${e.shapes.length}},  // ${e.names[0]}`).join("\n")}
};
/** Every emoji it knows, in order, and its picture. */
struct EmojiChar {
  uint32_t code;
  uint8_t art;
};
static const EmojiChar EMOJI_CHARS[] = {
${EMOJI_CHARS.map(([code, art]) => `  {${hex(code, 5)}, ${art}},`).join("\n")}
};
static const int EMOJI_CHAR_COUNT = sizeof(EMOJI_CHARS) / sizeof(EMOJI_CHARS[0]);
`;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) writeFileSync(EMOJI_HEADER, emojiHeader());
