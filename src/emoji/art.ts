/**
 * The emoji the bot's screen can draw. Our own pictures, made of discs, boxes and triangles on a 100 × 100 grid, so the
 * firmware needs no picture files. scripts/build-emoji.ts writes firmware/poiara/emoji_art.h from this list. Pure data.
 */

/** `lit`: whether the one-colour screen lights it. Details inside a lit shape are left dark there. */
export const EMOJI_COLOURS = {
  black: { hex: "#000000", lit: false },
  /** Dark details: eyes, mouths, lines. */
  dark: { hex: "#4a2b12", lit: false },
  /** Dark in colour, but lit on the one-colour screen: a clock's hands on its dark face there. */
  ink: { hex: "#3a2a1a", lit: true },
  white: { hex: "#ffffff", lit: true },
  /** White in colour, dark on the one-colour screen: a tick on its box. */
  snow: { hex: "#ffffff", lit: false },
  yellow: { hex: "#ffcb3d", lit: true },
  gold: { hex: "#f09a1a", lit: true },
  orange: { hex: "#ff7f27", lit: true },
  red: { hex: "#f0384a", lit: true },
  /** Red on a lit face: dark on the one-colour screen. */
  rose: { hex: "#f0384a", lit: false },
  pink: { hex: "#ff85b3", lit: true },
  blush: { hex: "#ff8f5a", lit: false },
  blue: { hex: "#3fa9f5", lit: true },
  sky: { hex: "#c4e8ff", lit: false },
  green: { hex: "#4cb944", lit: true },
  brown: { hex: "#9b6236", lit: true },
  grey: { hex: "#b4bcc6", lit: true },
} as const;
export type EmojiColour = keyof typeof EMOJI_COLOURS;

/** Whole numbers from 0 to 100. A box's last number is how round its corners are. */
export type EmojiShape =
  | ["disc", x: number, y: number, r: number, EmojiColour]
  | ["box", x: number, y: number, w: number, h: number, r: number, EmojiColour]
  | ["tri", x1: number, y1: number, x2: number, y2: number, x3: number, y3: number, EmojiColour];

export type EmojiArt = {
  char: string;
  /** What a person calls it: "a water drop emoji". The first is its name. */
  names: string[];
  /** Other emoji that mean the same picture. */
  same?: string;
  /** Beginnings of words in a message it goes with. */
  goesWith?: RegExp;
  shapes: EmojiShape[];
};

const HEAD: EmojiShape = ["disc", 50, 50, 46, "yellow"];
const SMILE: EmojiShape[] = [["disc", 50, 56, 24, "dark"], ["disc", 50, 48, 25, "yellow"]];
const EYES: EmojiShape[] = [["disc", 34, 42, 7, "dark"], ["disc", 66, 42, 7, "dark"]];
const CHEEKS: EmojiShape[] = [["disc", 20, 58, 7, "blush"], ["disc", 80, 58, 7, "blush"]];
const heartEye = (x: number): EmojiShape[] => [["disc", x - 6, 36, 8, "rose"], ["disc", x + 6, 36, 8, "rose"], ["tri", x - 14, 39, x + 14, 39, x, 56, "rose"]];
const around = (n: number, r: number, turn = 0): [number, number][] => Array.from({ length: n }, (_, i) => [Math.round(50 + r * Math.sin(((i + turn) * 2 * Math.PI) / n)), Math.round(50 - r * Math.cos(((i + turn) * 2 * Math.PI) / n))]);
const star = (): EmojiShape[] => {
  const out = around(5, 49), inn = around(5, 21, 0.5);
  const points = out.map(([x, y], i): EmojiShape => ["tri", x, y, ...inn[i], ...inn[(i + 4) % 5], "yellow"]);
  const middle = [1, 2, 3].map((i): EmojiShape => ["tri", ...inn[0], ...inn[i], ...inn[i + 1], "yellow"]);
  return [...middle, ...points];
};
const rays = (): EmojiShape[] => around(8, 49).map(([x, y], i) => ["tri", x, y, ...around(8, 30, 0.38)[i], ...around(8, 30, 0.62)[(i + 7) % 8], "gold"]);

