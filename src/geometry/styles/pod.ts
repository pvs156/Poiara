import type { ShellParams, ProjectDoc } from "@/model/project";
import type { PartId, PieceName } from "@/model/ids";
import type { Placement } from "../types";
import { getPart } from "@/catalog/parts";
import { W, C, BOARD_LIFT, has, box, placeVoiceParts, type StyleDef } from "./common";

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
  windowAt: 0.58,
  logo: 7,
  logoDepth: 0.6,
  micAt: [22, 34] as [number, number],
  grilleAt: [-12, 34] as [number, number],
};

const SCREEN = { w: 31.5, h: 39, t: 4.5 };
const SWITCH = { side: 12, h: 7.3 };

function layout(parts: ProjectDoc["parts"], p: ShellParams): Placement[] {
  const out: Placement[] = [];
  const hd = p.depth / 2;
  const put = (partId: PartId, piece: PieceName, b: Placement["box"]) => out.push({ partId, piece, box: b, faceCutouts: getPart(partId).cutouts });
  const floor = POD.foot;
  // Board flat on the floor, USB end at the back plate.
  const bz0 = floor + W + BOARD_LIFT;
  put("esp32s3-devkitc1", "body", box([-13, hd - W - C - 69, bz0], [13, hd - W - C, bz0 + 13]));
  // Screen behind the window, pressed against the front wall.
  const display = parts.find((l) => getPart(l.partId).category === "display");
  if (display) {
    const s = getPart(display.partId).size;
    const zc = floor + POD.windowAt * p.height;
    // The front wall is the 2 mm bezel recess plus a 1 mm lip.
    const yf = -hd + POD.lip + 1 + C;
    put(display.partId, "body", box([-s[0] / 2, yf, zc - s[1] / 2], [s[0] / 2, yf + s[2], zc + s[1] / 2]));
  }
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
  defaults: { width: 90, depth: 80, height: 92, cornerRadius: 18, headHeight: 0, neckGap: 0, faceScale: 1, color: "#e9603f" },
  buttonOn: "body",
  pieces: ["body", "back"],
  nods: false,
  display: "ips-1.69-st7789",
  unavailable: { nod: "The Pod doesn't have a neck. Pick the Rounded cube or Retro TV to nod." },
  layout,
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

/** Smallest width, depth and body height (mm, feet not included) for these parts in the Pod. */
export function podMinimums(parts: ProjectDoc["parts"]): Partial<Record<"width" | "depth" | "height", number>> {
  const speaker = has(parts, "speaker-28mm"), mic = has(parts, "mic-inmp441"), amp = has(parts, "amp-max98357a");
  const screen = parts.some((l) => getPart(l.partId).category === "display");
  const widthInterior = Math.max(screen ? SCREEN.w : 0, 26, speaker ? 2 * (13 + C + 5) : 0, mic || amp ? 2 * (13 + C + 3) : 0, has(parts, "buzzer-passive-12mm") ? 2 * (13 + C + 9.5) : 0);
  const depthInterior = Math.max(69 + C, mic || amp ? 2 * (POD.micAt[0] + 9) : 0);
  const boardTop = W + BOARD_LIFT + 13;
  const height = Math.max(
    boardTop + C + W,
    // The screen's top must stay under the roof with its centre at windowAt of the height.
    screen ? (SCREEN.h / 2 + C + W) / (1 - POD.windowAt) : 0,
    speaker ? POD.grilleAt[1] + 14 + C + W : 0,
    mic ? POD.micAt[1] + 7 + C + W : 0,
  );
  return { width: widthInterior + 2 * W + 2 * C, depth: depthInterior + 2 * W + C, height };
}
