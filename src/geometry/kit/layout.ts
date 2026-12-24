/**
 * Where everything sits in a bot made from the parts of 2026-12: a board with one USB-C port, a screen with its cable, a
 * button on its own small board. The one place with these numbers: the solids (./build.ts), the parts as the assembly check
 * sees them (./things.ts), the way it goes together (./plan.ts) and the wires all read them from here. Pure.
 *
 * The board lies on a drawer that is part of the back plate, its pins pointing up: it is wired on the table and slid in.
 * The screen of a bot with a head is carried by the neck piece, which also carries the button; the Pod holds both itself.
 * Designs with the older board keep the older bodies (../styles, ../build.ts, ../buildPod.ts): what was printed must still fit.
 */
import type { PartId } from "@/model/ids";
import type { ProjectDoc, ShellParams } from "@/model/project";
import type { StyleId } from "@/model/ids";
import { getPart } from "@/catalog/parts";
import type { AABB, FitIssue, Placement, Vec3 } from "../types";

type Parts = ProjectDoc["parts"];

export const KIT_BOARD: PartId = "esp32s3-waveshare";
export const KIT_SCREEN: PartId = "ips-2.4-ili9341";
export const KIT_BUTTON: PartId = "button-adafruit-4431";
export const KIT_BUZZER: PartId = "buzzer-ps1240";
/** Whether this design is made from the current parts. The board decides. */
export const isKit = (parts: Parts): boolean => parts.some((l) => l.partId === KIT_BOARD);
const has = (parts: Parts, id: PartId) => parts.some((l) => l.partId === id);

/** How far the edges are rounded over: edgeOf in ../styles, which needs this file. */
const edge = (p: ShellParams) => Math.max(0, Math.min(p.edgeRadius ?? 0, p.cornerRadius - 1));
/** Walls, and the room left round a part (mm). */
const W = 2, C = 0.4;
/** The Pod's feet, front wall and how far its sides bulge at their middle: as in ../styles/pod.ts and ../buildPod.ts. */
const FOOT = 6, POD_FRONT = 3, BULGE = 1.5, WINDOW_AT = 0.58;

/** The board: from its maker's drawing, but for the heights and the USB port's overhang, which are read off pictures. */
export const BOARD = {
  w: 25.4, l: 63.3, pcb: 1.6,
  /** What stands on its parts side, and how far its pins reach out of the other side. */
  parts: 3.5, pins: 8.5,
  /** From the board's middle line to a row of pins; from its USB end to the first pin; the pins of a row. */
  row: 11.43, first: 5.05, pitch: 2.54, count: 22,
  /** How far the USB port sticks out, and how far its middle is from the board's face. */
  usbOut: 0.9, usbMid: 1.6,
  /** The board's face over the floor, and its end from the back plate: far enough for fingers round the first pins. */
  lift: 7.3, gap: 3,
};
/** A female jumper plug on a pin: from the board's face to its end, with the bend of its wire (mm). */
export const PLUG = { from: 2.5, length: 14, bend: 5, w: 2.6 };
/** The drawer the board lies on. */
export const DRAWER = {
  gap: 0.4, thick: 3, wallIn: 13.05, wallOut: 15,
  /** How far the board is dropped in short of its place, then pushed back under the lip; and how far the lip reaches over it. */
  slide: 2.3, lip: 2,
  /** The clamp over its other end: where its screws are, and its bosses' half side. */
  boss: 3.4, bossX: 13.5, usbW: 13.5, usbH: 7.5,
};
/** The clamp: one shape for the board's end and, in the Pod, the screen's top edge. */
export const CLAMP = { x: DRAWER.bossX, half: 16.9, thick: 3, off: 6, over: 3.2, front: 3.4, lipX: 12, lipGap: 0.7, lipThick: 1.7, lipDeep: 2.6 };

