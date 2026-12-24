import type { ShellParams, ProjectDoc } from "@/model/project";
import type { FeatureId, PartId, PieceName, StyleId } from "@/model/ids";
import type { AABB, Placement } from "../types";
import { getPart, type Part } from "@/catalog/parts";
import { W, C, BOARD_LIFT, PIN_DEPTH, VOICE_AT, DUPONT, edgeOf, has, box, placeVoiceParts, visibleArea, displayOf, type KeepOut, type ScreenWindow, type StyleDef, type Zone } from "./common";
import { isKit, KIT_BUTTON, KIT_SCREEN } from "../kit/layout";
import { podStyle, podLegacyMinimums, podScreenWindow } from "./pod";
export { podCornerIssue } from "./pod";

export { W, C, BOARD_LIFT, PIN_DEPTH, VOICE_AT, DUPONT, edgeOf, edgeInset, visibleArea, displayOf, type ScreenWindow, type StyleDef, type Zone, type KeepOut } from "./common";
export { POD } from "./pod";

/**
 * Neck block half-sizes (part of the head) and its wire channel. The channel takes about ten wires (eight for
 * the screen, two for the button) with their Dupont plugs; it runs between the servo horn pocket (left face)
 * and the hinge pin hole (right face, from x = 2), at least 1 mm clear of both, so the block is 22 mm wide.
 */
export const NECK = { halfX: 11, halfY: 10, belowPivot: 8, channelX: -3.25, channelY: 4, channelR: 4 };
export type Neck = typeof NECK;
/** The neck bots with the 1.3" OLED were built with: a reprinted piece must still mate with their printed body. */
export const LEGACY_NECK: Neck = { halfX: 8, halfY: 10, belowPivot: 8, channelX: -1.5, channelY: 6, channelR: 3 };
/** The neck for this design: the legacy one for OLED bots, the wide one (ten screen and button wires) otherwise. */
export const neckFor = (parts: ProjectDoc["parts"]): Neck => (displayOf(parts)?.id === "oled-1.3-sh1106" ? LEGACY_NECK : NECK);
/** Hinge post: from the neck's right face (+gap) out to x = outerX, standing on a column from the floor. */
export const HINGE = { gap: 0.3, outerX: 20, columnX: 16, halfY: 5, pinD: 3, holeD: 3.6 };
/** SG90 (datasheet): case 22.8 × 12.2 × 22.7 mm, tabs 4.7 mm past each end, shaft 5.9 mm from one end; hornGap = shaft + horn hub showing. */
export const SERVO = { L: 22.8, W: 12.2, H: 22.7, tab: 4.7, shaftFromEnd: 5.9, hornGap: 2.5 };

/** Back-plate screw bosses (x, z). With a servo, the upper pair sits below the slot the servo slides in through. */
export function bossPositions(p: ShellParams, servo = true): [number, number][] {
  const x = p.width / 2 - Math.max(p.cornerRadius, W) - 3;
  const zp = p.height - W - C - SERVO.W / 2 - 1;
  // Under the rounded top edge, with room for the screw head in the plate.
  const top = Math.min(servo ? zp - SERVO.W / 2 - C - 3 : p.height - W - 2.5, edgeOf(p) ? p.height - edgeOf(p) - 2.5 : Infinity);
  return [
    [-x, W + 2.5],
    [x, W + 2.5],
    [-x, top],
    [x, top],
  ];
}

/** Where the top button's hole is (x, y): behind the screen on the head, or in the body's front right corner; on the flat, inside the rounded edge. */
export function buttonAt(styleId: StyleId, parts: ProjectDoc["parts"], p: ShellParams): [number, number] {
  const hw = p.width / 2, hd = p.depth / 2;
  const flat = edgeOf(p) ? edgeOf(p) + 7.5 : 0;
  if (STYLES[styleId].buttonOn === "head") return [0, -hd + Math.max(W + C + (displayOf(parts)?.size[2] ?? 4) + C + 6, flat)];
  const inset = Math.max(W + C + 6, flat);
  return [hw - inset, -hd + inset];
}

