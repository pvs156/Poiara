import type { ShellParams, ProjectDoc } from "@/model/project";
import type { PartId, PieceName } from "@/model/ids";
import type { FitIssue, Placement } from "../types";
import { getPart, type Part } from "@/catalog/parts";
import { W, C, BOARD_LIFT, PIN_DEPTH, DUPONT, edgeOf, has, box, placeVoiceParts, visibleArea, displayOf, type KeepOut, type ScreenWindow, type StyleDef, type Zone } from "./common";

/**
 * The Pod: one soft block on two feet, a big colour screen, the button in a stub on top.
 * `micAt` and `grilleAt` are (y, z above the feet) on the right wall. `stubD` is 20, not 16:
 * a 12 × 12 switch has a 17 mm diagonal.
 */
export const POD = {
  foot: 6,
  footD: 22,
  footGap: 30,
  stubD: 20,
  stubH: 8,
  micD: 6,
  grilleD: 24,
  grilleHoleD: 2.5,
  lip: 2,
  visor: [13, 8] as [number, number],
  windowAt: 0.58,
  logo: 7,
  logoDepth: 0.6,
  micAt: [22, 34] as [number, number],
  grilleAt: [-12, 34] as [number, number],
};

const SWITCH = { side: 12, h: 7.3 };

/** The Pod's back-plate bosses, (x, z above the feet): the same rule as the other bodies, with no servo. */
function podBosses(p: ShellParams): [number, number][] {
  const x = p.width / 2 - Math.max(p.cornerRadius, W) - 3;
  return [[-x, W + 2.5], [x, W + 2.5], [-x, p.height - W - 2.5], [x, p.height - W - 2.5]];
}

/**
 * The Pod's screen: the window (visible area) centred at windowAt of the body height, the board behind it
 * pressed against the front wall (the 2 mm bezel recess plus a 1 mm lip), the recess 2 mm wider all round.
 */
export function podScreenWindow(p: ShellParams, part: Part): ScreenWindow {
  const [sw, sh, st] = part.size;
  const v = visibleArea(part);
  const cz = POD.foot + POD.windowAt * p.height;
  const zc = cz - v.offY;
  // The current screen's picture is off the middle of its board: the board moves over, so the window stays in the middle.
  const cx = part.extra?.centred ? 0 : v.offX, bx = part.extra?.centred ? -v.offX : 0;
  const yf = -p.depth / 2 + POD.lip + 1 + C;
  // With its own frame the recess is wider: a dark visor round the picture.
  const [rw, rh] = edgeOf(p) ? [POD.visor[0], POD.visor[1]] : [POD.lip, POD.lip];
  // Half a millimetre more all round: the screen can sit that far off, and the wall would hide the edge of the picture.
  const more = part.extra?.centred ? 0.5 : 0;
  return {
    board: box([bx - sw / 2, yf, zc - sh / 2], [bx + sw / 2, yf + st, zc + sh / 2]),
    cx,
    cz,
    w: v.w + 2 * more,
    h: v.h + 2 * more,
    recessW: v.w + 2 * rw,
    recessH: v.h + 2 * rh,
  };
}

/** The hand-written layout Pods built before the placer have ("legacy" designs only). */
function legacyLayout(parts: ProjectDoc["parts"], p: ShellParams): Placement[] {
  const out: Placement[] = [];
  const hd = p.depth / 2;
  const put = (partId: PartId, piece: PieceName, b: Placement["box"]) => out.push({ partId, piece, box: b, faceCutouts: getPart(partId).cutouts });
  const floor = POD.foot;
  // Board flat on the floor, USB end at the back plate.
  const bz0 = floor + W + BOARD_LIFT;
  put("esp32s3-devkitc1", "body", box([-13, hd - W - C - 69, bz0], [13, hd - W - C, bz0 + 13]));
  // Screen behind the window, pressed against the front wall.
  const display = displayOf(parts);
  if (display) put(display.id, "body", podScreenWindow(p, display).board);
  placeVoiceParts(parts, p, floor, put, { speaker: POD.grilleAt, mic: POD.micAt });
  // Without a speaker, the buzzer sits in the front-left corner on the floor, sound holes in the left wall.
  if (has(parts, "buzzer-passive-12mm")) {
    const x0 = -p.width / 2 + W + C, y0 = -hd + POD.lip + 1 + C;
    put("buzzer-passive-12mm", "body", box([x0, y0, floor + W + C], [x0 + 9.5, y0 + 12, floor + W + C + 12]));
  }
  // Button in the stub, its body 1 mm below the stub top.
  if (has(parts, "button-tact-12mm")) {
    const top = floor + p.height + POD.stubH - 1;
    put("button-tact-12mm", "body", box([-SWITCH.side / 2, -SWITCH.side / 2, top - SWITCH.h], [SWITCH.side / 2, SWITCH.side / 2, top]));
  }
  return out;
}

