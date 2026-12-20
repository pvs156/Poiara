import type { ShellParams, ProjectDoc } from "@/model/project";
import type { FeatureId, PartId, PieceName, StyleId } from "@/model/ids";
import type { AABB, Placement } from "../types";

export const W = 2.0;
export const C = 0.4;
/** Board sits with its header pin tips this far above the floor so female Dupont plugs fit underneath. */
export const BOARD_LIFT = 18;
/** Pin tips to the bottom of the board's PCB (DevKitC-1 headers). */
export const PIN_DEPTH = 8.5;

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
  layout: (parts: ProjectDoc["parts"], p: ShellParams) => Placement[];
  pieceBoxes: (p: ShellParams) => Partial<Record<PieceName, AABB>>;
  /** z of the nod axis (axis runs along X through y = 0). */
  pivotZ: (p: ShellParams) => number;
  headBottomZ: (p: ShellParams) => number;
  /** The highest point of the bot: antennas or the button stub included. */
  topZ: (p: ShellParams) => number;
  antennas: boolean;
  feet: boolean;
  bezel: number;
};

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