/** Whether this design's screen has its own printed frame: the soft bodies only. */
export const hasFrame = (p: ShellParams, parts: ProjectDoc["parts"]): boolean => edgeOf(p) > 0 && displayOf(parts) !== null;

/** The pieces this design prints, in the body's order. */
export const piecesOf = (doc: Pick<ProjectDoc, "shell" | "parts">): PieceName[] => {
  const { styleId, params } = doc.shell;
  if (isKit(doc.parts))
    return [
      ...(styleId === "pod" ? (["body", "back"] as const) : (["body", "head", "neck", "back"] as const)),
      ...(hasFrame(params, doc.parts) ? (["frame"] as const) : []),
      "board-clamp",
      ...(styleId === "pod" && has(doc.parts, KIT_SCREEN) ? (["screen-clamp"] as const) : []),
      ...(styleId === "pod" && has(doc.parts, KIT_BUTTON) ? (["button-holder"] as const) : []),
    ];
  return STYLES[doc.shell.styleId].pieces.filter((n) => (n !== "pin" || has(doc.parts, "servo-sg90")) && (n !== "frame" || hasFrame(doc.shell.params, doc.parts)));
};

/** The head's screen: the board centred in the head against the front wall, the window on its visible area. */
function headScreenWindow(bezel: number, p: ShellParams, part: Part): ScreenWindow {
  const [sw, sh, st] = part.size;
  const v = visibleArea(part);
  const hd = p.depth / 2;
  // The current screen's picture is off the middle of its board: the board moves over, so the window stays in the middle.
  const centred = Boolean(part.extra?.centred);
  const middle = p.height + p.neckGap + p.headHeight / 2;
  const zc = centred ? middle - v.offY : middle, bx = centred ? -v.offX : 0;
  const cx = bx + v.offX, cz = zc + v.offY;
  // The recess is the frame round the window, sized by faceScale, kept on the flat of the front and inside the
  // head's height, and never smaller than the visible area.
  const flatW = p.width - 2 * Math.max(p.cornerRadius, W) - 4 - 2 * Math.abs(cx);
  const e = edgeOf(p);
  // The soft bodies' frame is wider at the sides: a dark visor, not a thin line round the picture.
  const side = e ? bezel + 9 : bezel;
  return {
    board: box([bx - sw / 2, -hd + W + C, zc - sh / 2], [bx + sw / 2, -hd + W + C + st, zc + sh / 2]),
    cx,
    cz,
    w: v.w,
    h: v.h,
    recessW: Math.max(v.w, Math.min((v.w + 2 * side) * p.faceScale, flatW)),
    recessH: Math.max(v.h, Math.min((v.h + 2 * bezel) * p.faceScale, e ? p.headHeight - 2 * e - 2 : p.headHeight - 8)),
  };
}

/** Where `part`'s window, recess and board go on this style's face. Used by the layout, the build and the tests. */
export function screenWindow(styleId: StyleId, p: ShellParams, part: Part): ScreenWindow {
  return STYLES[styleId].nods ? headScreenWindow(STYLES[styleId].bezel, p, part) : podScreenWindow(p, part);
}

const NODDER = { pieces: ["body", "head", "neck", "back", "pin", "frame"] as PieceName[], nods: true, display: "ips-2.4-ili9341" as PartId, unavailable: {} };

/** Depth of a wall zone, from the wall inward (mm). */
export const WALL_ZONE = 15;
/** Depth of the back-wall zone, from the back plate forward (mm). */
export const BACK_ZONE = 25;
/** The space under the board: its rails and end posts, and the Dupont plugs on its header pins. */
export function boardKeepOut(p: ShellParams, floor: number): KeepOut {
  const hd = p.depth / 2;
  const top = Math.max(floor + W + BOARD_LIFT + 13, floor + W + BOARD_LIFT + PIN_DEPTH + 6);
  return { piece: "body", what: "board rails", owner: "esp32s3-devkitc1", box: box([-(13 + C + 2), hd - W - C - 69, floor], [13 + C + 2, hd - W - C, top]) };
}

