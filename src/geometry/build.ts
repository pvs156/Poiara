import { setOC, drawRoundedRectangle, makeBox, makeCylinder, measureVolume, type Shape3D } from "replicad";
import type { ProjectDoc, ShellParams } from "@/model/project";
import type { PieceName } from "@/model/ids";
import { PIECE_NAMES } from "@/model/ids";
import { STYLES, NECK, HINGE, STANDOFF, type StyleDef } from "./styles";
import { WALL as W, CLEAR as C } from "./checks";
import type { Vec3 } from "./types";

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

const cylX = (r: number, x0: number, x1: number, y: number, z: number) => makeCylinder(r, x1 - x0, [x0, y, z], [1, 0, 0]);
const cylY = (r: number, y0: number, y1: number, x: number, z: number) => makeCylinder(r, y1 - y0, [x, y0, z], [0, 1, 0]);
const cylZ = (r: number, z0: number, z1: number, x: number, y: number) => makeCylinder(r, z1 - z0, [x, y, z0], [0, 0, 1]);

function bossPositions(p: ShellParams): [number, number][] {
  const x = p.width / 2 - Math.max(p.cornerRadius, W) - 3;
  return [
    [-x, W + 3.5],
    [x, W + 3.5],
    [-x, p.height - W - 3.5],
    [x, p.height - W - 3.5],
  ];
}

function buildBody(s: StyleDef, project: ProjectDoc): Shape3D {
  const p = project.shell.params;
  const hw = p.width / 2, hd = p.depth / 2;
  const zp = s.pivotZ(p);
  const parts = new Set(project.parts.map((x) => x.partId));
  let body = rounded(p.width, p.depth, p.height, p.cornerRadius, 0)
    .cut(rounded(p.width - 2 * W, p.depth - 2 * W, p.height - 2 * W, p.cornerRadius - W, W))
    .cut(block([-hw - 1, hd - W, -10], [hw + 1, hd + 1, p.height + 1]));
  // Back-plate screw bosses.
  for (const [x, z] of bossPositions(p)) body = body.fuse(cylY(2.5, hd - W - 8, hd - W, x, z)).cut(cylY(0.9, hd - W - 8.5, hd - W + 0.1, x, z));
  // Board rails with a ledge (board slides in from the back).
  for (const sx of [-1, 1]) {
    const xi = sx * (13 + C);
    const [a, b] = sx < 0 ? [xi - 2, xi] : [xi, xi + 2];
    const [la, lb] = sx < 0 ? [xi - 2, xi + 2] : [xi - 2, xi + 2];
    body = body.fuse(block([a, hd - W - 69 - C, W], [b, hd - W - C, W + STANDOFF + 8])).fuse(block([la, hd - W - 69 - C, W], [lb, hd - W - C, W + STANDOFF]));
  }
  if (parts.has("servo-sg90")) {
    // Neck opening, sized for the ±20° swing.
    body = body.cut(block([-NECK.halfX - 0.5, -12.5, p.height - W - 1], [NECK.halfX + 0.5, 12.5, p.height + 1]));
    // Servo cradle hanging from the top, open at the back for the servo to slide in.
    const sx0 = -NECK.halfX - 22.7, sx1 = -NECK.halfX;
    body = body
      .fuse(block([sx0 - C - 2, -16.1 - C - 2, zp - 6.1 - C - 2], [sx1, 16.1 + C + 2, p.height - W]))
      .cut(block([sx0 - C, -16.1 - C, zp - 6.1 - C], [sx1 + 0.1, 16.1 + C, zp + 6.1 + C]))
      .cut(block([sx0 - C, -16.1 - C, zp - 6.1 - C], [sx1 + 0.1, hd + 1, zp + 6.1 + C]));
    // Hinge post with the pin hole on the nod axis.
    const hx0 = NECK.halfX + HINGE.gap;
    body = body
      .fuse(block([hx0, -HINGE.halfY, zp - 5], [hx0 + HINGE.thickX, HINGE.halfY, p.height - W]))
      .cut(cylX(HINGE.holeD / 2, hx0 - 0.1, hx0 + HINGE.thickX + 0.1, 0, zp));
  }
  if (parts.has("buzzer-passive-12mm")) {
    const yc = -hd + W + C + 6, zc = W + C + 6;
    for (const dy of [-3.5, 0, 3.5]) for (const dz of [-3.5, 0, 3.5]) body = body.cut(cylX(1.5, -hw - 1, -hw + W + 1, yc + dy, zc + dz));
  }
  if (s.buttonOn === "body" && parts.has("button-tact-12mm")) {
    const x1 = hw - W - C;
    body = body.cut(cylZ(6.25, p.height - W - 1, p.height + 1, x1 - 6, -hd + W + C + 6));
  }
  if (s.feet) {
    const fx = hw - Math.max(p.cornerRadius, 6) - 2, fy = hd - Math.max(p.cornerRadius, 6) - 2;
    for (const [x, y] of [[-fx, -fy], [fx, -fy], [-fx, fy], [fx, fy]]) body = body.fuse(cylZ(4, -4, 0.5, x, y));
  }
  return body;
}

