/** The plain solids the printed pieces are made of. Millimetres, CAD axes (front −Y, up +Z). */
import { draw, drawRoundedRectangle, makeBox, makeCylinder, type Shape3D } from "replicad";
import type { Vec3 } from "./types";

export const block = (min: Vec3, max: Vec3) => makeBox(min, max);

function rounded(w: number, d: number, h: number, r: number, z0: number, cx = 0, cy = 0): Shape3D {
  const rr = Math.max(0.5, Math.min(r, w / 2 - 0.5, d / 2 - 0.5));
  return drawRoundedRectangle(w, d, rr).sketchOnPlane("XY", z0).extrude(h).translate(cx, cy, 0) as Shape3D;
}

/** The bevel round the bottom edge of a soft piece: it stands on the bed and needs no support (mm). */
export const FOOT_BEVEL = 1.2;

/** A rounded block whose top edge is rounded over by `e`, with a small bevel round the bottom. With e = 0, the plain block. */
export function softBlock(w: number, d: number, h: number, r: number, e: number, z0: number, bevel = 0): Shape3D {
  let s = rounded(w, d, h, r, z0);
  if (e > 0.3) s = s.fillet(e, (f) => f.inPlane("XY", z0 + h)) as Shape3D;
  if (bevel) s = s.chamfer(bevel, (f) => f.inPlane("XY", z0)) as Shape3D;
  return s;
}

export const cylX = (r: number, x0: number, x1: number, y: number, z: number) => makeCylinder(r, x1 - x0, [x0, y, z], [1, 0, 0]);
export const cylY = (r: number, y0: number, y1: number, x: number, z: number) => makeCylinder(r, y1 - y0, [x, y0, z], [0, 1, 0]);
export const cylZ = (r: number, z0: number, z1: number, x: number, y: number) => makeCylinder(r, z1 - z0, [x, y, z0], [0, 0, 1]);

/** A straight prism along an axis (0 = X, 1 = Y, 2 = Z) from `lo` to `hi`: its outline as points on the other two axes, in order. */
export function prism(axis: 0 | 1 | 2, outline: [number, number][], lo: number, hi: number): Shape3D {
  let pen = draw(outline[0]);
  for (const q of outline.slice(1)) pen = pen.lineTo(q);
  const flat = pen.close();
  // "XZ" faces -Y: a sketch at y extruded by d runs from y to y - d.
  if (axis === 1) return flat.sketchOnPlane("XZ", [0, hi, 0]).extrude(hi - lo) as Shape3D;
  return flat.sketchOnPlane(axis === 0 ? "YZ" : "XY", lo).extrude(hi - lo) as Shape3D;
}