/** The screen, lying as it is seen from the front. Its thickness is not on any drawing we could open: 4 mm, and up to 5 fits. */
export const SCREEN = { w: 70.5, h: 43.3, pcb: 1.6, thick: 4, thickMax: 5, thickMin: 3.5, socketX: [20.3, 30.9] as const, socketZ: 10.6, plugX: 43, plugZ: 9.4, behind: 8.5, postR: 3, post: 6.5 };
/** The Pod's stub round the button: how high it stands, its bore under the cap's hole, and the wider start of it for the switch's square body. */
export const STUB = { h: 6, wide: 8.7, wideTo: 1.4, bore: 7, hole: 6.2, lid: 1.5 };
/** The button's board: `front` and `back` are from the button's middle to its edges; `cap` is over the board's underside. */
export const BUTTON = { half: 10.4, front: 9, back: 18.8, pcb: 1.6, holeX: 7.4, holeY: 16.4, socket: 6.4, flangeR: 6.4, flange: [8.4, 9.9] as const, capR: 5.7, cap: 14.13, plug: 9 };
export const BUZZER = { r: 6.1, h: 7, legs: 15 };
/** `wires`: the shortest its own two may be. */
export const SPEAKER = { r: 14.1, h: 5.2, wires: 137 };
export const MIC = { r: 7, t: 3 };
export const AMP = { w: 18.8, h: 19.4, t: 3.2, terminal: 10.5, x: 31, base: 9 };

/** A little frame of its own for a holder: across, away from its wall or floor, and the way its slot opens (up in the print). */
export type Frame = { o: Vec3; a: Vec3; n: Vec3; u: Vec3 };
export const at = (f: Frame, a: number, n: number, u: number): Vec3 => [0, 1, 2].map((k) => f.o[k] + f.a[k] * a + f.n[k] * n + f.u[k] * u) as Vec3;
export const boxIn = (f: Frame, lo: Vec3, hi: Vec3): AABB => {
  const [p, q] = [at(f, ...lo), at(f, ...hi)];
  return { min: p.map((v, k) => Math.min(v, q[k])) as Vec3, max: p.map((v, k) => Math.max(v, q[k])) as Vec3 };
};

export type KitLayout = {
  styleId: StyleId;
  head: boolean;
  hw: number; hd: number;
  /** The top of the floor, the back plate's inner face, the top of the body. */
  floor: number; plate: number; top: number;
  /** How far to each side the open back goes: with a head the body's corners are round where the plate sits. */
  entry: number;
  /** The board's face with its parts, and its two ends. */
  boardZ: number; boardY: [number, number];
  /** The screen: the middle of its board, moved over so its picture is in the middle of the window; its glass and its board's back. */
  screen: { x: number; z: number; back: number; front: number } | null;
  /** The button's middle and its board's underside. */
  button: { x: number; y: number; z: number } | null;
  /** The head's bottom and top. */
  headZ: [number, number];
  /** Holders. The buzzer and the speaker lie flat against a wall; the microphone (on a wall) and the amplifier (on the
   * back plate) sit in two grooves, which hold them whichever side their pins are on. */
  buzzer: Frame | null; speaker: Frame | null; mic: Frame | null; amp: Frame | null;
};

/** How far the Pod's side is out of the straight at this depth. */
const bulgeAt = (y: number, hd: number) => BULGE * Math.max(0, 1 - (y / hd) ** 2);

