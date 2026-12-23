/** The plastics a sentence can name: the colour the bot is drawn and planned in. Pure. */

export const PLASTICS = {
  red: "#e5472b",
  orange: "#ef8a43",
  yellow: "#efb521",
  green: "#4e8a5b",
  blue: "#3f86d6",
  purple: "#9673cf",
  white: "#ece3d3",
  black: "#3a414d",
} as const;
export type Plastic = keyof typeof PLASTICS;

const WORDS: Record<string, Plastic> = {
  red: "red", tomato: "red", coral: "red",
  orange: "orange", apricot: "orange", peach: "orange",
  yellow: "yellow", butter: "yellow",
  green: "green", moss: "green",
  blue: "blue", sky: "blue",
  purple: "purple", lilac: "purple", violet: "purple",
  white: "white", cream: "white",
  black: "black", grey: "black", gray: "black",
};
/** "Green eyes" and "a red light" are not the colour of the body, and nor is "not blue". */
const NAMED = new RegExp(`(?<!\\b(?:not|no|never|isn't|except)\\s+)\\b(${Object.keys(WORDS).join("|")})\\b(?!\\s+(?:eyes?|lights?|leds?|lamps?|screen|display|text|face|wires?|button|tea|noise))`, "gi");

/** Every colour of the body a sentence names, in order, with where the word is. */
export function plasticsIn(text: string): { plastic: Plastic; at: number; word: string }[] {
  return [...text.matchAll(NAMED)].map((m) => ({ plastic: WORDS[m[1].toLowerCase()], at: m.index, word: m[0] }));
}

/** The colour a description asks for: the last one it names. */
export function plasticIn(text: string): Plastic | null {
  return plasticsIn(text).at(-1)?.plastic ?? null;
}

export const plasticOf = (hex: string): Plastic | null => (Object.keys(PLASTICS) as Plastic[]).find((k) => PLASTICS[k] === hex.toLowerCase()) ?? null;
