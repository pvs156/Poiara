/** Each plastic colours its whole room. Pure. */
import { PLASTICS, type Plastic } from "@/model/plastics";

export type Tone = {
  /** The wall behind the bot. */
  wall: string;
  /** Words on the wall. */
  ink: string;
  /** A darker wall: the clock, the logo at the end. */
  deep: string;
};
export const TONES: Record<Plastic, Tone> = {
  red: { wall: "#c9361c", ink: "#fff1e6", deep: "#96230d" },
  orange: { wall: "#dd7528", ink: "#291103", deep: "#a34d0d" },
  yellow: { wall: "#e2a40e", ink: "#291c00", deep: "#a87500" },
  green: { wall: "#38704a", ink: "#f0f8ea", deep: "#235033" },
  blue: { wall: "#2a6cbc", ink: "#f0f6ff", deep: "#184a8a" },
  purple: { wall: "#7c57ba", ink: "#f8f2ff", deep: "#593894" },
  white: { wall: "#cfc2ab", ink: "#241d12", deep: "#a2937a" },
  black: { wall: "#23272f", ink: "#eef1f5", deep: "#101216" },
};

/** The colours of the wires, drawn and listed. */
export const WIRE_HEX: Record<string, string> = { red: "#dd3a2a", black: "#23262c", yellow: "#e5ac12", blue: "#2f7bd0", green: "#3c8f55", orange: "#ee8233", white: "#b9b4aa", purple: "#8a63c4", brown: "#7a4f32", grey: "#8b9099" };

export type Rgb = [number, number, number];
export const rgb = (hex: string): Rgb => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)) as Rgb;
export const mix = (a: Rgb, b: Rgb, t: number): Rgb => a.map((v, i) => v + (b[i] - v) * t) as Rgb;
export const css = (c: Rgb): string => `rgb(${c.map(Math.round).join(" ")})`;

/** The plastic a colour is nearest to: its name in words. */
export const colourName = (hex: string): Plastic => nearest(hex);

/** The room for any colour a bot can have: that of the nearest plastic. */
export const toneOf = (hex: string): Tone => TONES[nearest(hex)];

function nearest(hex: string): Plastic {
  const c = rgb(hex);
  const far = (p: Plastic) => rgb(PLASTICS[p]).reduce((a, v, i) => a + (v - c[i]) ** 2, 0);
  return (Object.keys(PLASTICS) as Plastic[]).reduce((a, b) => (far(b) < far(a) ? b : a));
}
