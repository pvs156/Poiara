/**
 * The Pod's two print pieces: a front shell (`body`) printed face-down, so it needs no supports,
 * and a flat back plate screwed into it.
 */
import { drawRoundedRectangle, makeBox, makeCylinder, type Shape3D, type Sketch } from "replicad";
import type { ProjectDoc, ShellParams } from "@/model/project";
import { getPart } from "@/catalog/parts";
import { POD, BOARD_LIFT, PIN_DEPTH, bossPositions } from "./styles";
import { WALL as W, CLEAR as C } from "./checks";
import type { Vec3 } from "./types";

/** The Pod's front wall: the 2 mm bezel recess plus a 1 mm lip that holds the screen. */
export const POD_FRONT = POD.lip + 1;
/** How far the top, bottom and side panels bulge outward at their middle (mm). */
export const POD_BULGE = 1.5;
const SEAM = { w: 0.8, depth: 0.5, fromFront: 5 };
const SCREEN_T = 4.5;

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
  const parts = new Set(project.parts.map((x) => x.partId));
  const outer = skin(p, 0);
  let body = outer
    .cut(skin(p, W).intersect(block([-p.width, -hd + POD_FRONT, -10], [p.width, hd + 1, 300])) as Shape3D)
    .cut(block([-p.width, hd - W, -10], [p.width, hd + 1, 300]));
  body = body.cut(seam(p, outer, -hd + SEAM.fromFront)).cut(seam(p, outer, hd - W - SEAM.w));

  // Feet under the floor and the button stub on the roof, both fused into the shell.
  for (const sx of [-1, 1]) body = body.fuse(cylZ(POD.footD / 2, 0, f + 0.4, sx * (POD.footGap / 2 + POD.footD / 2 - 10), 0));
  body = body.fuse(cylZ(POD.stubD / 2, top - 2, top + POD.stubH, 0, 0));
  // Switch pocket open into the body; the switch body sits 1 mm below the stub top, its cap through the hole.
  body = body.cut(block([-6.2, -6.2, top - W - 3], [6.2, 6.2, top + POD.stubH - 1])).cut(cylZ(6.25, top + POD.stubH - 1.01, top + POD.stubH + 1, 0, 0));

  // Screen window: the visible area through the front, in a 2 mm-deep recess 2 mm wider on every side.
  const screen = project.parts.find((l) => getPart(l.partId).category === "display");
  if (screen) {
    const part = getPart(screen.partId);
    const vw = part.extra?.viewW ?? part.size[0], vh = part.extra?.viewH ?? part.size[1];
    const zc = f + POD.windowAt * p.height;
    // "XZ" faces -Y: a sketch at y extruded by d runs from y to y - d.
    body = body.cut(drawRoundedRectangle(vw + 2 * POD.lip, vh + 2 * POD.lip, 3).sketchOnPlane("XZ", [0, -hd + POD.lip, zc]).extrude(POD.lip + 1) as Shape3D);
    body = body.cut(drawRoundedRectangle(vw, vh, 1.5).sketchOnPlane("XZ", [0, -hd + POD_FRONT + 1, zc]).extrude(POD_FRONT + 2) as Shape3D);
    // Side rails, back stops and a bottom ledge hold the screen against the front wall.
    const [sw, sh] = [part.size[0] / 2, part.size[1] / 2];
    const yf = -hd + POD_FRONT, yb = yf + C + SCREEN_T;
    for (const sx of [-1, 1]) {
      const xi = sx * (sw + C);
      const [a, b] = sx < 0 ? [xi - 2, xi] : [xi, xi + 2];
      body = body.fuse(block([a, yf - 0.5, zc - sh], [b, yb + 1.5, zc + sh]));
      const [sa, sb] = sx < 0 ? [xi - 2, xi + 3] : [xi - 3, xi + 2];
      body = body.fuse(block([sa, yb, zc - sh], [sb, yb + 1.5, zc + sh]));
    }
    body = body.fuse(block([-sw - C - 2, yf - 0.5, zc - sh - C - 2], [sw + C + 2, yb, zc - sh - C]));
  }

  // Board rails along its sides, and end posts under its two short ends, as in the other bodies.
  const by0 = hd - W - C - 69, by1 = hd - W - C;
  const pcbZ = f + W + BOARD_LIFT + PIN_DEPTH;
  for (const sx of [-1, 1]) {
    const xi = sx * (13 + C);
    const [a, b] = sx < 0 ? [xi - 2, xi] : [xi, xi + 2];
    body = body.fuse(block([a, by0, f], [b, by1, pcbZ + 6]));
  }
  body = body.fuse(block([-11, by0, f], [11, by0 + 4, pcbZ])).fuse(block([-11, by1 - 4, f], [11, by1, pcbZ]));

  // Back-plate screw bosses, each tied by a rib to the floor or the roof.
  for (const [x, z0] of bossPositions(p, false)) {
    const z = z0 + f;
    const rib = (z < f + p.height / 2 ? block([x - 1.5, hd - W - 8, f - 2], [x + 1.5, hd - W, z]) : block([x - 1.5, hd - W - 8, z], [x + 1.5, hd - W, top + 2])).intersect(outer) as Shape3D;
    body = body.fuse(rib).fuse(cylY(2.5, hd - W - 8, hd - W, x, z)).cut(cylY(0.9, hd - W - 8.5, hd - W + 0.1, x, z));
  }

  // Speaker grille and microphone hole on the right wall.
  if (parts.has("speaker-28mm")) body = body.cut(speakerGrille(hw - W - 2, hw + POD_BULGE + 2, POD.grilleAt[0], f + POD.grilleAt[1]));
  if (parts.has("buzzer-passive-12mm")) {
    const yc = -hd + POD_FRONT + C + 6, zc = f + W + C + 6;
    for (const dy of [-3.5, 0, 3.5]) for (const dz of [-3.5, 0, 3.5]) body = body.cut(cylX(1.5, -hw - POD_BULGE - 2, -hw + W + 2, yc + dy, zc + dz));
  }
  if (parts.has("mic-inmp441")) body = body.cut(cylX(POD.micD / 2, hw - W - 2, hw + POD_BULGE + 2, POD.micAt[0], f + POD.micAt[1]));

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
  return back.cut(block([-12, hd - W - 1, zUsb - 3.5], [12, hd + 1, zUsb + 3.5])) as Shape3D;
}

