/**
 * The Pod's two print pieces: a front shell (`body`) printed face-down, whose board posts then need supports
 * (src/print/settingsText.ts says so), and a flat back plate screwed into it.
 */
import { draw, drawRoundedRectangle, makeBox, makeCylinder, type Shape3D, type Sketch } from "replicad";
import type { ProjectDoc, ShellParams } from "@/model/project";
import { getPart, type Part } from "@/catalog/parts";
import { POD, BOARD_LIFT, PIN_DEPTH, STYLES, bossPositions, displayOf, edgeOf, screenWindow, type ScreenWindow } from "./styles";
import { WALL as W, CLEAR as C } from "./checks";
import type { AABB, Placement, Vec3 } from "./types";
import { placementsFor } from "./fit";

/** The Pod's front wall: the 2 mm bezel recess plus a 1 mm lip that holds the screen. */
export const POD_FRONT = POD.lip + 1;
/** How far the top, bottom and side panels bulge outward at their middle (mm). */
export const POD_BULGE = 1.5;
/** How high the gates in the board's rails are: under the board there is 26 mm, so the rail still holds it. */
const GATE_H = 14;
const SEAM = { w: 0.8, depth: 0.5, fromFront: 5 };

const block = (min: Vec3, max: Vec3) => makeBox(min, max);
const cylX = (r: number, x0: number, x1: number, y: number, z: number) => makeCylinder(r, x1 - x0, [x0, y, z], [1, 0, 0]);
const cylY = (r: number, y0: number, y1: number, x: number, z: number) => makeCylinder(r, y1 - y0, [x, y0, z], [0, 1, 0]);
const cylZ = (r: number, z0: number, z1: number, x: number, y: number) => makeCylinder(r, z1 - z0, [x, y, z0], [0, 0, 1]);

/** 19 holes of 2.5 mm in a hex pattern inside a 24 mm circle, drilled along X from x0 to x1, centred on (y, z). */
export function speakerGrille(x0: number, x1: number, y: number, z: number): Shape3D {
  const pitch = 5;
  let holes: Shape3D | null = null;
  for (let q = -2; q <= 2; q++)
    for (let r = -2; r <= 2; r++) {
      if (Math.abs(q + r) > 2) continue;
      const hole = cylX(POD.grilleHoleD / 2, x0, x1, y + pitch * (q + r / 2), z + (pitch * r * Math.sqrt(3)) / 2);
      holes = holes ? (holes.fuse(hole) as Shape3D) : hole;
    }
  return holes!;
}

/** The recess's corner radius. The soft bodies' frame has rounder corners. */
export const recessCorner = (p: ShellParams, win: ScreenWindow): number => Math.min(edgeOf(p) ? 13 : 3, win.recessH / 2 - 0.1);
/** The room between the frame and the recess it drops into, on each side (mm). */
export const FRAME_GAP = 0.2;

/** The screen's frame: a thin plate that fills the recess round the window, flush with the front. It prints flat, in a dark plastic. */
export function buildFrame(project: ProjectDoc): Shape3D {
  const { styleId, params: p } = project.shell;
  const win = screenWindow(styleId, p, displayOf(project.parts)!);
  const y0 = -p.depth / 2, thick = STYLES[styleId].nods ? 1 : POD.lip;
  const w = win.recessW - 2 * FRAME_GAP, h = win.recessH - 2 * FRAME_GAP;
  // "XZ" faces -Y: a sketch at y extruded by d runs from y to y - d.
  const plate = drawRoundedRectangle(w, h, recessCorner(p, win) - FRAME_GAP).sketchOnPlane("XZ", [win.cx, y0 + thick, win.cz]).extrude(thick) as Shape3D;
  return plate.cut(drawRoundedRectangle(win.w, win.h, 1.5).sketchOnPlane("XZ", [win.cx, y0 + thick + 1, win.cz]).extrude(thick + 2) as Shape3D) as Shape3D;
}

type Face = "left" | "right" | "back";