export const podStyle: StyleDef = {
  id: "pod",
  name: "Pod",
  blurb: "One soft block with a big colour screen. No neck, no nod.",
  // Today's 90 × 80 × 92 grown evenly by 1.38 so the power hub fits on the floor in front of the board (0.5 mm steps).
  defaults: { width: 124, depth: 110.5, height: 127, cornerRadius: 18, headHeight: 0, neckGap: 0, faceScale: 1, color: "#e9603f", edgeRadius: 3 },
  buttonOn: "body",
  pieces: ["body", "back", "frame"],
  nods: false,
  display: "ips-2.4-ili9341",
  unavailable: { nod: "The Pod doesn't have a neck. Pick the Rounded cube or Retro TV to nod." },
  legacyLayout,
  zones(p): Zone[] {
    const hd = p.depth / 2, f = POD.foot;
    const xi = p.width / 2 - W - C, yf = -hd + POD.lip + 1 + C, yb = hd - W - C;
    const zf = f + W + C, zr = f + p.height - W - C;
    return [
      { name: "front-window", piece: "body", box: box([-xi, yf, zf], [xi, yf + 10, zr]), outward: "front", fill: "x+" },
      // Up to the top of the button stub: the button sits in it.
      { name: "floor", piece: "body", box: box([-xi, yf, zf], [xi, yb, f + p.height + POD.stubH]), outward: null, fill: "y+" },
      { name: "left-wall", piece: "body", box: box([-xi, yf, zf], [-xi + 15, yb, zr]), outward: "left", fill: "y+" },
      { name: "right-wall", piece: "body", box: box([xi - 15, yf, zf], [xi, yb, zr]), outward: "right", fill: "y+" },
      { name: "back-wall", piece: "body", box: box([-xi, yb - 25, zf], [xi, yb, zr]), outward: "back", fill: "x+" },
    ];
  },
  keepOut(parts, p): KeepOut[] {
    const hd = p.depth / 2, f = POD.foot, top = f + p.height;
    const out: KeepOut[] = [];
    // Board rails and end posts, and the Dupont plugs under the board.
    out.push({ piece: "body", what: "board rails", owner: "esp32s3-devkitc1", box: box([-(13 + C + 2), hd - W - C - 69, f], [13 + C + 2, hd - W - C, Math.max(f + W + BOARD_LIFT + 13, f + W + BOARD_LIFT + PIN_DEPTH + 6)]) });
    // Back-plate screw bosses: the lower pair on ribs from the floor, the upper pair on ribs from the roof.
    for (const [x, z0] of podBosses(p)) {
      const z = z0 + f;
      const low = z < f + p.height / 2;
      out.push({ piece: "body", what: "screw boss", box: box([x - 2.5, hd - W - 8, low ? f : z - 2.5], [x + 2.5, hd - W, low ? z + 2.5 : top]) });
    }
    const display = displayOf(parts);
    if (display) {
      // The screen's rails and ledge, and the Dupont plugs on its header behind it.
      const b = podScreenWindow(p, display).board;
      out.push({ piece: "body", what: "screen mount", owner: display.id, box: box([b.min[0] - C - 2, -hd + POD.lip + 1 - 0.5, b.min[2] - C - 2], [b.max[0] + C + 2, b.max[1] + C + 1.5 + DUPONT, b.max[2]]) });
    }
    return out;
  },
  pieceBoxes(p) {
    const hw = p.width / 2, hd = p.depth / 2;
    return {
      body: box([-hw, -hd, 0], [hw, hd, POD.foot + p.height + POD.stubH]),
      back: box([-hw, hd - W, POD.foot], [hw, hd, POD.foot + p.height]),
    };
  },
  // No neck: these mark the top of the body so anything that asks still gets a sensible height.
  pivotZ: (p) => POD.foot + p.height,
  headBottomZ: (p) => POD.foot + p.height,
  topZ: (p) => POD.foot + p.height + POD.stubH,
  antennas: false,
  feet: true,
  bezel: POD.lip,
};