export function kitLayout(styleId: StyleId, parts: Parts, p: ShellParams): KitLayout {
  const head = styleId !== "pod";
  const hw = p.width / 2, hd = p.depth / 2;
  const floor = (head ? 0 : FOOT) + W;
  const plate = hd - W;
  const top = (head ? 0 : FOOT) + p.height;
  const y1 = plate - BOARD.gap;
  const headZ: [number, number] = [p.height + p.neckGap, p.height + p.neckGap + p.headHeight];
  const e = edge(p);
  const vis = getPart(KIT_SCREEN).extra!;
  const screen = !has(parts, KIT_SCREEN) ? null
    : head ? { x: -vis.visOffX, z: (headZ[0] + headZ[1]) / 2 - vis.visOffY, front: -hd + W + 1, back: -hd + W + 1 + SCREEN.thick }
    : { x: -vis.visOffX, z: FOOT + WINDOW_AT * p.height - vis.visOffY, front: -hd + POD_FRONT, back: -hd + POD_FRONT + SCREEN.thick };
  const button = !has(parts, KIT_BUTTON) ? null
    : head ? { x: 0, y: -hd + Math.max(e + 7.5, 18), z: headZ[1] - 12.3 }
    : { x: 0, y: 0, z: top - 7.6 };
  const X: Vec3 = [1, 0, 0], Y: Vec3 = [0, 1, 0], Z: Vec3 = [0, 0, 1], left: Vec3 = [-1, 0, 0];
  
  // The buzzer sits behind the bridge the neck is screwed to, so it can come in with its plugs on.
  // Against the walls: a hair in from where the wall is at the holder's furthest end.
  const wallX = (y: number, half: number) => hw - W + (head ? 0 : bulgeAt(Math.abs(y) + half, hd) - 0.1);
  const flat = (id: PartId, side: 1 | -1, y: number, r: number, z: number): Frame | null =>
    !has(parts, id) ? null
      : head ? { o: [side * wallX(y, r), y, floor + 1.5], a: Y, n: side > 0 ? left : X, u: Z }
      : { o: [side * wallX(y, r), y - r, z], a: Z, n: side > 0 ? left : X, u: Y };
  return {
    styleId, head, hw, hd, floor, plate, top, headZ,
    entry: hw - (head ? Math.max(p.cornerRadius, W) : W + 1),
    boardZ: floor + BOARD.lift, boardY: [y1 - BOARD.l, y1],
    screen, button,
    speaker: flat("speaker-28mm", 1, SPEAKER_Y, SPEAKER.r, floor + 32),
    buzzer: flat(KIT_BUZZER, -1, head ? BUZZER_Y : 0, BUZZER.r, floor + 32),
    // Edge towards the wall, behind its hole.
    mic: !has(parts, "mic-inmp441") ? null
      : head ? { o: [-(hw - W) + MIC_IN, -6, floor + 2.4], a: X, n: Y, u: Z }
      : { o: [-wallX(-6, MIC.r) + MIC_IN, -6 - MIC.r, floor + 30], a: X, n: Z, u: Y },
    // On the back plate next to the board's drawer, so it is wired on the table and slides in with it.
    amp: !has(parts, "amp-max98357a") ? null : { o: [AMP.x, plate - AMP.base, floor + 9.5], a: X, n: Z, u: [0, -1, 0] },
  };
}

/** How far back the speaker and, under a head, the buzzer are. */
const SPEAKER_Y = -6, BUZZER_Y = 18;
/** From the wall to the microphone's middle: a groove's outer wall, and half the microphone. */
export const GROOVE = { wall: 2, side: 0.3, air: 0.2 };
const MIC_IN = GROOVE.wall + GROOVE.side + MIC.r;

