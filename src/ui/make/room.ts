/** The colours around the robot: a pale room of its own plastic, and that plastic for the one button that matters. Pure. */
import { css, mix, rgb, toneOf, TONES } from "@/landing/tones";

export type Room = { room: string; tone: string; toneInk: string; /** The lines of its drawing, 0..255. */ line: [number, number, number] };

export function roomOf(hex: string): Room {
  const t = toneOf(hex);
  const wall = rgb(t.wall);
  const line = mix(wall, [30, 20, 20], 0.3);
  // White and black would give a room of nearly their own colour, and the robot would be lost in it.
  if (t === TONES.white) return { room: css([226, 219, 206]), tone: "#4a3f2b", toneInk: "#fff", line };
  return { room: css(t === TONES.black ? [222, 225, 230] : mix(wall, [255, 252, 249], 0.86)), tone: t.wall, toneInk: t.ink, line };
}