/**
 * The holes a part sounds, listens or plugs in through, at its placement: the speaker's grille, the microphone's
 * hole, the buzzer's nine holes, the USB-C input's opening. `span(face)` is how far a hole through that wall runs,
 * along x for the side walls and along y for the back plate; null skips that wall (it belongs to another piece).
 */
export function partOpenings(placements: Placement[], span: (face: Face) => [number, number] | null): Shape3D[] {
  const out: Shape3D[] = [];
  for (const pl of placements) {
    const cut = pl.faceCutouts[0];
    if (!cut || !["left", "right", "back"].includes(cut.face)) continue;
    const face = cut.face as Face;
    const s = span(face);
    if (!s) continue;
    const [a, b] = s;
    const cx = (pl.box.min[0] + pl.box.max[0]) / 2, cy = (pl.box.min[1] + pl.box.max[1]) / 2, cz = (pl.box.min[2] + pl.box.max[2]) / 2;
    const side = face !== "back";
    // Along the wall: y on a side wall, x on the back plate.
    const u = side ? cy : cx;
    const hole = (r: number, du: number, dz: number) => (side ? cylX(r, a, b, u + du, cz + dz) : cylY(r, a, b, u + du, cz + dz));
    switch (pl.partId) {
      case "speaker-28mm":
        if (side) out.push(speakerGrille(a, b, cy, cz));
        break;
      case "mic-inmp441":
        out.push(hole(cut.w / 2, 0, 0));
        break;
      case "buzzer-passive-12mm":
        for (const du of [-3.5, 0, 3.5]) for (const dz of [-3.5, 0, 3.5]) out.push(hole(1.5, du, dz));
        break;
      case "usbc-power-in": {
        // Room round the receptacle for the plug's moulding to pass through the plate.
        const w = cut.w + 3, h = cut.h + 3;
        if (!side) out.push(block([cx - w / 2, a, cz - h / 2], [cx + w / 2, b, cz + h / 2]));
        break;
      }
    }
  }
  return out;
}

/**
 * The room for the plugs on a screen's header, cut out of the back stop on that side: eight pins with a plug on each.
 * Its roof rises 45° away from the rail, so an upright print needs no support. `xRail` is the stop's end at the rail,
 * `xFree` its free end. Null for a screen with its pins along the top: no stop is in their way.
 */
export function plugGap(part: Part, board: AABB, side: -1 | 1, xRail: number, xFree: number, y0: number, y1: number): Shape3D | null {
  if (part.extra?.pinSide !== side) return null;
  const zc = (board.min[2] + board.max[2]) / 2;
  const half = (part.pins.length * 2.54) / 2 + 1.2;
  const run = Math.abs(xFree - xRail) + 0.2;
  const far = xRail + Math.sign(xFree - xRail) * run;
  // "XZ" faces -Y: a sketch at y extruded by d runs from y to y - d.
  return draw([xRail, zc - half]).lineTo([far, zc - half]).lineTo([far, zc + half + run]).lineTo([xRail, zc + half]).close().sketchOnPlane("XZ", [0, y1, 0]).extrude(y1 - y0) as Shape3D;
}

/** Two gates low in each of the board's rails, where the wires come out from under it. `x0`..`x1` is the rail. */
export function railGates(x0: number, x1: number, y0: number, floor: number): Shape3D[] {
  return [6, 21].map((y) => block([x0 - 0.1, y0 + y, floor], [x1 + 0.1, y0 + y + 12, floor + GATE_H]));
}

/** The soft block, `inset` mm in from the outer skin: flat front and back, panels bulging between them. */
function skin(p: ShellParams, inset: number): Shape3D {
  const hd = p.depth / 2;
  const zc = POD.foot + p.height / 2;
  const sec = (grow: number, y: number) => {
    const w = p.width + 2 * grow - 2 * inset, h = p.height + 2 * grow - 2 * inset;
    const r = Math.max(0.5, Math.min(p.cornerRadius + grow - inset, w / 2 - 0.5, h / 2 - 0.5));
    return drawRoundedRectangle(w, h, r).sketchOnPlane("XZ", [0, y, zc]) as Sketch;
  };
  return sec(0, -hd).loftWith([sec(POD_BULGE, 0), sec(0, hd)], { ruled: false }) as Shape3D;
}