/** The box round each part, for the 3D view and the wire planner. */
export function kitPlacements(styleId: StyleId, parts: Parts, p: ShellParams): Placement[] {
  const k = kitLayout(styleId, parts, p);
  const out: Placement[] = [];
  const put = (partId: PartId, piece: Placement["piece"], box: AABB, face?: "left" | "right" | "top" | "back" | "front") =>
    out.push({ partId, piece, box, faceCutouts: getPart(partId).cutouts.map((c) => (face ? { ...c, face } : c)) });
  put(KIT_BOARD, "body", { min: [-BOARD.w / 2, k.boardY[0], k.boardZ - BOARD.parts], max: [BOARD.w / 2, k.boardY[1], k.boardZ + BOARD.pcb + BOARD.pins] }, "back");
  const where = k.head ? "head" : "body";
  if (k.screen) {
    const { x, z, front, back } = k.screen;
    put(KIT_SCREEN, where, { min: [x - SCREEN.w / 2, front, z - SCREEN.h / 2], max: [x + SCREEN.w / 2, back, z + SCREEN.h / 2] }, "front");
  }
  if (k.button) {
    const { x, y, z } = k.button;
    put(KIT_BUTTON, where, { min: [x - BUTTON.half, y - BUTTON.front, z], max: [x + BUTTON.half, y + BUTTON.back, z + BUTTON.cap] }, "top");
  }
  if (k.buzzer) put(KIT_BUZZER, "body", boxIn(k.buzzer, [-BUZZER.r, 0, 0], [BUZZER.r, BUZZER.h, 2 * BUZZER.r]), "left");
  if (k.speaker) put("speaker-28mm", "body", boxIn(k.speaker, [-SPEAKER.r, 0, 0], [SPEAKER.r, SPEAKER.h, 2 * SPEAKER.r]), "right");
  if (k.mic) put("mic-inmp441", "body", boxIn(k.mic, [-MIC.r, -MIC.t / 2, 0], [MIC.r, MIC.t / 2, 2 * MIC.r]), "left");
  if (k.amp) put("amp-max98357a", "body", boxIn(k.amp, [-AMP.w / 2, -AMP.t / 2, 0], [AMP.w / 2, AMP.t / 2, AMP.h]));
  // The servo has no holder: a nodding bot is a preview (src/catalog/nodding.ts). It is drawn beside the neck.
  if (has(parts, "servo-sg90")) put("servo-sg90", "body", { min: [-51, -8, k.top - 20], max: [-28, 24, k.top - 7.8] });
  return out;
}

/** The smallest sizes these parts fit in (mm), each with the other sizes left alone. Checked against the real solids in tests/geometry/kit. */
export function kitMinimums(styleId: StyleId, parts: Parts, p: ShellParams): Partial<Record<"width" | "depth" | "height" | "headHeight" | "neckGap", number>> {
  const e = edge(p);
  const sound = has(parts, "speaker-28mm");
  // The drawer, front to back, with its clamp.
  const drawer = 2 * W + BOARD.gap + BOARD.l + CLAMP.off + DRAWER.boss + 4;
  if (styleId === "pod") {
    const corner = p.cornerRadius, vis = getPart(KIT_SCREEN).extra!;
    // The screen goes in past the microphone's holder on the wall, and over the buzzer with its plugs on.
    const past = 2 * (SCREEN.w / 2 + vis.visOffX + 1.5 + W);
    return {
      // At its socket's side, the screen's plug and the bend of its wires.
      width: Math.max(2 * (SCREEN.plugX + PLUG.bend + W), sound ? 2 * (AMP.x + 11.9 + 9 + W) : 0, has(parts, "mic-inmp441") ? past + 2 * (MIC_IN + MIC.r + GROOVE.side + GROOVE.wall) : 0),
      depth: drawer + 2,
      // Over the window: the screen's upper half, its clamp and the roof. Under the roof's corner: the holders on the walls.
      height: Math.max((SCREEN.h / 2 + CLAMP.off + DRAWER.boss + W + 4) / (1 - WINDOW_AT), sound ? 32 + 17 + corner : 32 + 10 + corner, 90,
        has(parts, KIT_BUZZER) ? (W + 32 + 2 * BUZZER.r + 2.5 + SCREEN.h / 2 + Math.abs(vis.visOffY)) / WINDOW_AT : 0,
        // The ribs for the button's holder stay clear of the screen, its clamp and the screwdriver.
        has(parts, KIT_BUTTON) ? (SCREEN.h / 2 + Math.abs(vis.visOffY) + CLAMP.off + 5 + 7.6 + HOLDER.ribDown) / (1 - WINDOW_AT) : 0),
    };
  }
  return {
    width: Math.max(SCREEN.w + 2 * C + 2 * Math.max(p.cornerRadius, W), sound ? 2 * (AMP.x + AMP.w / 2 + GROOVE.side + GROOVE.wall + 0.3 + p.cornerRadius) : 2 * (21.6 + 20 + W),
      // The microphone is let in between the neck's post and its place at the wall.
      has(parts, "mic-inmp441") ? 2 * (NECKED.postX[1] + 0.5 + MIC.r + (2 * MIC.r + 5) + MIC_IN + W) : 0),
    depth: Math.max(drawer, 2 * (p.cornerRadius + (sound ? 22.5 : has(parts, KIT_BUZZER) ? BUZZER_Y + 8.5 : 13))),
    // The plugs on the board, the arch over them, and the neck's tab with its screws (neckScrews in ./build.ts).
    height: Math.max(PLUG_TOP + W + 1 + neckScrews(p).tab + 1 + W, sound ? W + 1.5 + 2 * SPEAKER.r + 11.5 + Math.max(e, W) : 0),
    headHeight: Math.max(SCREEN.h + 2 * Math.max(W + C, e) + 0.6, has(parts, KIT_BUTTON) ? 2 * (SCREEN.h / 2 + 12.3 + 4.5 + 0.6) : 0, 62),
    neckGap: 4,
  };
}
/** The top of the plugs on the board, over the floor. */
export const PLUG_TOP = BOARD.lift + BOARD.pcb + PLUG.from + PLUG.length + PLUG.bend;

