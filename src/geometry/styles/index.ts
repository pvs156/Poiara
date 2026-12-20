import type { ShellParams, ProjectDoc } from "@/model/project";
import type { FeatureId, PartId, PieceName, StyleId } from "@/model/ids";
import type { AABB, Placement } from "../types";
import { getPart } from "@/catalog/parts";
import { W, C, BOARD_LIFT, VOICE_AT, has, box, placeVoiceParts, type StyleDef } from "./common";
import { podStyle, podMinimums } from "./pod";

export { BOARD_LIFT, PIN_DEPTH, VOICE_AT, type StyleDef } from "./common";
export { POD } from "./pod";

/** Neck block half-sizes (part of the head) and hinge post. */
export const NECK = { halfX: 8, halfY: 10, belowPivot: 8, channelX: -1.5, channelY: 6, channelR: 3 };
/** Hinge post: from the neck's right face (+gap) out to x = outerX, standing on a column from the floor. */
export const HINGE = { gap: 0.3, outerX: 20, columnX: 16, halfY: 5, pinD: 3, holeD: 3.6 };
/** SG90 (datasheet): case 22.8 × 12.2 × 22.7 mm, tabs 4.7 mm past each end, shaft 5.9 mm from one end; hornGap = shaft + horn hub showing. */
export const SERVO = { L: 22.8, W: 12.2, H: 22.7, tab: 4.7, shaftFromEnd: 5.9, hornGap: 2.5 };

/** Back-plate screw bosses (x, z). With a servo, the upper pair sits below the slot the servo slides in through. */
export function bossPositions(p: ShellParams, servo = true): [number, number][] {
  const x = p.width / 2 - Math.max(p.cornerRadius, W) - 3;
  const zp = p.height - W - C - SERVO.W / 2 - 1;
  const top = servo ? zp - SERVO.W / 2 - C - 3 : p.height - W - 2.5;
  return [
    [-x, W + 2.5],
    [x, W + 2.5],
    [-x, top],
    [x, top],
  ];
}

const NODDER = { pieces: ["body", "head", "neck", "back", "pin"] as PieceName[], nods: true, display: "oled-1.3-sh1106" as PartId, unavailable: {} };

function makeStyle(cfg: Omit<StyleDef, "layout" | "pieceBoxes" | "pivotZ" | "headBottomZ" | "topZ" | keyof typeof NODDER>): StyleDef {
  const pivotZ = (p: ShellParams) => p.height - W - C - 6.1 - 1;
  const headBottomZ = (p: ShellParams) => p.height + p.neckGap;
  return {
    ...cfg,
    ...NODDER,
    pivotZ,
    headBottomZ,
    topZ: (p) => headBottomZ(p) + p.headHeight + (cfg.antennas ? 25 : 0),
    layout(parts, p) {
      const out: Placement[] = [];
      const hw = p.width / 2, hd = p.depth / 2;
      const put = (partId: PartId, piece: PieceName, b: AABB) =>
        out.push({ partId, piece, box: b, faceCutouts: getPart(partId).cutouts });
      // Board lies flat, long side front-to-back, USB end against the back plate.
      const bz0 = W + BOARD_LIFT;
      put("esp32s3-devkitc1", "body", box([-13, hd - W - C - 69, bz0], [13, hd - W - C, bz0 + 13]));
      if (has(parts, "servo-sg90")) {
        const zp = pivotZ(p);
        const x1 = -(NECK.halfX + SERVO.hornGap);
        // Shaft on the nod axis (y = 0): the case runs from shaftFromEnd in front of it to the rest behind.
        put("servo-sg90", "body", box([x1 - SERVO.H, SERVO.shaftFromEnd - SERVO.L - SERVO.tab, zp - SERVO.W / 2], [x1, SERVO.shaftFromEnd + SERVO.tab, zp + SERVO.W / 2]));
      }
      if (has(parts, "buzzer-passive-12mm")) {
        const x0 = -hw + W + C;
        put("buzzer-passive-12mm", "body", box([x0, -hd + W + C, W + C], [x0 + 9.5, -hd + W + C + 12, W + C + 12]));
      }
      const z0 = headBottomZ(p);
      if (has(parts, "oled-1.3-sh1106")) {
        const zc = z0 + p.headHeight / 2;
        put("oled-1.3-sh1106", "head", box([-17.7, -hd + W + C, zc - 16.75], [17.7, -hd + W + C + 4, zc + 16.75]));
      }
      if (has(parts, "button-tact-12mm")) {
        if (cfg.buttonOn === "head") {
          const top = z0 + p.headHeight - W;
          const y0 = -hd + W + C + 4 + C;
          put("button-tact-12mm", "head", box([-6, y0, top - 7.3], [6, y0 + 12, top]));
        } else {
          const top = p.height - W;
          const x1 = hw - W - C;
          put("button-tact-12mm", "body", box([x1 - 12, -hd + W + C, top - 7.3], [x1, -hd + W + C + 12, top]));
        }
      }
      // Speaker, microphone and amplifier against the body's right wall, clear of the hinge post (x <= 20).
      placeVoiceParts(parts, p, 0, put);
      return out;
    },
    pieceBoxes(p) {
      const hw = p.width / 2, hd = p.depth / 2;
      const z0 = headBottomZ(p);
      const zp = pivotZ(p);
      return {
        body: box([-hw, -hd, 0], [hw, hd, p.height]),
        head: box([-hw, -hd, z0], [hw, hd, z0 + p.headHeight + (cfg.antennas ? 25 : 0)]),
        neck: box([-hw + W, -NECK.halfY, zp - NECK.belowPivot], [hw - W, NECK.halfY, z0 + 12]),
        back: box([-hw, hd - W, 0], [hw, hd, p.height]),
        pin: box([0, 0, 0], [HINGE.outerX + 1.5, 6, 6]),
      };
    },
  };
}

