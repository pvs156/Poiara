import { setOC, draw, drawRoundedRectangle, makeBox, makeCylinder, measureVolume, type Shape3D } from "replicad";
import type { ProjectDoc, ShellParams } from "@/model/project";
import type { PieceName } from "@/model/ids";
import { STYLES, neckFor, HINGE, SERVO, BOARD_LIFT, PIN_DEPTH, bossPositions, buttonAt, displayOf, edgeOf, piecesOf, screenWindow, type StyleDef } from "./styles";
import { NECK_OPENING_HALF_Y } from "./checks";
import { WALL as W, CLEAR as C } from "./checks";
import type { Vec3 } from "./types";
import { buildFrame, buildPodBody, buildPodBack, partOpenings, plugGap, railGates, recessCorner } from "./buildPod";
import { placementsFor } from "./fit";

let ready: Promise<void> | null = null;

/** Load OpenCascade once. `factory` is the default export of replicad-opencascadejs. */
export function initCad(factory: (opts: { locateFile: () => string }) => Promise<unknown>, wasmUrl: string): Promise<void> {
  if (!ready)
    ready = factory({ locateFile: () => wasmUrl }).then((oc) => {
      setOC(oc as Parameters<typeof setOC>[0]);
    });
  return ready;
}

export type PieceMesh = { positions: Float32Array; normals: Float32Array };
export type BuiltPiece = { name: PieceName; mesh: PieceMesh; stl: Uint8Array; volume: number };

const block = (min: Vec3, max: Vec3) => makeBox(min, max);

function rounded(w: number, d: number, h: number, r: number, z0: number, cx = 0, cy = 0): Shape3D {
  const rr = Math.max(0.5, Math.min(r, w / 2 - 0.5, d / 2 - 0.5));
  return drawRoundedRectangle(w, d, rr).sketchOnPlane("XY", z0).extrude(h).translate(cx, cy, 0) as Shape3D;
}

/** The bevel round the bottom edge of a soft piece: it stands on the bed and needs no support (mm). */
const FOOT_BEVEL = 1.2;

/** A rounded block whose top edge is rounded over by `e`, with a small bevel round the bottom. With e = 0, the plain block. */
function softBlock(w: number, d: number, h: number, r: number, e: number, z0: number, bevel = 0): Shape3D {
  let s = rounded(w, d, h, r, z0);
  if (e > 0.3) s = s.fillet(e, (f) => f.inPlane("XY", z0 + h)) as Shape3D;
  if (bevel) s = s.chamfer(bevel, (f) => f.inPlane("XY", z0)) as Shape3D;
  return s;
}

const cylX = (r: number, x0: number, x1: number, y: number, z: number) => makeCylinder(r, x1 - x0, [x0, y, z], [1, 0, 0]);
const cylY = (r: number, y0: number, y1: number, x: number, z: number) => makeCylinder(r, y1 - y0, [x, y0, z], [0, 1, 0]);
const cylZ = (r: number, z0: number, z1: number, x: number, y: number) => makeCylinder(r, z1 - z0, [x, y, z0], [0, 0, 1]);

