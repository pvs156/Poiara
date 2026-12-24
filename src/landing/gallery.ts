/** The sentence the page opens with, and six more. tests/landing/reader.test.ts holds each to what the app makes of it. */
export const OPENING = "Build a desk robot with a friendly face and a clock that says good morning at 8 am";
export const GALLERY: { name: string; say: string }[] = [
  { name: "Mochi", say: "Desk companion with a friendly face that says hello at 9 am" },
  { name: "Static", say: "Yellow retro TV with a sleepy face that says goodnight at 10 pm" },
  { name: "Pebble", say: "Green pod with a face that reminds me to drink water at 11 am" },
  { name: "Bluebell", say: "Blue cube with a happy face that wakes me up at 7 am on weekdays" },
  { name: "Mono", say: "Quiet white pod clock with no face" },
  { name: "Plum", say: "Purple TV with a face that reminds me to stretch at 3 pm" },
];
const NAMES = ["Mochi", "Pip", "Bento", "Toast", "Olive", "Biscuit", "Nori", "Pickle"];
/** The same sentence always gets the same name. */
export const nameFor = (sentence: string): string => NAMES[[...sentence].reduce((a, c) => (a * 31 + c.charCodeAt(0)) >>> 0, 7) % NAMES.length];