/** A groove `SEAM.depth` deep and `SEAM.w` wide running round the outside between y0 and y0 + w. */
function seam(p: ShellParams, outer: Shape3D, y0: number): Shape3D {
  const band = outer.intersect(block([-p.width, y0, -10], [p.width, y0 + SEAM.w, 300])) as Shape3D;
  return band.cut(skin(p, SEAM.depth)) as Shape3D;
}

export function buildPodBody(project: ProjectDoc): Shape3D {
  const p = project.shell.params;
  const hw = p.width / 2, hd = p.depth / 2;
  const f = POD.foot, top = f + p.height;
  const outer = skin(p, 0);
  // The grooves first, while the block is solid: every cut takes longer the more faces it has to go through.
  let body = outer
    .cut(seam(p, outer, -hd + SEAM.fromFront))
    .cut(seam(p, outer, hd - W - SEAM.w))
    .cut(skin(p, W).intersect(block([-p.width, -hd + POD_FRONT, -10], [p.width, hd + 1, 300])) as Shape3D)
    .cut(block([-p.width, hd - W, -10], [p.width, hd + 1, 300]));

  // Feet under the floor and the button stub on the roof, both fused into the shell.
  for (const sx of [-1, 1]) body = body.fuse(cylZ(POD.footD / 2, 0, f + 0.4, sx * (POD.footGap / 2 + POD.footD / 2 - 10), 0));
  body = body.fuse(cylZ(POD.stubD / 2, top - 2, top + POD.stubH, 0, 0));
  // Switch pocket open into the body; the switch body sits 1 mm below the stub top, its cap through the hole.
  body = body.cut(block([-6.2, -6.2, top - W - 3], [6.2, 6.2, top + POD.stubH - 1])).cut(cylZ(6.25, top + POD.stubH - 1.01, top + POD.stubH + 1, 0, 0));

  // Board rails along its sides, and end posts under its two short ends, as in the other bodies.
  const by0 = hd - W - C - 69, by1 = hd - W - C;
  const pcbZ = f + W + BOARD_LIFT + PIN_DEPTH;
  for (const sx of [-1, 1]) {
    const xi = sx * (13 + C);
    const [a, b] = sx < 0 ? [xi - 2, xi] : [xi, xi + 2];
    body = body.fuse(block([a, by0, f], [b, by1, pcbZ + 6]));
    // A body saved without the soft finish keeps the shape it was printed with.
    if (edgeOf(p)) for (const gate of railGates(a, b, by0, f + W)) body = body.cut(gate);
  }
  body = body.fuse(block([-11, by0, f], [11, by0 + 4, pcbZ])).fuse(block([-11, by1 - 4, f], [11, by1, pcbZ]));

  // Back-plate screw bosses, each tied by a rib to the floor or the roof.
  for (const [x, z0] of bossPositions(p, false)) {
    const z = z0 + f;
    const rib = (z < f + p.height / 2 ? block([x - 1.5, hd - W - 8, f - 2], [x + 1.5, hd - W, z]) : block([x - 1.5, hd - W - 8, z], [x + 1.5, hd - W, top + 2])).intersect(outer) as Shape3D;
    body = body.fuse(rib).fuse(cylY(2.5, hd - W - 8, hd - W, x, z)).cut(cylY(0.9, hd - W - 8.5, hd - W + 0.1, x, z));
  }

  // Speaker grille, microphone hole and buzzer holes in the side walls, where the parts sit.
  for (const hole of partOpenings(placementsFor(project), (face) =>
    face === "right" ? [hw - W - 2, hw + POD_BULGE + 2] : face === "left" ? [-hw - POD_BULGE - 2, -hw + W + 2] : null,
  ))
    body = body.cut(hole);

  // The soft finish bevels the front edge at 45°: it is on the bed, and prints without support. The front is still
  // whole here, so its outline is the only edge on it. ("XZ" faces -Y: hd along it is y = -hd.)
  if (edgeOf(p)) body = (body as Shape3D).chamfer(edgeOf(p), (e) => e.inPlane("XZ", hd)) as Shape3D;

  // Screen window: the visible area through the front, in a 2 mm-deep recess 2 mm wider on every side.
  const screen = project.parts.find((l) => getPart(l.partId).category === "display");
  if (screen) {
    const win = screenWindow("pod", p, getPart(screen.partId));
    // "XZ" faces -Y: a sketch at y extruded by d runs from y to y - d.
    body = body.cut(drawRoundedRectangle(win.recessW, win.recessH, recessCorner(p, win)).sketchOnPlane("XZ", [win.cx, -hd + POD.lip, win.cz]).extrude(POD.lip + 1) as Shape3D);
    body = body.cut(drawRoundedRectangle(win.w, win.h, 1.5).sketchOnPlane("XZ", [win.cx, -hd + POD_FRONT + 1, win.cz]).extrude(POD_FRONT + 2) as Shape3D);
    // Side rails, back stops and a bottom ledge, sized from the board, hold it against the front wall.
    const b = win.board;
    const [x0, x1, z0, z1] = [b.min[0], b.max[0], b.min[2], b.max[2]];
    const yf = -hd + POD_FRONT, yb = yf + C + (b.max[1] - b.min[1]);
    for (const sx of [-1, 1]) {
      const xi = sx < 0 ? x0 - C : x1 + C;
      const [a, c] = sx < 0 ? [xi - 2, xi] : [xi, xi + 2];
      body = body.fuse(block([a, yf - 0.5, z0], [c, yb + 1.5, z1]));
      const [sa, sb] = sx < 0 ? [xi - 2, xi + 3] : [xi - 3, xi + 2];
      body = body.fuse(block([sa, yb, z0], [sb, yb + 1.5, z1]));
      const gap = edgeOf(p) && plugGap(getPart(screen.partId), b, sx as -1 | 1, xi, sx < 0 ? sb : sa, yb - 0.1, yb + 1.6);
      if (gap) body = body.cut(gap);
    }
    body = body.fuse(block([x0 - C - 2, yf - 0.5, z0 - C - 2], [x1 + C + 2, yb, z0 - C]));
  }

  // The logo mark, debossed so the front still lies flat on the bed: a 7 mm ring with a dot.
  const lx = -hw + 14, lz = f + 12;
  const ring = cylY(POD.logo / 2, -hd - 1, -hd + POD.logoDepth, lx, lz).cut(cylY(POD.logo / 2 - 1.2, -hd - 2, -hd + 1, lx, lz)) as Shape3D;
  body = body.cut(ring).cut(cylY(0.8, -hd - 1, -hd + POD.logoDepth, lx, lz));
  return body as Shape3D;
}

export function buildPodBack(project: ProjectDoc): Shape3D {
  const p = project.shell.params;
  const hd = p.depth / 2;
  let back = skin(p, 0).intersect(block([-p.width, hd - W, -10], [p.width, hd + 1, 300])) as Shape3D;
  for (const [x, z] of bossPositions(p, false)) back = back.cut(cylY(1.2, hd - W - 1, hd + 1, x, z + POD.foot));
  // One wide opening over both USB-C ports on the board's end.
  const zUsb = POD.foot + W + BOARD_LIFT + PIN_DEPTH + 3.2;
  back = back.cut(block([-12, hd - W - 1, zUsb - 3.5], [12, hd + 1, zUsb + 3.5])) as Shape3D;
  // The USB-C power input's opening (and a buzzer's holes, if it sits on the back wall).
  for (const hole of partOpenings(placementsFor(project), (face) => (face === "back" ? [hd - W - 1, hd + 1] : null))) back = back.cut(hole) as Shape3D;
  return back;
}