function buildBody(s: StyleDef, project: ProjectDoc): Shape3D {
  const p = project.shell.params;
  const hw = p.width / 2, hd = p.depth / 2;
  const zp = s.pivotZ(p);
  const parts = new Set(project.parts.map((x) => x.partId));
  const e = edgeOf(p);
  const outer = softBlock(p.width, p.depth, p.height, p.cornerRadius, e, 0, e ? FOOT_BEVEL : 0);
  let body = outer
    .cut(softBlock(p.width - 2 * W, p.depth - 2 * W, p.height - 2 * W, p.cornerRadius - W, e - W, W))
    .cut(block([-hw - 1, hd - W, -10], [hw + 1, hd + 1, p.height + 1]));
  // Back-plate screw bosses, each tied to the side wall by a rib and touching the floor or roof.
  for (const [x, z] of bossPositions(p, parts.has("servo-sg90"))) {
    // On a soft body the rib stops a hair below the line where the rounded edge begins: a face right on it leaves a solid that the CAD can no longer cut.
    const rib = block([Math.min(x, Math.sign(x) * hw), hd - W - 8, z - 2.5], [Math.max(x, Math.sign(x) * hw), hd - W, z + (e ? 2.45 : 2.5)]).intersect(outer) as Shape3D;
    body = body.fuse(rib).fuse(cylY(2.5, hd - W - 8, hd - W, x, z)).cut(cylY(0.9, hd - W - 8.5, hd - W + 0.1, x, z));
  }
  // Board: guide rails along its sides, and end posts under its two short ends (clear of the header pins).
  const by0 = hd - W - C - 69, by1 = hd - W - C;
  const pcbZ = W + BOARD_LIFT + PIN_DEPTH;
  for (const sx of [-1, 1]) {
    const xi = sx * (13 + C);
    const [a, b] = sx < 0 ? [xi - 2, xi] : [xi, xi + 2];
    body = body.fuse(block([a, by0, W], [b, by1, pcbZ + 6]));
    // A body saved without the soft finish keeps the shape it was printed with.
    if (e) for (const gate of railGates(a, b, by0, W)) body = body.cut(gate);
  }
  body = body.fuse(block([-11, by0, W], [11, by0 + 4, pcbZ])).fuse(block([-11, by1 - 4, W], [11, by1, pcbZ]));
  const nk = neckFor(project.parts);
  // Neck opening in the roof (the neck piece passes through it).
  body = body.cut(block([-nk.halfX - 0.5, -NECK_OPENING_HALF_Y, p.height - W - 1], [nk.halfX + 0.5, NECK_OPENING_HALF_Y, p.height + 1]));
  if (parts.has("servo-sg90")) {
    // Servo cradle under the roof, open at the back so the servo slides in, standing on a column from the floor.
    const x1 = -(nk.halfX + SERVO.hornGap), x0 = x1 - SERVO.H;
    const y0 = SERVO.shaftFromEnd - SERVO.L - SERVO.tab, y1 = SERVO.shaftFromEnd + SERVO.tab;
    const sz0 = zp - SERVO.W / 2, sz1 = zp + SERVO.W / 2;
    body = body
      .fuse(block([x0 - C - 2, y0 - C - 2, sz0 - C - 2], [x1, y1 + C + 2, p.height - W]))
      .fuse(block([x0 - C - 2, y0 - C - 2, W], [-16, y1 + C + 2, sz0 - C - 2 + 0.01]))
      .cut(block([x0 - C, y0 - C, sz0 - C], [x1 + 0.1, hd + 1, sz1 + C]));
    // Hinge post with the pin hole on the nod axis, on its own column.
    const hx0 = nk.halfX + HINGE.gap;
    body = body
      .fuse(block([hx0, -HINGE.halfY, zp - 5], [HINGE.outerX, HINGE.halfY, p.height - W]))
      .fuse(block([HINGE.columnX, -HINGE.halfY, W], [HINGE.outerX, HINGE.halfY, zp - 5 + 0.01]))
      .cut(cylX(HINGE.holeD / 2, hx0 - 0.1, HINGE.outerX + 0.1, 0, zp));
  }
  if (s.buttonOn === "body" && parts.has("button-tact-12mm")) {
    body = body.cut(cylZ(6.25, p.height - W - 1, p.height + 1, ...buttonAt(s.id, project.parts, p)));
  }
  // Speaker grille, microphone hole and buzzer holes in the side walls, centred on where the parts sit.
  const span = (face: string): [number, number] | null => (face === "right" ? [hw - W - 1, hw + 1] : face === "left" ? [-hw - 1, -hw + W + 1] : null);
  for (const hole of partOpenings(placementsFor(project).filter((x) => x.piece === "body"), span)) body = body.cut(hole);
  return body;
}

function buildBack(s: StyleDef, project: ProjectDoc): Shape3D {
  const p = project.shell.params;
  const hd = p.depth / 2;
  const e = edgeOf(p);
  let back = softBlock(p.width, p.depth, p.height, p.cornerRadius, e, 0, e ? FOOT_BEVEL : 0).intersect(block([-p.width, hd - W, -1], [p.width, hd + 1, p.height + 1])) as Shape3D;
  for (const [x, z] of bossPositions(p, project.parts.some((q) => q.partId === "servo-sg90"))) back = back.cut(cylY(1.2, hd - W - 1, hd + 1, x, z));
  // One wide opening over both USB-C ports on the board's end.
  const zUsb = W + BOARD_LIFT + PIN_DEPTH + 3.2;
  back = back.cut(block([-12, hd - W - 1, zUsb - 3.5], [12, hd + 1, zUsb + 3.5]));
  // The USB-C power input's opening (and a buzzer's holes, if it sits on the back wall).
  const body = placementsFor(project).filter((x) => x.piece === "body");
  for (const hole of partOpenings(body, (face) => (face === "back" ? [hd - W - 1, hd + 1] : null))) back = back.cut(hole);
  return back;
}

/** A brace across x0..x1 under a ledge (y from the wall yw to yb, underside at z), sloping 45° back to the wall,
 * cut off at the bed (zBed) if it would reach it. A ledge on the bed needs none. */