export const EMOJI: EmojiArt[] = [
  { char: "😊", names: ["smile", "smiley", "smiling", "happy"], same: "🙂☺😀😃😄😁", goesWith: /\b(?:smile|happy|hello|hi|welcome|well done)/i, shapes: [HEAD, ...SMILE, ...EYES, ...CHEEKS] },
  { char: "😂", names: ["laughing", "laugh", "joy"], same: "🤣😆😅", goesWith: /\b(?:laugh|joke|funny)/i, shapes: [HEAD, ["disc", 50, 54, 28, "dark"], ["box", 20, 24, 60, 31, 0, "yellow"], ["box", 28, 55, 44, 8, 0, "snow"], ["box", 22, 38, 20, 6, 3, "dark"], ["box", 58, 38, 20, 6, 3, "dark"], ["disc", 13, 58, 11, "blue"], ["disc", 87, 58, 11, "blue"]] },
  { char: "😍", names: ["heart eyes", "in love"], same: "🥰😘", shapes: [HEAD, ...SMILE, ...heartEye(31), ...heartEye(69)] },
  { char: "😎", names: ["sunglasses", "cool"], shapes: [HEAD, ...SMILE, ["box", 12, 32, 34, 22, 9, "dark"], ["box", 54, 32, 34, 22, 9, "dark"], ["box", 42, 35, 16, 5, 0, "dark"]] },
  { char: "😉", names: ["wink", "winking"], shapes: [HEAD, ...SMILE, ["disc", 34, 42, 7, "dark"], ["box", 57, 39, 19, 6, 3, "dark"], ...CHEEKS] },
  { char: "😢", names: ["sad", "crying"], same: "😭🙁☹😞😔", goesWith: /\bsad/i, shapes: [HEAD, ["disc", 50, 76, 15, "dark"], ["disc", 50, 81, 14, "yellow"], ...EYES, ["disc", 28, 64, 9, "blue"], ["tri", 20, 61, 36, 61, 28, 48, "blue"]] },
  { char: "😴", names: ["sleeping", "sleepy", "asleep"], same: "🥱😪💤", goesWith: /\b(?:sleep|bed|nap|good ?night|rest)/i, shapes: [HEAD, ["box", 22, 44, 20, 6, 3, "dark"], ["box", 54, 44, 20, 6, 3, "dark"], ["disc", 48, 68, 9, "dark"], ["disc", 85, 17, 15, "black"], ["box", 74, 5, 21, 5, 0, "white"], ["box", 74, 25, 21, 5, 0, "white"], ["tri", 88, 9, 95, 9, 74, 26, "white"], ["tri", 95, 9, 81, 26, 74, 26, "white"]] },
  { char: "❤️", names: ["heart", "red heart", "love"], same: "♥💖💕💗🧡💛💚💙💜", goesWith: /\b(?:love|heart|mum|mom|dad|miss you)/i, shapes: [["disc", 28, 32, 24, "red"], ["disc", 72, 32, 24, "red"], ["box", 28, 32, 44, 18, 0, "red"], ["tri", 8, 45, 92, 45, 50, 95, "red"], ["disc", 25, 28, 6, "sky"]] },
  { char: "⭐", names: ["star"], same: "🌟✨", goesWith: /\b(?:star|great|proud|goal)/i, shapes: star() },
  { char: "☀️", names: ["sun", "sunny", "sunshine"], same: "🌞🌅🌤", goesWith: /\b(?:good morning|morning|sun|wake|rise)/i, shapes: [...rays(), ["disc", 50, 50, 25, "yellow"]] },
  { char: "🌙", names: ["moon"], same: "🌛🌜🌚", goesWith: /\b(?:night|evening|moon|lights off)/i, shapes: [["disc", 46, 52, 44, "yellow"], ["disc", 65, 41, 34, "black"]] },
  { char: "☁️", names: ["cloud", "cloudy"], shapes: [["disc", 27, 60, 21, "white"], ["disc", 52, 44, 27, "white"], ["disc", 76, 61, 19, "white"], ["box", 26, 58, 51, 23, 10, "white"]] },
  { char: "🌧️", names: ["rain", "rainy", "rain cloud"], same: "☔🌦", goesWith: /\b(?:rain|umbrella)/i, shapes: [["disc", 27, 42, 19, "grey"], ["disc", 52, 28, 24, "grey"], ["disc", 76, 43, 17, "grey"], ["box", 26, 40, 51, 21, 9, "grey"], ["box", 26, 70, 7, 20, 3, "blue"], ["box", 47, 76, 7, 20, 3, "blue"], ["box", 68, 70, 7, 20, 3, "blue"]] },
  { char: "💧", names: ["water drop", "droplet", "water", "drop"], same: "💦🚰🥛🥤🫗", goesWith: /\b(?:water|drink|hydrat|sip|thirst)/i, shapes: [["disc", 50, 64, 31, "blue"], ["tri", 22, 51, 78, 51, 50, 4, "blue"], ["disc", 38, 68, 8, "sky"]] },
  { char: "🔥", names: ["fire", "flame"], goesWith: /\b(?:fire|streak|hot|stove|oven)/i, shapes: [["disc", 50, 66, 31, "orange"], ["tri", 20, 60, 46, 3, 70, 48, "orange"], ["tri", 50, 52, 81, 63, 78, 26, "orange"], ["disc", 50, 76, 18, "yellow"], ["tri", 34, 68, 66, 68, 50, 40, "yellow"]] },
  { char: "🌱", names: ["plant", "seedling", "sprout"], same: "🌿🪴🍀🌵☘", goesWith: /\b(?:plant|garden|grow|flowers?)/i, shapes: [["box", 47, 46, 7, 50, 3, "green"], ["disc", 26, 36, 18, "green"], ["tri", 14, 49, 40, 25, 50, 62, "green"], ["disc", 75, 26, 20, "green"], ["tri", 59, 14, 88, 41, 50, 54, "green"]] },
  { char: "🌸", names: ["flower", "blossom"], same: "🌼🌺🌷🌹💐🌻", shapes: [...around(5, 28).map(([x, y]): EmojiShape => ["disc", x, y, 20, "pink"]), ["disc", 50, 50, 12, "gold"], ["disc", 50, 50, 7, "dark"]] },
  { char: "☕", names: ["coffee", "tea", "cup"], same: "🍵🫖", goesWith: /\b(?:coffee|tea|break)\b/i, shapes: [["disc", 76, 58, 16, "white"], ["disc", 76, 58, 8, "black"], ["box", 16, 38, 58, 48, 14, "white"], ["box", 23, 43, 44, 9, 4, "dark"], ["box", 6, 90, 78, 7, 3, "white"], ["box", 28, 12, 6, 19, 3, "grey"], ["box", 42, 7, 6, 24, 3, "grey"], ["box", 56, 12, 6, 19, 3, "grey"]] },
  { char: "🍎", names: ["apple", "fruit"], same: "🍏🍓🍊🍌", goesWith: /\b(?:snack|fruit|apple|healthy)/i, shapes: [["box", 47, 10, 6, 28, 3, "brown"], ["disc", 64, 18, 10, "green"], ["disc", 32, 54, 25, "red"], ["disc", 68, 54, 25, "red"], ["disc", 41, 70, 25, "red"], ["disc", 59, 70, 25, "red"], ["disc", 25, 48, 6, "sky"]] },
  { char: "🍽️", names: ["plate", "meal", "food"], same: "🍴🥗🍕🍔🍲", goesWith: /\b(?:lunch|dinner|breakfast|eat|meal|food|cook)/i, shapes: [["disc", 50, 50, 31, "white"], ["disc", 50, 50, 21, "grey"], ["disc", 50, 50, 17, "snow"], ["box", 6, 12, 3, 24, 1, "grey"], ["box", 11, 12, 3, 24, 1, "grey"], ["box", 3, 32, 14, 9, 4, "grey"], ["box", 7, 36, 6, 54, 3, "grey"], ["box", 85, 12, 11, 42, 5, "grey"], ["box", 86, 40, 6, 50, 3, "grey"]] },
  { char: "🎂", names: ["cake", "birthday cake", "birthday"], same: "🍰🧁", goesWith: /\bbirthday/i, shapes: [["box", 46, 26, 8, 26, 2, "blue"], ["disc", 50, 15, 8, "yellow"], ["box", 12, 52, 76, 40, 8, "pink"], ["box", 12, 48, 76, 16, 8, "snow"], ["disc", 28, 64, 7, "snow"], ["disc", 50, 65, 8, "snow"], ["disc", 72, 64, 7, "snow"], ["box", 4, 91, 92, 6, 3, "grey"]] },
  { char: "🎉", names: ["party", "party popper", "confetti", "celebration"], same: "🎊🥳🎈", goesWith: /\b(?:party|congrat|celebrat|hooray|yay|friday|done)/i, shapes: [["tri", 6, 95, 24, 42, 58, 76, "gold"], ["tri", 14, 72, 19, 57, 43, 81, "red"], ["disc", 46, 34, 6, "red"], ["disc", 66, 14, 6, "blue"], ["disc", 88, 34, 6, "green"], ["disc", 70, 48, 6, "pink"], ["disc", 90, 66, 6, "yellow"], ["disc", 40, 10, 6, "yellow"], ["box", 58, 28, 13, 6, 2, "green"], ["box", 74, 64, 6, 13, 2, "blue"], ["box", 82, 8, 7, 13, 2, "pink"]] },
  { char: "🎁", names: ["gift", "present"], goesWith: /\b(?:gift|present)/i, shapes: [["disc", 36, 20, 13, "yellow"], ["disc", 36, 20, 6, "black"], ["disc", 64, 20, 13, "yellow"], ["disc", 64, 20, 6, "black"], ["box", 12, 48, 76, 47, 6, "red"], ["box", 6, 31, 88, 20, 5, "red"], ["box", 43, 31, 14, 64, 0, "yellow"], ["box", 41, 31, 2, 64, 0, "dark"], ["box", 57, 31, 2, 64, 0, "dark"]] },
  { char: "🔔", names: ["bell"], same: "🛎", goesWith: /\b(?:remember|don't forget|remind|bell)/i, shapes: [["disc", 50, 10, 7, "gold"], ["disc", 50, 40, 29, "yellow"], ["box", 21, 40, 58, 34, 0, "yellow"], ["box", 10, 71, 80, 10, 5, "gold"], ["disc", 50, 87, 9, "gold"]] },
  { char: "⏰", names: ["alarm clock", "clock", "alarm"], same: "🕒🕐⌚⏱⏲🕛", goesWith: /\b(?:time to|time for|late|meeting|call|leave|alarm|clock)/i, shapes: [["disc", 22, 18, 14, "red"], ["disc", 78, 18, 14, "red"], ["tri", 20, 97, 34, 82, 24, 76, "red"], ["tri", 80, 97, 66, 82, 76, 76, "red"], ["disc", 50, 54, 41, "red"], ["disc", 50, 54, 32, "snow"], ["box", 47, 32, 6, 25, 3, "ink"], ["box", 47, 51, 22, 6, 3, "ink"]] },
  { char: "💊", names: ["pill", "medicine", "tablet"], same: "🩹💉", goesWith: /\b(?:pill|medicine|medication|vitamin|tablet|meds)/i, shapes: [["box", 4, 31, 92, 38, 19, "white"], ["box", 4, 31, 38, 38, 19, "red"], ["box", 25, 31, 25, 38, 0, "red"], ["box", 49, 31, 3, 38, 0, "dark"], ["box", 18, 38, 24, 5, 2, "sky"]] },
  { char: "📖", names: ["book", "books"], same: "📚📕📗📘📙", goesWith: /\b(?:read|book|study|homework|learn)/i, shapes: [["box", 2, 22, 96, 66, 6, "blue"], ["box", 7, 16, 42, 64, 4, "white"], ["box", 51, 16, 42, 64, 4, "white"], ["box", 14, 28, 27, 4, 0, "dark"], ["box", 14, 40, 27, 4, 0, "dark"], ["box", 14, 52, 18, 4, 0, "dark"], ["box", 59, 28, 27, 4, 0, "dark"], ["box", 59, 40, 27, 4, 0, "dark"], ["box", 59, 52, 18, 4, 0, "dark"]] },
  { char: "✅", names: ["tick", "check", "check mark"], same: "✔☑", goesWith: /\b(?:done|finish|complete|check)/i, shapes: [["box", 5, 5, 90, 90, 18, "green"], ["tri", 20, 52, 30, 42, 44, 76, "snow"], ["tri", 30, 42, 44, 56, 44, 76, "snow"], ["tri", 44, 56, 72, 25, 82, 35, "snow"], ["tri", 44, 56, 82, 35, 44, 76, "snow"]] },
  { char: "👍", names: ["thumbs up", "thumb", "thumb up"], goesWith: /\b(?:good job|nice work|keep going)/i, shapes: [["box", 6, 46, 18, 44, 4, "blue"], ["box", 29, 44, 50, 46, 12, "yellow"], ["tri", 29, 58, 62, 48, 44, 18, "yellow"], ["disc", 50, 17, 11, "yellow"], ["box", 40, 17, 21, 36, 9, "yellow"], ["box", 57, 55, 24, 3, 0, "dark"], ["box", 57, 66, 24, 3, 0, "dark"], ["box", 57, 77, 22, 3, 0, "dark"]] },
  { char: "🐱", names: ["cat", "kitty", "kitten"], same: "🐈😺😸", goesWith: /\b(?:cat|kitty|litter)\b/i, shapes: [["tri", 10, 6, 12, 54, 50, 24, "orange"], ["tri", 90, 6, 88, 54, 50, 24, "orange"], ["disc", 50, 57, 40, "orange"], ["disc", 33, 50, 7, "dark"], ["disc", 67, 50, 7, "dark"], ["tri", 43, 62, 57, 62, 50, 70, "dark"], ["box", 48, 69, 3, 8, 0, "dark"], ["box", 14, 64, 18, 3, 0, "dark"], ["box", 14, 73, 18, 3, 0, "dark"], ["box", 68, 64, 18, 3, 0, "dark"], ["box", 68, 73, 18, 3, 0, "dark"]] },
  { char: "🐶", names: ["dog", "puppy"], same: "🐕🐾🦮", goesWith: /\b(?:dog|puppy|walk)\b/i, shapes: [["disc", 50, 50, 37, "gold"], ["box", 4, 14, 24, 52, 12, "brown"], ["box", 72, 14, 24, 52, 12, "brown"], ["disc", 50, 68, 22, "white"], ["disc", 35, 44, 6, "dark"], ["disc", 65, 44, 6, "dark"], ["box", 41, 55, 18, 12, 6, "dark"], ["box", 48, 65, 4, 10, 0, "dark"], ["disc", 50, 80, 6, "red"]] },
  { char: "🎵", names: ["music", "music note", "note"], same: "🎶🎼", goesWith: /\b(?:music|song|practi[cs]e|piano|guitar)/i, shapes: [["disc", 24, 78, 16, "blue"], ["disc", 74, 70, 16, "blue"], ["box", 32, 20, 8, 58, 0, "blue"], ["box", 82, 12, 8, 58, 0, "blue"], ["tri", 32, 20, 90, 10, 90, 28, "blue"], ["tri", 32, 20, 90, 28, 32, 38, "blue"]] },
  { char: "🚀", names: ["rocket"], goesWith: /\b(?:launch|rocket|let's go|start work)/i, shapes: [["tri", 30, 52, 30, 84, 12, 84, "red"], ["tri", 70, 52, 70, 84, 88, 84, "red"], ["tri", 38, 78, 62, 78, 50, 99, "yellow"], ["box", 30, 28, 40, 52, 10, "white"], ["tri", 30, 36, 70, 36, 50, 2, "red"], ["disc", 50, 48, 10, "dark"], ["disc", 50, 48, 7, "blue"]] },
  { char: "🏠", names: ["house", "home"], same: "🏡", goesWith: /\b(?:home|house)\b/i, shapes: [["box", 18, 46, 64, 48, 3, "yellow"], ["tri", 2, 50, 98, 50, 50, 6, "red"], ["box", 42, 64, 17, 30, 2, "dark"], ["box", 24, 58, 13, 13, 1, "sky"], ["box", 64, 58, 13, 13, 1, "sky"]] },
];
