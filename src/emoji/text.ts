/**
 * Emoji in the words the screen shows: which ones are in a text, and what is left without them. Pure.
 * firmware/poiara/emoji_core.h splits a text the same way; tests/emoji/firmware.test.ts runs both.
 */
import { EMOJI, type EmojiArt } from "./art";

/** Shown side by side above the words. More than this are left out. */
export const EMOJI_SHOWN = 3;
/** Characters that only change how the emoji before them looks. */
const DRESSING = /[\u200d\ufe0e\ufe0f\u20e3]|[\u{1f3fb}-\u{1f3ff}]/gu;
/** Pictures: what a phone's emoji keyboard types. */
const PICTURE = /\p{Extended_Pictographic}|[\u{1f1e6}-\u{1f1ff}]/u;

const byChar = new Map<string, EmojiArt>(EMOJI.flatMap((e) => [e.char, ...[...(e.same ?? "")]].map((c): [string, EmojiArt] => [c.replace(DRESSING, ""), e])));
/** The picture the bot draws for this character, or undefined. */
export const artFor = (char: string): EmojiArt | undefined => byChar.get(char.replace(DRESSING, ""));
/** Every character the bot knows, with its picture's place in EMOJI. For the firmware's table. */
export const EMOJI_CHARS: [codePoint: number, art: number][] = [...byChar].map(([c, e]): [number, number] => [c.codePointAt(0)!, EMOJI.indexOf(e)]).sort((a, b) => a[0] - b[0]);

export type SplitText = { arts: EmojiArt[]; /** Without the emoji it draws and what dresses them. */ words: string };
export function splitEmoji(text: string): SplitText {
  const arts: EmojiArt[] = [];
  let words = "";
  for (const c of text.replace(DRESSING, "")) {
    const art = byChar.get(c);
    if (!art) words += c;
    else {
      if (arts.length < EMOJI_SHOWN) arts.push(art);
      words += " ";
    }
  }
  return { arts, words: words.split(" ").filter(Boolean).join(" ") };
}
export const wordsOnly = (text: string): string => splitEmoji(text).words;

/** The text in characters the screen has: plain letters and the emoji it draws, each written the way EMOJI does. */
export const screenText = (text: string): string =>
  [...text.replace(DRESSING, "")].map((c) => byChar.get(c)?.char ?? (/[\x20-\x7e]/.test(c) ? c : " ")).join("");
/** What the screen can't show of this text, once each. */
export const undrawable = (text: string): string[] => [...new Set([...text.replace(DRESSING, "")].filter((c) => !byChar.has(c) && !/[\x20-\x7e]/.test(c)))];
/** Emoji in the text that the bot has no picture of. */
export const unknownEmoji = (text: string): string[] => undrawable(text).filter((c) => PICTURE.test(c));

/** At most `max` UTF-16 units, never half an emoji. */
export function cutText(text: string, max: number): string {
  let out = "";
  for (const c of text) {
    if (out.length + c.length > max) break;
    out += c;
  }
  return out;
}

/** The emoji that goes with a message, or null when none clearly does. */
export const emojiFor = (message: string): string | null => EMOJI.find((e) => e.goesWith?.test(message))?.char ?? null;

const NAMED = new Map(EMOJI.flatMap((e) => e.names.map((n): [string, string] => [n, e.char])));
const longest = [...NAMED.keys()].sort((a, b) => b.length - a.length);
/** "a water drop emoji", with the emoji itself after it or not. */
const BY_NAME = new RegExp(String.raw`(?:\b(?:an?|the|some)\s+)?\b(${longest.join("|")})\s+emojis?\b(?:\s*(\p{Extended_Pictographic}\ufe0f?))?`, "giu");
const BY_SIGN = /(?:\b(?:an?|the|some)\s+)?\bemojis?\s*(?=\p{Extended_Pictographic})/giu;
const WITH_WORDS = /(\p{Extended_Pictographic}\ufe0f?)\s*,?\s*(?:(?:and|with|plus|saying|that\s+says)\s+)+(?:the\s+|a\s+)?(?:(?:words?|text|message)\s*:?\s+)?/giu;
/** "Remind me to call at 6 with an emoji": how, not what. */
const ANY_EMOJI = /\s+with\s+(?:(?:an?|some|the|cute|nice|matching|fitting)\s+)*emojis?\b/gi;
const WITH_SIGN = /\s+with\s+(?=\p{Extended_Pictographic})/giu;
/** "show a water drop emoji with the words Drink water" → "show 💧 Drink water". */
export const emojiFromWords = (message: string): string =>
  message.replace(BY_NAME, (_, name: string, sign?: string) => sign ?? NAMED.get(name.toLowerCase())!).replace(BY_SIGN, "").replace(ANY_EMOJI, "").replace(WITH_SIGN, " ").replace(WITH_WORDS, "$1 ");

/** The ones it can draw, for a sentence. */
export const EMOJI_LIST = EMOJI.map((e) => e.char).join(" ");
