import type { ShellParams, ProjectDoc } from "@/model/project";
import type { FeatureId, PartId, PieceName, StyleId } from "@/model/ids";
import type { AABB, Placement } from "../types";
import { getPart, type Part, type ZoneName } from "@/catalog/parts";

export const W = 2.0;
export const C = 0.4;
/** Board sits with its header pin tips this far above the floor so female Dupont plugs fit underneath. */
export const BOARD_LIFT = 18;
/** Pin tips to the bottom of the board's PCB (DevKitC-1 headers). */
export const PIN_DEPTH = 8.5;

/** A female Dupont plug on a header pin, housing plus the bend in its wire (mm). */
export const DUPONT = 14;

/** The screen's visible area and its centre relative to the board centre (mm). Older parts name it viewW/viewH or only a cutout. */
export function visibleArea(part: Part): { w: number; h: number; offX: number; offY: number } {
  const e = part.extra ?? {};
  const cut = part.cutouts.find((c) => c.face === "front");
  return {
    w: e.visW ?? e.viewW ?? cut?.w ?? part.size[0],
    h: e.visH ?? e.viewH ?? cut?.h ?? part.size[1],
    offX: e.visOffX ?? cut?.offset[0] ?? 0,
    offY: e.visOffY ?? cut?.offset[1] ?? 0,
  };
}

/** The display this design has, if any: old built designs keep the OLED or the 1.69" screen. */
export function displayOf(parts: ProjectDoc["parts"]): Part | null {
  const line = parts.find((l) => getPart(l.partId).category === "display");
  return line ? getPart(line.partId) : null;
}

/**
 * Where the screen goes in the front wall: the board's box, the window (visible area, centre cx, cz) and the
 * bezel recess round it, the same centre. The window follows the visible area, not the board centre.
 */
export type ScreenWindow = { board: AABB; cx: number; cz: number; w: number; h: number; recessW: number; recessH: number };

/**
 * A named region of a print piece where parts may sit. `box` is the free space inside the walls (already W + C in
 * from each wall), `outward` the wall it opens through (null: the floor, nothing to open), `fill` the direction
 * parts are packed along, corner first.
 */
export type Zone = {
  name: ZoneName;
  piece: PieceName;
  box: AABB;
  outward: "front" | "back" | "left" | "right" | "up" | "down" | null;
  fill: "x+" | "x-" | "y+" | "y-" | "z+";
};

/** A fixed piece of the body's mechanism (rails, cradle, hinge, bosses, neck sweep) that no part may sit in. */
export type KeepOut = {
  piece: PieceName;
  box: AABB;
  what: string;
  /** The part this mechanism holds (the board's rails, the servo's cradle): that part may sit in it, nothing else may. */
  owner?: PartId;
};

export type StyleDef = {
  id: StyleId;
  name: string;
  blurb: string;
  defaults: ShellParams;
  buttonOn: "head" | "body";
  /** The print pieces this body is made of. */
  pieces: PieceName[];
  /** Whether the body has a head on a neck that nods. */
  nods: boolean;
  /** The screen this body takes. */
  display: PartId;
  /** Features this body can't do, with the words that say why. */
  unavailable: Partial<Record<FeatureId, string>>;
  /**
   * The hand-written layout bots built before the placer have. Only "legacy" designs use it (a reprinted piece
   * must still mate); every other design is placed by `placeParts` (geometry/placer).
   */
  legacyLayout: (parts: ProjectDoc["parts"], p: ShellParams) => Placement[];
  pieceBoxes: (p: ShellParams) => Partial<Record<PieceName, AABB>>;
  /** Where parts may sit, as boxes that scale with the size parameters. */
  zones: (p: ShellParams) => Zone[];
  /** The fixed mechanism the placer must keep parts out of. */
  keepOut?: (parts: ProjectDoc["parts"], p: ShellParams) => KeepOut[];
  /** z of the nod axis (axis runs along X through y = 0). */
  pivotZ: (p: ShellParams) => number;
  headBottomZ: (p: ShellParams) => number;
  /** The highest point of the bot: antennas or the button stub included. */
  topZ: (p: ShellParams) => number;
  antennas: boolean;
  feet: boolean;
  bezel: number;
};

/** The rounding of the top edges (mm): 0 without the soft finish. It stays inside the corner radius, so the corners stay smooth. */
export const edgeOf = (p: ShellParams): number => Math.max(0, Math.min(p.edgeRadius ?? 0, p.cornerRadius - 1));

/** How far a rounded edge of radius `e` has come in, `below` mm under the top. */
export const edgeInset = (e: number, below: number): number => (below >= e ? 0 : e - Math.sqrt(Math.max(0, e * e - (e - below) ** 2)));

export const has = (parts: ProjectDoc["parts"], id: PartId) => parts.some((p) => p.partId === id);
export const box = (min: [number, number, number], max: [number, number, number]): AABB => ({ min, max });

/**
 * Where the voice parts sit on the right wall, as (y, z) of their centres, z measured from the floor of the body.
 * The amplifier stands on the floor under the microphone.
 */
// y kept under 29 so the amplifier clears the back-plate screw ribs (they reach 8 mm in from the back wall).
export const VOICE_AT = { speaker: [-6, W + C + 14] as [number, number], mic: [19, 34] as [number, number] };

type Put = (partId: PartId, piece: PieceName, b: AABB) => void;

/** Speaker, microphone and amplifier flat against the right wall (+x). `z0` is the floor of the body. */
export function placeVoiceParts(
  parts: ProjectDoc["parts"],
  p: ShellParams,
  z0: number,
  put: Put,
  at: { speaker: [number, number]; mic: [number, number] } = VOICE_AT,
) {
  const xr = p.width / 2 - W - C;
  if (has(parts, "speaker-28mm")) {
    const [y, z] = at.speaker;
    put("speaker-28mm", "body", box([xr - 5, y - 14, z0 + z - 14], [xr, y + 14, z0 + z + 14]));
  }
  if (has(parts, "mic-inmp441")) {
    const [y, z] = at.mic;
    put("mic-inmp441", "body", box([xr - 3, y - 7, z0 + z - 7], [xr, y + 7, z0 + z + 7]));
  }
  if (has(parts, "amp-max98357a")) {
    const y = at.mic[0];
    put("amp-max98357a", "body", box([xr - 3, y - 8.9, z0 + W + C], [xr, y + 8.9, z0 + W + C + 19.4]));
  }
}