export const STYLES: Record<StyleId, StyleDef> = {
  "rounded-cube": makeStyle({
    id: "rounded-cube",
    name: "Rounded cube",
    blurb: "Soft, modern block with a big friendly face.",
    defaults: { width: 80, depth: 80, height: 58, cornerRadius: 12, headHeight: 52, neckGap: 17, faceScale: 1, color: "#f4efe6" },
    buttonOn: "head",
    antennas: false,
    feet: false,
    bezel: 4,
  }),
  "retro-tv": makeStyle({
    id: "retro-tv",
    name: "Retro TV",
    blurb: "A little vintage television with antennas and stubby feet.",
    defaults: { width: 84, depth: 78, height: 57, cornerRadius: 6, headHeight: 58, neckGap: 18, faceScale: 1.3, color: "#d9534f" },
    buttonOn: "body",
    antennas: true,
    feet: false,
    bezel: 8,
  }),
  pod: podStyle,
};

/** The bodies with a head on a neck. */
export const NODDING_STYLES: StyleId[] = (Object.keys(STYLES) as StyleId[]).filter((id) => STYLES[id].nods);

/** The features this body can do, in the given order. */
export function allowedFeatures(styleId: StyleId, ids: FeatureId[]): FeatureId[] {
  return ids.filter((id) => !STYLES[styleId].unavailable[id]);
}

/** Smallest value each slider can take for these parts in this style (mm). */
export function minimums(styleId: StyleId, parts: ProjectDoc["parts"]): Partial<Record<"width" | "depth" | "height" | "headHeight", number>> {
  const s = STYLES[styleId];
  if (!s.nods) return podMinimums(parts);
  const servo = has(parts, "servo-sg90");
  const speaker = has(parts, "speaker-28mm"), mic = has(parts, "mic-inmp441"), amp = has(parts, "amp-max98357a");
  // The voice parts hug the right wall; their inner face must clear the hinge post (with a servo) or the board.
  const beside = servo ? 20 : 13;
  const widthInterior = Math.max(
    has(parts, "oled-1.3-sh1106") ? 35.4 : 0,
    26,
    servo ? 2 * (NECK.halfX + 22.7) : 0,
    has(parts, "buzzer-passive-12mm") ? 2 * (13 + C + 9.5) : 0,
    s.buttonOn === "body" && has(parts, "button-tact-12mm") ? 2 * (NECK.halfX + C + 12) : 0,
    speaker ? 2 * (beside + C + 5) : 0,
    mic || amp ? 2 * (beside + C + 3) : 0,
  );
  const headDepthInterior = 4 + (s.buttonOn === "head" && has(parts, "button-tact-12mm") ? C + 12 : 0) + C;
  const depthInterior = Math.max(69 + C, headDepthInterior, servo ? 32.2 : 0, mic || amp ? 2 * (VOICE_AT.mic[0] + 9) : 0);
  // Board stack; servo cradle (servo + its floor) under the roof; neck block above the board.
  const boardTop = W + BOARD_LIFT + 13;
  const height = Math.max(
    boardTop + C + (s.buttonOn === "body" && has(parts, "button-tact-12mm") ? 7.3 + C : 0) + W,
    servo ? boardTop + C + 2 + C + SERVO.W + C + 1 + W : 0,
    boardTop + C + NECK.belowPivot + 6.1 + 1 + C + W,
    mic ? VOICE_AT.mic[1] + 7 + C + W : 0,
    speaker ? VOICE_AT.speaker[1] + 14 + C + W : 0,
  );
  return {
    width: widthInterior + 2 * W + 2 * C,
    depth: depthInterior + 2 * W + C,
    height,
    headHeight: has(parts, "oled-1.3-sh1106") ? 33.5 + 2 * C + W + 2 : 2 * W + 10,
  };
}