function brace45(x0: number, x1: number, yw: number, yb: number, z: number, zBed: number): Shape3D {
  const d = yb - yw;
  const drop = Math.min(d, z - zBed);
  let pen = draw([yw, z + 0.01]).lineTo([yb, z + 0.01]).lineTo([yb - drop, z - drop]);
  if (drop < d) pen = pen.lineTo([yw, z - drop]);
  return pen.close().sketchOnPlane("YZ", x0).extrude(x1 - x0) as Shape3D;
}

/** Head shell: prints upright (open bottom on the bed). The neck piece screws into its side walls. */
function buildHead(s: StyleDef, project: ProjectDoc): Shape3D {
  const p = project.shell.params;
  const hw = p.width / 2, hd = p.depth / 2;
  const z0 = s.headBottomZ(p);
  const zc = z0 + p.headHeight / 2;
  const parts = new Set(project.parts.map((x) => x.partId));
  const e = edgeOf(p);
  let head = softBlock(p.width, p.depth, p.headHeight, p.cornerRadius, e, z0, e ? FOOT_BEVEL : 0).cut(
    softBlock(p.width - 2 * W, p.depth - 2 * W, p.headHeight - W + 2, p.cornerRadius - W, e - W, z0 - 2),
  );
  // Screw holes for the neck piece's tabs.
  head = head.cut(cylX(1.2, -hw - 1, -hw + W + 1, 0, z0 + 8)).cut(cylX(1.2, hw - W - 1, hw + 1, 0, z0 + 8));
  const display = displayOf(project.parts);
  if (display) {
    // Bezel recess 1 mm deep ("XZ" faces -Y, so +2 extrudes outward from y = -hd + 1), then the window on the visible area.
    const win = screenWindow(s.id, p, display);
    head = head.cut(
      drawRoundedRectangle(win.recessW, win.recessH, recessCorner(p, win)).sketchOnPlane("XZ", 0).extrude(2).translate(win.cx, -hd + 1, win.cz) as Shape3D,
    );
    head = head.cut(block([win.cx - win.w / 2, -hd - 1, win.cz - win.h / 2], [win.cx + win.w / 2, -hd + W + 1, win.cz + win.h / 2]));
    // Side rails, back stops and a ledge, sized from the board, hold it against the front wall.
    const b = win.board;
    const [x0, x1, bz0, bz1] = [b.min[0], b.max[0], b.min[2], b.max[2]];
    const yb = -hd + W + (b.max[1] - b.min[1]) + C;
    for (const sx of [-1, 1]) {
      const xi = sx < 0 ? x0 - C : x1 + C;
      const [a, c] = sx < 0 ? [xi - 2, xi] : [xi, xi + 2];
      head = head.fuse(block([a, -hd + W, bz0], [c, yb + 1.5, bz1]));
      const [sa, sb] = sx < 0 ? [xi - 2, xi + 3] : [xi - 3, xi + 2];
      head = head.fuse(block([sa, yb, bz0], [sb, yb + 1.5, bz1]));
      const gap = e && plugGap(display, b, sx as -1 | 1, xi, sx < 0 ? sb : sa, yb - 0.1, yb + 1.6);
      if (gap) head = head.cut(gap);
    }
    head = head.fuse(block([x0 - C - 2, -hd + W, bz0 - C - 2], [x1 + C + 2, yb, bz0 - C]));
    // A 45° brace under the ledge, from the front wall, so the head still prints upright without supports.
    if (bz0 - C - 2 - z0 > 0.5) head = head.fuse(brace45(x0 - C - 2, x1 + C + 2, -hd + W, yb, bz0 - C - 2, z0));
  }
  if (s.buttonOn === "head" && parts.has("button-tact-12mm")) {
    head = head.cut(cylZ(6.25, z0 + p.headHeight - W - 1, z0 + p.headHeight + 1, ...buttonAt(s.id, project.parts, p)));
  }
  if (s.antennas) {
    const top = z0 + p.headHeight;
    for (const sx of [-1, 1]) {
      const rod = makeCylinder(1.5, 25, [sx * 6, 0, top - 1], [sx * Math.sin((25 * Math.PI) / 180), 0, Math.cos((25 * Math.PI) / 180)]);
      head = head.fuse(rod);
    }
  }
  return head;
}

/** Neck: a beam across the head's open bottom with screw tabs at each end and the block that hangs to the nod axis.
 * It is a straight prism along Y, so it prints flat on one side with no supports. */