function buildBack(s: StyleDef, project: ProjectDoc): Shape3D {
  const p = project.shell.params;
  const hd = p.depth / 2;
  let back = rounded(p.width, p.depth, p.height, p.cornerRadius, 0).intersect(block([-p.width, hd - W, -1], [p.width, hd + 1, p.height + 1])) as Shape3D;
  for (const [x, z] of bossPositions(p)) back = back.cut(cylY(1.2, hd - W - 1, hd + 1, x, z));
  // USB-C opening lined up with the board's connector.
  const zUsb = W + STANDOFF + 4;
  back = back.cut(block([-6, hd - W - 1, zUsb - 3.5], [6, hd + 1, zUsb + 3.5]));
  return back;
}

function buildHead(s: StyleDef, project: ProjectDoc): Shape3D {
  const p = project.shell.params;
  const hw = p.width / 2, hd = p.depth / 2;
  const z0 = s.headBottomZ(p);
  const zp = s.pivotZ(p);
  const zc = z0 + p.headHeight / 2;
  const parts = new Set(project.parts.map((x) => x.partId));
  let head = rounded(p.width, p.depth, p.headHeight, p.cornerRadius, z0).cut(
    rounded(p.width - 2 * W, p.depth - 2 * W, p.headHeight - W + 2, p.cornerRadius - W, z0 - 2),
  );
  if (parts.has("oled-1.3-sh1106")) {
    // 1 mm bezel recess sized by faceScale ("XZ" faces -Y, so +2 extrudes outward from y = -hd + 1), then the screen window.
    const bw = Math.min((30 + 2 * s.bezel) * p.faceScale, p.width - 2 * Math.max(p.cornerRadius, W) - 4);
    const bh = Math.min((15 + 2 * s.bezel) * p.faceScale, p.headHeight - 8);
    head = head.cut(
      drawRoundedRectangle(bw, bh, Math.min(3, bh / 2 - 0.1)).sketchOnPlane("XZ", 0).extrude(2).translate(0, -hd + 1, zc + 2) as Shape3D,
    );
    head = head.cut(block([-15, -hd - 1, zc + 2 - 7.5], [15, -hd + W + 1, zc + 2 + 7.5]));
    // Side rails, back stops and a ledge hold the display against the front wall.
    for (const sx of [-1, 1]) {
      const xi = sx * (17.7 + C);
      const [a, b] = sx < 0 ? [xi - 2, xi] : [xi, xi + 2];
      head = head.fuse(block([a, -hd + W, zc - 16.75], [b, -hd + W + 4 + C + 1.5, zc + 16.75]));
      const [sa, sb] = sx < 0 ? [xi - 2, xi + 3] : [xi - 3, xi + 2];
      head = head.fuse(block([sa, -hd + W + 4 + C, zc - 16.75], [sb, -hd + W + 4 + C + 1.5, zc + 16.75]));
    }
    head = head.fuse(block([-17.7 - C - 2, -hd + W, zc - 16.75 - C - 2], [17.7 + C + 2, -hd + W + 4 + C, zc - 16.75 - C]));
  }
  if (s.buttonOn === "head" && parts.has("button-tact-12mm")) {
    const yc = -hd + W + C + 4 + C + 6;
    head = head.cut(cylZ(6.25, z0 + p.headHeight - W - 1, z0 + p.headHeight + 1, 0, yc));
  }
  if (parts.has("servo-sg90")) {
    // Beam across the open bottom, with the neck block hanging to the nod axis.
    head = head
      .fuse(block([-hw + W, -NECK.halfY, z0], [hw - W, NECK.halfY, z0 + 4]))
      .fuse(block([-NECK.halfX, -NECK.halfY, zp - NECK.belowPivot], [NECK.halfX, NECK.halfY, z0 + 4]))
      // Servo horn pocket (single-arm SG90 horn) on the left face.
      .cut(cylX(3.75, -NECK.halfX - 0.1, -NECK.halfX + 2, 0, zp))
      .cut(block([-NECK.halfX - 0.1, -2.6, zp], [-NECK.halfX + 2, 2.6, zp + 16]))
      // Pin hole on the right face.
      .cut(cylX(HINGE.holeD / 2, 2, NECK.halfX + 0.1, 0, zp));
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

function buildPin(s: StyleDef, project: ProjectDoc): Shape3D {
  const p = project.shell.params;
  const zp = s.pivotZ(p);
  const hx1 = NECK.halfX + HINGE.gap + HINGE.thickX;
  return cylX(HINGE.pinD / 2, 2.5, hx1, 0, zp).fuse(cylX(3, hx1, hx1 + 1.5, 0, zp));
}

function toMesh(shape: Shape3D): PieceMesh {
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

export async function buildPieces(project: ProjectDoc): Promise<{ pieces: BuiltPiece[]; solids: Record<PieceName, Shape3D> }> {
  const s = STYLES[project.shell.styleId];
  const solids: Record<PieceName, Shape3D> = {
    body: buildBody(s, project),
    head: buildHead(s, project),
    back: buildBack(s, project),
    pin: buildPin(s, project),
  };
  const pieces: BuiltPiece[] = [];
  for (const name of PIECE_NAMES) {
    if (name === "pin" && !project.parts.some((x) => x.partId === "servo-sg90")) continue;
    const shape = solids[name];
    const blob = shape.blobSTL({ binary: true });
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
