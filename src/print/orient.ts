/**
 * How each piece lies on the print bed: a fixed turn per body and piece. Pure.
 * The CAD builds every piece where it sits in the finished bot (x across, y front to back, front at −y, z up).
 * Here a piece is turned, never mirrored, and moved so its lowest point is on the bed and its corner at the origin.
 */
import type { PieceName, StyleId } from "@/model/ids";
import { STYLES } from "@/geometry/styles";

/** A 3 × 3 matrix, row by row: x' = r0·x + r1·y + r2·z, and so on. Always a pure turn (determinant 1). */
export type Turn = readonly [number, number, number, number, number, number, number, number, number];

export const TURNS = {
  /** As it stands in the bot. */
  upright: [1, 0, 0, 0, 1, 0, 0, 0, 1],
  /** The front (−y) goes down. */
  frontDown: [1, 0, 0, 0, 0, -1, 0, 1, 0],
  /** The back (+y) goes down. */
  backDown: [1, 0, 0, 0, 0, 1, 0, -1, 0],
  /** The +x end goes down: the hinge pin's cap. */
  capDown: [0, 0, 1, 0, 1, 0, -1, 0, 0],
  /** Upside down: the top goes on the bed. */
  topDown: [1, 0, 0, 0, -1, 0, 0, 0, -1],
} as const satisfies Record<string, Turn>;
export type TurnName = keyof typeof TURNS;

const NODDING: Record<PieceName, { turn: TurnName; lay: string }> = {
  // The words "as exported, open bottom on the bed" are the pack's own, kept from before the files were turned.
  body: { turn: "upright", lay: "as exported, flat bottom on the bed" },
  head: { turn: "upright", lay: "as exported, open bottom on the bed (top face up)" },
  neck: { turn: "frontDown", lay: "as exported, lying on its flat front face" },
  back: { turn: "backDown", lay: "as exported, outside face on the bed" },
  pin: { turn: "capDown", lay: "as exported, standing on its cap" },
  frame: { turn: "frontDown", lay: "as exported, lying on its front face; print it in black or another dark plastic" },
  "board-clamp": { turn: "topDown", lay: "as exported, flat side on the bed" },
  "screen-clamp": { turn: "backDown", lay: "as exported, flat side on the bed" },
  "button-holder": { turn: "topDown", lay: "as exported, flat side on the bed" },
};
/** The neck of the current bodies lies on its back: everything on it reaches up from there. */
const KIT_NECK = { turn: "backDown", lay: "as exported, lying on its flat back" } as const;
const ONE_BLOCK: Partial<typeof NODDING> = {
  body: { turn: "frontDown", lay: "as exported, front face on the bed (the screen window points down)" },
  back: { turn: "backDown", lay: "as exported, outside face on the bed" },
};

const how = (styleId: StyleId, piece: PieceName, kit: boolean) => (kit && piece === "neck" ? KIT_NECK : null) ?? (STYLES[styleId].nods ? NODDING : ONE_BLOCK)[piece] ?? NODDING[piece];
/** `kit`: made from the current parts (src/geometry/kit), where the neck lies the other way round. */
export const turnFor = (styleId: StyleId, piece: PieceName, kit: boolean): Turn => TURNS[how(styleId, piece, kit).turn];
/** How the exported file already lies, in words. */
export const layText = (styleId: StyleId, piece: PieceName, kit: boolean): string => how(styleId, piece, kit).lay;

/** Width, depth and height as it lies on the bed (mm). */
export type Size = [number, number, number];
export type Oriented = { positions: Float32Array; size: Size };

/** The box round a triangle list (x, y, z, …) after a turn. An empty list has no size. */
function boundsAfter(positions: Float32Array, t: Turn): { min: Size; max: Size } {
  const min: Size = [Infinity, Infinity, Infinity], max: Size = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < positions.length; i += 3)
    for (let k = 0; k < 3; k++) {
      const v = t[k * 3] * positions[i] + t[k * 3 + 1] * positions[i + 1] + t[k * 3 + 2] * positions[i + 2];
      if (v < min[k]) min[k] = v;
      if (v > max[k]) max[k] = v;
    }
  return positions.length ? { min, max } : { min: [0, 0, 0], max: [0, 0, 0] };
}

/** Turns a triangle list and drops it on the bed: its smallest x, y and z are 0. The triangles keep their order. */
export function orient(positions: Float32Array, t: Turn): Oriented {
  const { min, max } = boundsAfter(positions, t);
  const out = new Float32Array(positions.length);
  for (let i = 0; i < positions.length; i += 3)
    for (let k = 0; k < 3; k++) out[i + k] = t[k * 3] * positions[i] + t[k * 3 + 1] * positions[i + 1] + t[k * 3 + 2] * positions[i + 2] - min[k];
  return { positions: out, size: [max[0] - min[0], max[1] - min[1], max[2] - min[2]] };
}

/** Only the size on the bed, without building the turned mesh. */
export function sizeOnBed(positions: Float32Array, t: Turn): Size {
  const { min, max } = boundsAfter(positions, t);
  return [max[0] - min[0], max[1] - min[1], max[2] - min[2]];
}