/** Smallest width, depth and body height (mm, feet not included) for these parts in a "legacy" Pod. */
export function podLegacyMinimums(parts: ProjectDoc["parts"]): Partial<Record<"width" | "depth" | "height", number>> {
  const speaker = has(parts, "speaker-28mm"), mic = has(parts, "mic-inmp441"), amp = has(parts, "amp-max98357a");
  const screen = displayOf(parts);
  const [sw, sh, st] = screen ? screen.size : [0, 0, 0];
  const offY = screen ? visibleArea(screen).offY : 0;
  const widthInterior = Math.max(sw, 26, speaker ? 2 * (13 + C + 5) : 0, mic || amp ? 2 * (13 + C + 3) : 0, has(parts, "buzzer-passive-12mm") ? 2 * (13 + C + 9.5) : 0);
  // The screen sits in the thicker front wall; a Dupont plug on its header reaches back behind it.
  const depthInterior = Math.max(69 + C, mic || amp ? 2 * (POD.micAt[0] + 9) : 0, screen ? POD.lip + 1 - W + C + st + DUPONT + C : 0);
  const boardTop = W + BOARD_LIFT + 13;
  const height = Math.max(
    boardTop + C + W,
    // The board's top must stay under the roof with the window's centre at windowAt of the height.
    screen ? (sh / 2 - offY + C + W) / (1 - POD.windowAt) : 0,
    speaker ? POD.grilleAt[1] + 14 + C + W : 0,
    mic ? POD.micAt[1] + 7 + C + W : 0,
  );
  return { width: widthInterior + 2 * W + 2 * C, depth: depthInterior + 2 * W + C, height };
}

/**
 * Whether the screen (board, its side rails and the ledge under it, with clearance) stays inside the rounded
 * corners of the Pod's front, which are rounded in the front view (XZ) with the corner radius.
 */
function screenClearsCorners(part: Part, p: ShellParams): boolean {
  const b = podScreenWindow(p, part).board;
  const zc = POD.foot + p.height / 2;
  const x = Math.max(Math.abs(b.min[0]), Math.abs(b.max[0])) + C + 2;
  const zs = [b.max[2] + C - zc, b.min[2] - C - 2 - zc];
  // The inner skin, as buildPod draws it: W in from the outer skin, its radius clamped the same way.
  const A = p.width / 2 - W, B = p.height / 2 - W;
  const r = Math.max(0.5, Math.min(p.cornerRadius - W, A - 0.5, B - 0.5));
  return zs.every((z) => Math.hypot(Math.max(0, x - (A - r)), Math.max(0, Math.abs(z) - (B - r))) <= r + 1e-9);
}

/** A width issue when the Pod's rounded front corners would cut into the screen, with the width that clears them. */
export function podCornerIssue(parts: ProjectDoc["parts"], p: ShellParams): FitIssue | null {
  const part = displayOf(parts);
  if (!part || screenClearsCorners(part, p)) return null;
  let lo = p.width, hi = p.width + 200;
  if (!screenClearsCorners(part, { ...p, width: hi })) return null; // only the height can fix it: the height minimum says so
  for (let i = 0; i < 40; i++) {
    const mid = (lo + hi) / 2;
    if (screenClearsCorners(part, { ...p, width: mid })) hi = mid;
    else lo = mid;
  }
  const min = Math.ceil(hi * 10) / 10;
  return {
    code: "too-small",
    param: "width",
    min,
    message: `The Pod's rounded corners would cut into the screen — set width to at least ${min.toFixed(1)} mm, or lower the corner radius.`,
  };
}
