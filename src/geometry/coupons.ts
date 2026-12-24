/**
 * Fit-test pieces: small slices cut from the bot's own printed solids, so they always match what the full print
 * will be. Built only when asked for. Each is cut with one box; the mounts themselves are never redrawn here.
 */
import { makeBox, measureVolume, type Shape3D } from "replicad";
import type { ProjectDoc } from "@/model/project";
import type { PieceName } from "@/model/ids";
import { STYLES, POD, bossPositions, neckFor, HINGE, SERVO, BOARD_LIFT, PIN_DEPTH, displayOf, screenWindow } from "./styles";
import { WALL as W, CLEAR as C, NECK_OPENING_HALF_Y } from "./checks";
import { BOARD, CLAMP, DRAWER, isKit, kitLayout, KIT_BUTTON, SCREEN } from "./kit/layout";
import { buildSolids, type Solids } from "./build";
import type { AABB } from "./types";

export const COUPON_IDS = ["screen-mount", "board-corner", "servo-cradle", "hinge-pin", "neck-piece", "board-end", "board-clamp", "screen-clamp", "button-holder"] as const;
export type CouponId = (typeof COUPON_IDS)[number];
/** `positions`: its triangles, where they are in the finished bot (src/print/coupons.ts lays them on the bed). */
export type BuiltCoupon = { id: CouponId; from: PieceName; positions: Float32Array; volume: number };

type Cut = { id: CouponId; from: PieceName; box: AABB | null };

/** Which slices this design has, each with the piece it is cut from and the box it is cut with (null: the whole piece). */
export function couponCuts(project: ProjectDoc): Cut[] {
  if (isKit(project.parts)) return kitCuts(project);
  const p = project.shell.params;
  const s = STYLES[project.shell.styleId];
  const hw = p.width / 2, hd = p.depth / 2;
  const out: Cut[] = [];

  // The screen's ledge, both side rails and back stops, with the lower half of the window.
  const display = displayOf(project.parts);
  if (display) {
    const win = screenWindow(s.id, p, display);
    const b = win.board;
    const front = s.nods ? W : POD.lip + 1;
    const back = -hd + front + C + (b.max[1] - b.min[1]) + 1.5;
    // Upright (a head): cut through the 2 mm ledge, so the slice stands on it. Face down (the Pod): keep a frame under it.
    const bottom = s.nods ? b.min[2] - C - 1 : b.min[2] - C - 2 - 3;
    out.push({ id: "screen-mount", from: s.nods ? "head" : "body", box: { min: [b.min[0] - C - 5, -hd - 5, bottom], max: [b.max[0] + C + 5, back + 0.5, (b.min[2] + b.max[2]) / 2] } });
  }

  // The last 20 mm of both board rails and the end post under them, with the lower screw boss beside them.
  const floor = s.nods ? 0 : POD.foot;
  const railTop = floor + W + BOARD_LIFT + PIN_DEPTH + 6;
  const servo = project.parts.some((l) => l.partId === "servo-sg90");
  // A nodding body's boss hangs on a rib from the side wall, so the wall comes too. The Pod's stands on the floor.
  const left = s.nods ? -hw - 5 : Math.max(-hw - 5, bossPositions(p, servo)[0][0] - 12);
  out.push({ id: "board-corner", from: "body", box: { min: [left, hd - W - 20, -5], max: [13 + C + 2 + 1, hd + 1, railTop + 1] } });

  // The servo's cradle and the hinge post, held together by the strip of roof round the neck opening.
  if (s.nods && servo) {
    const zp = s.pivotZ(p);
    const x0 = -(neckFor(project.parts).halfX + SERVO.hornGap) - SERVO.H;
    const y0 = SERVO.shaftFromEnd - SERVO.L - SERVO.tab;
    // From 0.5 mm into the cradle's floor (its underside is at zp − W/2 − C − 2) up through the roof.
    const under = zp - SERVO.W / 2 - C - 1.5;
    out.push({
      id: "servo-cradle",
      from: "body",
      box: { min: [x0 - C - 3, Math.min(y0 - C - 3, -NECK_OPENING_HALF_Y - 4), under], max: [HINGE.outerX + 1, NECK_OPENING_HALF_Y + 4, p.height + 1] },
    });
    out.push({ id: "hinge-pin", from: "pin", box: null });
  }
  return out;
}

/** The current bodies: each slice takes its part in the same way as the full print, and the small pieces are printed as they are. */
function kitCuts(project: ProjectDoc): Cut[] {
  const k = kitLayout(project.shell.styleId, project.parts, project.shell.params);
  const out: Cut[] = [];
  const wide = DRAWER.bossX + DRAWER.boss + 1, top = k.boardZ + BOARD.pcb + 4;
  // The opening for the USB port and the lip the board goes under; then the far end, where the clamp is screwed on.
  out.push({ id: "board-corner", from: "back", box: { min: [-wide, k.boardY[1] - 14, k.floor], max: [wide, k.hd + 1, top] } });
  out.push({ id: "board-end", from: "back", box: { min: [-wide, k.boardY[0] - CLAMP.off - DRAWER.boss - 1, k.floor], max: [wide, k.boardY[0] + 12, top] } });
  out.push({ id: "board-clamp", from: "board-clamp", box: null });
  const button = project.parts.some((l) => l.partId === KIT_BUTTON);
  // Under a head the neck piece holds both: it is small enough to print first, and to keep.
  if (k.head) return k.screen || button ? [{ id: "neck-piece", from: "neck", box: null }, ...out] : out;
  if (k.screen) {
    const { x, z, front } = k.screen;
    out.unshift(
      { id: "screen-mount", from: "body", box: { min: [x - SCREEN.w / 2 - C - 6, -k.hd - 5, z - SCREEN.h / 2 - 6], max: [x + SCREEN.w / 2 + C + 6, front + SCREEN.thickMax + 5, z + SCREEN.h / 2 + CLAMP.off + DRAWER.boss + 2] } },
      { id: "screen-clamp", from: "screen-clamp", box: null },
    );
  }
  if (button) out.push({ id: "button-holder", from: "button-holder", box: null });
  return out;
}

/**
 * The biggest single solid of a cut. In a tight body the box can also catch the tips of a neighbour's mount (the
 * board rails end just behind a small Pod's screen); those would print as loose crumbs.
 */
function mainSolid(cut: Shape3D): Shape3D {
  const solids = (cut as Shape3D & { solids?: Shape3D[] }).solids ?? [];
  if (solids.length < 2) return cut;
  return solids.map((solid) => ({ solid, volume: measureVolume(solid) })).reduce((a, b) => (b.volume > a.volume ? b : a)).solid;
}

function triangles(shape: Shape3D): Float32Array {
  const m = shape.mesh({ tolerance: 0.02, angularTolerance: 0.2 });
  const out = new Float32Array(m.triangles.length * 3);
  m.triangles.forEach((v, i) => {
    for (let k = 0; k < 3; k++) out[i * 3 + k] = m.vertices[v * 3 + k];
  });
  return out;
}

/** The fit-test pieces of this design. `solids`: its pieces when they have already been built, so nothing is built twice. */
export function buildCoupons(project: ProjectDoc, solids: Solids = buildSolids(project)): BuiltCoupon[] {
  return couponCuts(project).map(({ id, from, box }) => {
    const whole = solids[from];
    if (!whole) throw new Error(`The ${from} hasn't been built.`);
    const shape = box ? mainSolid(whole.intersect(makeBox(box.min, box.max)) as Shape3D) : whole;
    return { id, from, positions: triangles(shape), volume: measureVolume(shape) };
  });
}