/** Back-plate screw bosses with their ribs, (x, z) from `bossPositions`. Ribs run out to the side wall. */
function bossKeepOuts(p: ShellParams, servo: boolean): KeepOut[] {
  const hw = p.width / 2, hd = p.depth / 2;
  return bossPositions(p, servo).map(([x, z]) => ({
    piece: "body" as PieceName,
    what: "screw boss",
    box: box([x < 0 ? -hw : x - 2.5, hd - W - 8, z - 2.5], [x < 0 ? x + 2.5 : hw, hd - W, z + 2.5]),
  }));
}

function makeStyle(cfg: Omit<StyleDef, "legacyLayout" | "pieceBoxes" | "pivotZ" | "headBottomZ" | "topZ" | "zones" | "keepOut" | keyof typeof NODDER>): StyleDef {
  const pivotZ = (p: ShellParams) => p.height - W - C - 6.1 - 1;
  const headBottomZ = (p: ShellParams) => p.height + p.neckGap;
  return {
    ...cfg,
    ...NODDER,
    pivotZ,
    headBottomZ,
    topZ: (p) => headBottomZ(p) + p.headHeight + (cfg.antennas ? 25 : 0),
    legacyLayout(parts, p) {
      const out: Placement[] = [];
      const hw = p.width / 2, hd = p.depth / 2;
      const put = (partId: PartId, piece: PieceName, b: AABB) =>
        out.push({ partId, piece, box: b, faceCutouts: getPart(partId).cutouts });
      // Board lies flat, long side front-to-back, USB end against the back plate.
      const bz0 = W + BOARD_LIFT;
      put("esp32s3-devkitc1", "body", box([-13, hd - W - C - 69, bz0], [13, hd - W - C, bz0 + 13]));
      if (has(parts, "servo-sg90")) {
        const zp = pivotZ(p);
        const x1 = -(neckFor(parts).halfX + SERVO.hornGap);
        // Shaft on the nod axis (y = 0): the case runs from shaftFromEnd in front of it to the rest behind.
        put("servo-sg90", "body", box([x1 - SERVO.H, SERVO.shaftFromEnd - SERVO.L - SERVO.tab, zp - SERVO.W / 2], [x1, SERVO.shaftFromEnd + SERVO.tab, zp + SERVO.W / 2]));
      }
      if (has(parts, "buzzer-passive-12mm")) {
        const x0 = -hw + W + C;
        put("buzzer-passive-12mm", "body", box([x0, -hd + W + C, W + C], [x0 + 9.5, -hd + W + C + 12, W + C + 12]));
      }
      const z0 = headBottomZ(p);
      const display = displayOf(parts);
      if (display) put(display.id, "head", headScreenWindow(cfg.bezel, p, display).board);
      if (has(parts, "button-tact-12mm")) {
        const [bx, by] = buttonAt(cfg.id, parts, p);
        if (cfg.buttonOn === "head") {
          const top = z0 + p.headHeight - W;
          put("button-tact-12mm", "head", box([bx - 6, by - 6, top - 7.3], [bx + 6, by + 6, top]));
        } else {
          const top = p.height - W;
          put("button-tact-12mm", "body", box([bx - 6, by - 6, top - 7.3], [bx + 6, by + 6, top]));
        }
      }
      // Speaker, microphone and amplifier against the body's right wall, clear of the hinge post (x <= 20).
      placeVoiceParts(parts, p, 0, put);
      return out;
    },
    zones(p): Zone[] {
      const hd = p.depth / 2;
      const xi = p.width / 2 - W - C, yf = -hd + W + C, yb = hd - W - C;
      const z0 = headBottomZ(p), roof = z0 + p.headHeight - W;
      const zf = W + C, zr = p.height - W - C;
      return [
        { name: "head-front", piece: "head", box: box([-xi, yf, z0], [xi, yf + 10, roof - C]), outward: "front", fill: "x+" },
        // Above the neck beam and its screw tabs (12 mm), up to the underside of the head's top.
        { name: "head-inside", piece: "head", box: box([-xi, yf, z0 + 12], [xi, yb, roof]), outward: "up", fill: "y+" },
        // Up to the underside of the body top: the body button sits there.
        { name: "floor", piece: "body", box: box([-xi, yf, zf], [xi, yb, p.height - W]), outward: null, fill: "y+" },
        { name: "left-wall", piece: "body", box: box([-xi, yf, zf], [-xi + WALL_ZONE, yb, zr]), outward: "left", fill: "y+" },
        { name: "right-wall", piece: "body", box: box([xi - WALL_ZONE, yf, zf], [xi, yb, zr]), outward: "right", fill: "y+" },
        { name: "back-wall", piece: "body", box: box([-xi, yb - BACK_ZONE, zf], [xi, yb, zr]), outward: "back", fill: "x+" },
      ];
    },
    keepOut(parts, p): KeepOut[] {
      const hd = p.depth / 2;
      const zp = pivotZ(p), z0 = headBottomZ(p);
      const nk = neckFor(parts);
      const servo = has(parts, "servo-sg90");
      const out: KeepOut[] = [boardKeepOut(p, 0), ...bossKeepOuts(p, servo)];
      // The neck block and the room it swings through (±20°), down to the board.
      out.push({ piece: "body", what: "neck", box: box([-nk.halfX - 0.5, -16, zp - nk.belowPivot - 4], [nk.halfX + 0.5, 16, p.height]) });
      if (servo) {
        const x1 = -(nk.halfX + SERVO.hornGap), x0 = x1 - SERVO.H;
        const y0 = SERVO.shaftFromEnd - SERVO.L - SERVO.tab, y1 = SERVO.shaftFromEnd + SERVO.tab;
        const sz0 = zp - SERVO.W / 2, sz1 = zp + SERVO.W / 2;
        out.push(
          { piece: "body", what: "servo cradle", owner: "servo-sg90", box: box([x0 - C - 2, y0 - C - 2, sz0 - C - 2], [x1, y1 + C + 2, p.height - W]) },
          { piece: "body", what: "servo column", owner: "servo-sg90", box: box([x0 - C - 2, y0 - C - 2, W], [-16, y1 + C + 2, sz0 - C - 2]) },
          // The servo slides in from the back plate.
          { piece: "body", what: "servo slot", owner: "servo-sg90", box: box([x0 - C, y0 - C, sz0 - C], [x1 + 0.1, hd, sz1 + C]) },
          { piece: "body", what: "hinge post", owner: "servo-sg90", box: box([nk.halfX + HINGE.gap, -HINGE.halfY, zp - 5], [HINGE.outerX, HINGE.halfY, p.height - W]) },
          { piece: "body", what: "hinge column", owner: "servo-sg90", box: box([HINGE.columnX, -HINGE.halfY, W], [HINGE.outerX, HINGE.halfY, zp - 5]) },
        );
      }
      const display = displayOf(parts);
      if (display) {
        // The screen's rails, ledge and brace, and the Dupont plugs on its header behind it.
        const b = headScreenWindow(cfg.bezel, p, display).board;
        out.push({ piece: "head", what: "screen mount", owner: display.id, box: box([b.min[0] - C - 2, -hd + W, z0], [b.max[0] + C + 2, b.max[1] + C + 1.5 + DUPONT, b.max[2]]) });
      }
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
    // A big soft head on a low base. The base is wide enough for every part to sit beside the board, so it is close to
    // as low as the neck's swing over the board allows. Before the soft finish it was 109 × 104 × 75.5 / 70.
    defaults: { width: 120, depth: 104, height: 58, cornerRadius: 20, headHeight: 84, neckGap: 13, faceScale: 1, color: "#f4efe6", edgeRadius: 16 },
    buttonOn: "head",
    antennas: false,
    feet: false,
    bezel: 4,
  }),
  "retro-tv": makeStyle({
    id: "retro-tv",
    name: "Retro TV",
    blurb: "A little vintage television with antennas and stubby feet.",
    // Boxier than the cube, on the same low base. Before the soft finish it was 111 × 103 × 75 / 76.5.
    defaults: { width: 122, depth: 104, height: 58, cornerRadius: 15, headHeight: 84, neckGap: 14.5, faceScale: 1, color: "#d9534f", edgeRadius: 11 },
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

/**
 * Smallest value each slider can take for these parts in this style (mm), by the hand-written rules "legacy"
 * designs were built with. The head's width depends on the corner radius (the screen board must sit on the flat
 * of the front); without one, the style's default radius is used. "zones" designs use `sliderMin` (geometry/fit);
 * `minimumsFor` there picks by layout.
 */
export function legacyMinimums(
  styleId: StyleId,
  parts: ProjectDoc["parts"],
  cornerRadius = STYLES[styleId].defaults.cornerRadius,
): Partial<Record<"width" | "depth" | "height" | "headHeight", number>> {
  const s = STYLES[styleId];
  if (!s.nods) return podLegacyMinimums(parts);
  const display = displayOf(parts);
  // Old designs with the OLED keep the minimums they were built with.
  const oled = display?.id === "oled-1.3-sh1106";
  const screen = display && !oled ? display : null;
  const neck = neckFor(parts);
  const servo = has(parts, "servo-sg90");
  const speaker = has(parts, "speaker-28mm"), mic = has(parts, "mic-inmp441"), amp = has(parts, "amp-max98357a");
  // The voice parts hug the right wall; their inner face must clear the hinge post (with a servo) or the board.
  const beside = servo ? 20 : 13;
  const widthInterior = Math.max(
    oled ? 35.4 : 0,
    26,
    // The servo beside the neck with its cradle clearance; the cradle's 2 mm outer wall merges into the side wall.
    servo ? 2 * (neck.halfX + SERVO.hornGap + SERVO.H + C) : 0,
    has(parts, "buzzer-passive-12mm") ? 2 * (13 + C + 9.5) : 0,
    s.buttonOn === "body" && has(parts, "button-tact-12mm") ? 2 * (neck.halfX + C + 12) : 0,
    speaker ? 2 * (beside + C + 5) : 0,
    mic || amp ? 2 * (beside + C + 3) : 0,
  );
  const headButton = s.buttonOn === "head" && has(parts, "button-tact-12mm");
  const headDepthInterior = screen
    ? screen.size[2] + C + Math.max(DUPONT, headButton ? 12 : 0) + C
    : 4 + (headButton ? C + 12 : 0) + C;
  const depthInterior = Math.max(69 + C, headDepthInterior, servo ? 32.2 : 0, mic || amp ? 2 * (VOICE_AT.mic[0] + 9) : 0);
  // Board stack; servo cradle (servo + its floor) under the roof; neck block above the board.
  const boardTop = W + BOARD_LIFT + 13;
  const height = Math.max(
    boardTop + C + (s.buttonOn === "body" && has(parts, "button-tact-12mm") ? 7.3 + C : 0) + W,
    servo ? boardTop + C + 2 + C + SERVO.W + C + 1 + W : 0,
    boardTop + C + neck.belowPivot + 6.1 + 1 + C + W,
    mic ? VOICE_AT.mic[1] + 7 + C + W : 0,
    speaker ? VOICE_AT.speaker[1] + 14 + C + W : 0,
  );
  return {
    // The screen board sits on the flat of the head's front, clear of the rounded corners.
    width: Math.max(widthInterior + 2 * W + 2 * C, screen ? screen.size[0] + 2 * C + 2 * Math.max(cornerRadius, W) : 0),
    // The board, then a Dupont plug on its header, all in front of the neck beam (|y| <= NECK.halfY).
    depth: Math.max(depthInterior + 2 * W + C, screen ? 2 * (W + C + screen.size[2] + DUPONT + C + neck.halfY) : 0),
    height,
    // Board plus walls and clearance above and below, and room for the ledge under it.
    headHeight: oled ? 33.5 + 2 * C + W + 2 : screen ? screen.size[1] + 2 * W + 2 * C + 6 : 2 * W + 10,
  };
}

/** @deprecated The legacy minimums, for callers not yet routed by layout: use `minimumsFor` (geometry/fit). */
export const minimums = legacyMinimums;