const LABEL = { width: "Width", depth: "Depth", height: "Body height", headHeight: "Head height", neckGap: "Neck gap" } as const;

/** What is too small for these parts, in plain words. */
export function kitIssues(styleId: StyleId, parts: Parts, p: ShellParams): FitIssue[] {
  const out: FitIssue[] = [];
  for (const [k, v] of Object.entries(kitMinimums(styleId, parts, p)) as [keyof typeof LABEL, number][]) {
    const min = Math.ceil(v * 10) / 10;
    if (p[k] + 1e-9 < v) out.push({ code: "too-small", param: k, min, message: `${LABEL[k]} is too small for the parts inside. Set ${LABEL[k].toLowerCase()} to at least ${min.toFixed(1)} mm.` });
  }
  return out;
}

export const SCREW_Z = { neckTab: 8 };

/** The neck piece where it goes through the body's roof and is screwed to the body, and what it is screwed to. */
export const NECKED = { plugX: 9.5, open: 0.4, tabY: [7.5, 10] as const, channel: { x: 7.5, y: [-7.5, 1.5] as const }, screwX: 5.5, bridgeY: [2, 7.2] as const, postX: [17.6, 21.6] as const, arch: 4.2, half: 11, deep: 10 };
/** The neck's two screws under the roof, and the end of its tab below that. A rounded roof comes down at the back: the screws are under it, so a screwdriver reaches them. */
export const neckScrews = (p: ShellParams) => {
  const down = Math.max(7.5, edge(p) - W + 2.5);
  return { down, tab: down + 5 };
};
/** The neck's arms behind the screen and the tower for the button. */
export const ARMS = { post: [9, 14] as const, postY: -2, z: [12.3, 15.5] as const, out: 38, nub: 2.6, top: [16, 24] as const, nubGap: 0.4, nubThick: 2 };
export const TOWER = { half: 11.5, plate: 4.5, dip: 2, block: 7.5 };

/** Where the four screws through the head's sides are, front to back. */
export const SIDE_SCREWS = [-6.5, 6.5];

/** The clamp's own frame: across, away from the edge it holds, and away from the board's face. `o` is on that edge, on that face. */
export function clampFrame(k: KitLayout, which: "board" | "screen"): Frame {
  if (which === "board") return { o: [0, k.boardY[0], k.boardZ + BOARD.pcb], a: [1, 0, 0], n: [0, -1, 0], u: [0, 0, 1] };
  const s = k.screen!;
  return { o: [s.x, s.front + SCREEN.thickMax, s.z + SCREEN.h / 2], a: [1, 0, 0], n: [0, 0, 1], u: [0, 1, 0] };
}

/** The Pod's holder for the button: its board is screwed on it on the table, then its two ears are screwed to ribs under the roof. */
export const HOLDER = { half: 12.5, ear: 20, earY: [19, 22] as const, earDown: 10, screwX: 16.5, screwDown: 5, rib: [13.4, 19.8] as const, ribY: [8, 18.7] as const, ribDown: 9.5 };
