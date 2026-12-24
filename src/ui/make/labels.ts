/** The names beside the parts while the robot is cut open, and which piece of it is under the pointer. */
import type { Spot, Stage } from "@/landing/stage/stage";
import type { PartId } from "@/model/ids";
import type { Piece } from "./view";

export type Label = { id: PartId; at: Spot; side: "l" | "r"; /** How far down the picture its name stands, 0..1. */ y: number; /** Said in place of a model name that is too long to stand there. */ short?: string };
export const LABELS: Label[] = [
  { id: "esp32s3-waveshare", at: "board", side: "r", y: 0.8, short: "Waveshare ESP32-S3" },
  { id: "ips-2.4-ili9341", at: "screen", side: "l", y: 0.24 },
  { id: "buzzer-ps1240", at: "sound", side: "l", y: 0.56 },
  { id: "esp32s3-devkitc1", at: "board", side: "r", y: 0.8 },
  { id: "ips-2.4-st7789", at: "screen", side: "l", y: 0.24 },
  { id: "servo-sg90", at: "servo", side: "l", y: 0.62 },
  { id: "power-hub", at: "power", side: "l", y: 0.84 },
  { id: "buzzer-passive-12mm", at: "sound", side: "r", y: 0.56 },
  { id: "speaker-28mm", at: "sound", side: "r", y: 0.56 },
];

export type Size = { w: number; h: number };
/** Where a name stands and the line from it to its part. `wide`: there is room for what the part is. */
export function place(l: Label, { w, h }: Size, wide: boolean, to: { x: number; y: number }) {
  const left = l.side === "l";
  const x = left ? Math.max(wide ? 150 : 84, w / 2 - 330) : Math.min(w - (wide ? 175 : 62), w / 2 + 215);
  const y = l.y * h;
  const from = left ? x + 12 : x - 12;
  const bend = (to.x - from) * 0.5;
  return { x, y, path: `M${from} ${y}C${from + bend} ${y},${to.x - bend} ${to.y},${to.x} ${to.y}` };
}

/** The piece at this point of the picture: the screen by its place, the rest by height. Null: beside the robot. */
export function pieceAt(stage: Pick<Stage, "at">, x: number, y: number, nods: boolean): Piece | null {
  const a = stage.at("screen");
  const f = stage.at("face");
  const n = stage.at("neck");
  if (!a || !f || !n) return null;
  const c = { x: (a.x + f.x) / 2, y: (a.y + f.y) / 2 };
  const w = Math.abs(a.x - f.x);
  const h = Math.abs(a.y - f.y);
  if (Math.hypot(x - c.x, y - c.y) / Math.max(1, w / 60) > 190) return null;
  if (Math.abs(x - c.x) < w * 0.75 && Math.abs(y - c.y) < h * 0.75) return "screen";
  if (!nods) return "body";
  return Math.abs(y - n.y) < h * 0.28 ? "neck" : y < n.y ? "head" : "body";
}
