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

/** Colours people name that are no plastic of ours: drawn as said. */
const MORE_COLOURS: Record<string, string> = { pink: "#e88fae", rose: "#e88fae", navy: "#1f3a6e", teal: "#2f8f8b", turquoise: "#3fb0a8", brown: "#7a5236", beige: "#e3d3b4", mint: "#a3d9b8", lavender: "#b9a7dd", gold: "#d1a53a", maroon: "#7a2733", silver: "#b9bec6" };
const DARK: Partial<Record<Plastic, string>> = { red: "#8f2417", green: "#24523a", blue: "#1f3a6e", purple: "#55397f", orange: "#a8541b" };
const MORE = new RegExp(`\\b(${Object.keys(MORE_COLOURS).join("|")})\\b(?!\\s+(?:eyes?|lights?|leds?|lamps?|screen|display|text|face|wires?|button|tea|noise))`, "i");
/** The colour of the body a sentence names, as a hex, or null: "navy blue", "dark green", "pink", "red". */
export function hexIn(text: string): string | null {
  const more = text.match(MORE);
  if (more) return MORE_COLOURS[more[1].toLowerCase()];
  const last = plasticsIn(text).at(-1);
  if (!last) return null;
  return (/\bdark\s+$/i.test(text.slice(0, last.at)) && DARK[last.plastic]) || PLASTICS[last.plastic];
}

/** The nearest everyday word for a colour, so nobody has to read #3fa34d. */
export function colourName(hex: string): string {
  const own = plasticOf(hex);
  if (own) return own;
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
  const [max, min] = [Math.max(r, g, b), Math.min(r, g, b)];
  const light = (max + min) / 2;
  const d = max - min;
  if (max < 0.15) return "black";
  if (light > 0.82 ? d < 0.07 : d / max < 0.2) return light > 0.82 ? "white" : light < 0.25 ? "black" : "grey";
  const hue = (max === r ? ((g - b) / d + 6) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4) * 60;
  if ((hue < 20 || hue > 285) && light > 0.7) return "pink";
  if (hue >= 15 && hue < 45 && light < 0.38) return "brown";
  if (hue >= 20 && hue < 70 && light > 0.8 && d < 0.25) return "cream";
  const name = ([[14, "red"], [42, "orange"], [68, "yellow"], [160, "green"], [195, "teal"], [250, "blue"], [290, "purple"], [340, "pink"], [361, "red"]] as [number, string][]).find(([to]) => hue < to)![1];
  return light <= 0.26 ? `dark ${name}` : light > 0.88 ? `pale ${name}` : name;
}

export const plasticOf = (hex: string): Plastic | null => (Object.keys(PLASTICS) as Plastic[]).find((k) => PLASTICS[k] === hex.toLowerCase()) ?? null;