function buildNeck(s: StyleDef, project: ProjectDoc): Shape3D {
  const p = project.shell.params;
  const hw = p.width / 2;
  const z0 = s.headBottomZ(p);
  const zp = s.pivotZ(p);
  const xi = hw - W - C;
  const nk = neckFor(project.parts);
  const y = nk.halfY;
  let neck = block([-xi, -y, z0], [xi, y, z0 + 4])
    .fuse(block([-xi, -y, z0], [-xi + 3, y, z0 + 12]))
    .fuse(block([xi - 3, -y, z0], [xi, y, z0 + 12]))
    .fuse(block([-nk.halfX, -y, zp - nk.belowPivot], [nk.halfX, y, z0 + 4]))
    .cut(cylX(0.9, -xi - 1, -xi + 4, 0, z0 + 8))
    .cut(cylX(0.9, xi - 4, xi + 1, 0, z0 + 8))
    // Wire channel for the head's display and button wires.
    .cut(cylZ(nk.channelR, zp - nk.belowPivot - 1, z0 + 5, nk.channelX, nk.channelY));
  if (project.parts.some((x) => x.partId === "servo-sg90")) {
    neck = neck
      // Servo horn pocket (single-arm SG90 horn) on the left face.
      .cut(cylX(3.75, -nk.halfX - 0.1, -nk.halfX + SERVO.hornGap, 0, zp))
      .cut(block([-nk.halfX - 0.1, -2.6, zp], [-nk.halfX + SERVO.hornGap, 2.6, zp + 16]))
      // Pin hole on the right face.
      .cut(cylX(HINGE.holeD / 2, 2, nk.halfX + 0.1, 0, zp));
  }
  return neck as Shape3D;
}

function buildPin(s: StyleDef, project: ProjectDoc): Shape3D {
  const zp = s.pivotZ(project.shell.params);
  return cylX(HINGE.pinD / 2, 2.5, HINGE.outerX, 0, zp).fuse(cylX(3, HINGE.outerX, HINGE.outerX + 1.5, 0, zp));
}

export function toMesh(shape: Shape3D): PieceMesh {
  const m = shape.mesh({ tolerance: 0.1, angularTolerance: 0.3 });
  const positions = new Float32Array(m.triangles.length * 3);
  const normals = new Float32Array(m.triangles.length * 3);
  m.triangles.forEach((vi, i) => {
    for (let k = 0; k < 3; k++) {
      positions[i * 3 + k] = m.vertices[vi * 3 + k];
      normals[i * 3 + k] = m.normals[vi * 3 + k];
    }
  });
  return { positions, normals };
}

export type Solids = Partial<Record<PieceName, Shape3D>>;

/** This design's pieces, in order, each with the function that builds its solid. */
function pieceMakers(project: ProjectDoc): [PieceName, () => Shape3D][] {
  const s = STYLES[project.shell.styleId];
  const make: Record<PieceName, () => Shape3D> = s.pieces.includes("head")
    ? {
        body: () => buildBody(s, project),
        head: () => buildHead(s, project),
        neck: () => buildNeck(s, project),
        back: () => buildBack(s, project),
        pin: () => buildPin(s, project),
        frame: () => buildFrame(project),
      }
    : {
        body: () => buildPodBody(project),
        back: () => buildPodBack(project),
        frame: () => buildFrame(project),
        head: () => { throw new Error("no head"); },
        neck: () => { throw new Error("no neck"); },
        pin: () => { throw new Error("no pin"); },
      };
  return piecesOf(project).map((name) => [name, make[name]]);
}

/** Only the solids, without the meshes and STL files (the fit-test pieces are cut from them: ./coupons.ts). */
export function buildSolids(project: ProjectDoc): Solids {
  return Object.fromEntries(pieceMakers(project).map(([name, make]) => [name, make()]));
}

/** How closely a print file follows the solid: 0.01 mm, well under what a printer can lay down. replicad's own default
 * (0.001 mm) makes over a million triangles of a Pod's curved skin. */
const STL_PRECISION = { tolerance: 0.01, angularTolerance: 0.1 };

export async function buildPieces(project: ProjectDoc): Promise<{ pieces: BuiltPiece[]; solids: Solids }> {
  const solids: Solids = {};
  const pieces: BuiltPiece[] = [];
  for (const [name, make] of pieceMakers(project)) {
    const shape = (solids[name] = make());
    const blob = shape.blobSTL({ binary: true, ...STL_PRECISION });
    pieces.push({ name, mesh: toMesh(shape), stl: new Uint8Array(await blob.arrayBuffer()), volume: measureVolume(shape) });
  }
  return { pieces, solids };
}

/** Volume (mm³) of `shape` inside a cube of edge `size` centred at `at`. */
export function probeSolid(shape: Shape3D, at: Vec3, size: number): number {
  const h = size / 2;
  const cube = makeBox([at[0] - h, at[1] - h, at[2] - h], [at[0] + h, at[1] + h, at[2] + h]);
  return measureVolume(shape.intersect(cube) as Shape3D);
}
