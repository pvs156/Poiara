import { setOC, drawRoundedRectangle, makeBox, makeCylinder, measureVolume, type Shape3D } from "replicad";
import type { ProjectDoc, ShellParams } from "@/model/project";
import type { PieceName } from "@/model/ids";
import { PIECE_NAMES } from "@/model/ids";
import { STYLES, NECK, HINGE, SERVO, BOARD_LIFT, PIN_DEPTH, bossPositions, type StyleDef } from "./styles";
import { NECK_OPENING_HALF_Y } from "./checks";
import { WALL as W, CLEAR as C } from "./checks";
import type { Vec3 } from "./types";
import { buildPodBody, buildPodBack, speakerGrille } from "./buildPod";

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

function buildBody(s: StyleDef, project: ProjectDoc): Shape3D {
  const p = project.shell.params;
  const hw = p.width / 2, hd = p.depth / 2;
  const zp = s.pivotZ(p);
  const parts = new Set(project.parts.map((x) => x.partId));
  const outer = rounded(p.width, p.depth, p.height, p.cornerRadius, 0);
  let body = outer
    .cut(rounded(p.width - 2 * W, p.depth - 2 * W, p.height - 2 * W, p.cornerRadius - W, W))
    .cut(block([-hw - 1, hd - W, -10], [hw + 1, hd + 1, p.height + 1]));
  // Back-plate screw bosses, each tied to the side wall by a rib and touching the floor or roof.
  for (const [x, z] of bossPositions(p, parts.has("servo-sg90"))) {
    const rib = block([Math.min(x, Math.sign(x) * hw), hd - W - 8, z - 2.5], [Math.max(x, Math.sign(x) * hw), hd - W, z + 2.5]).intersect(outer) as Shape3D;
    body = body.fuse(rib).fuse(cylY(2.5, hd - W - 8, hd - W, x, z)).cut(cylY(0.9, hd - W - 8.5, hd - W + 0.1, x, z));
  }
  // Board: guide rails along its sides, and end posts under its two short ends (clear of the header pins).
  const by0 = hd - W - C - 69, by1 = hd - W - C;
  const pcbZ = W + BOARD_LIFT + PIN_DEPTH;
  for (const sx of [-1, 1]) {
    const xi = sx * (13 + C);
    const [a, b] = sx < 0 ? [xi - 2, xi] : [xi, xi + 2];
    body = body.fuse(block([a, by0, W], [b, by1, pcbZ + 6]));
  }
  body = body.fuse(block([-11, by0, W], [11, by0 + 4, pcbZ])).fuse(block([-11, by1 - 4, W], [11, by1, pcbZ]));
  // Neck opening in the roof (the neck piece passes through it).
  body = body.cut(block([-NECK.halfX - 0.5, -NECK_OPENING_HALF_Y, p.height - W - 1], [NECK.halfX + 0.5, NECK_OPENING_HALF_Y, p.height + 1]));
  if (parts.has("servo-sg90")) {
    // Servo cradle under the roof, open at the back so the servo slides in, standing on a column from the floor.
    const x1 = -(NECK.halfX + SERVO.hornGap), x0 = x1 - SERVO.H;
    const y0 = SERVO.shaftFromEnd - SERVO.L - SERVO.tab, y1 = SERVO.shaftFromEnd + SERVO.tab;
    const sz0 = zp - SERVO.W / 2, sz1 = zp + SERVO.W / 2;
    body = body
      .fuse(block([x0 - C - 2, y0 - C - 2, sz0 - C - 2], [x1, y1 + C + 2, p.height - W]))
      .fuse(block([x0 - C - 2, y0 - C - 2, W], [-16, y1 + C + 2, sz0 - C - 2 + 0.01]))
      .cut(block([x0 - C, y0 - C, sz0 - C], [x1 + 0.1, hd + 1, sz1 + C]));
    // Hinge post with the pin hole on the nod axis, on its own column.
    const hx0 = NECK.halfX + HINGE.gap;
    body = body
      .fuse(block([hx0, -HINGE.halfY, zp - 5], [HINGE.outerX, HINGE.halfY, p.height - W]))
      .fuse(block([HINGE.columnX, -HINGE.halfY, W], [HINGE.outerX, HINGE.halfY, zp - 5 + 0.01]))
      .cut(cylX(HINGE.holeD / 2, hx0 - 0.1, HINGE.outerX + 0.1, 0, zp));
  }
  if (parts.has("buzzer-passive-12mm")) {
    const yc = -hd + W + C + 6, zc = W + C + 6;
    for (const dy of [-3.5, 0, 3.5]) for (const dz of [-3.5, 0, 3.5]) body = body.cut(cylX(1.5, -hw - 1, -hw + W + 1, yc + dy, zc + dz));
  }
  if (s.buttonOn === "body" && parts.has("button-tact-12mm")) {
    const x1 = hw - W - C;
    body = body.cut(cylZ(6.25, p.height - W - 1, p.height + 1, x1 - 6, -hd + W + C + 6));
  }
  // Speaker grille and microphone hole in the right wall, centred on where the parts sit.
  const centre = (id: string) => {
    const b = s.layout(project.parts, p).find((x) => x.partId === id)?.box;
    return b ? ([(b.min[1] + b.max[1]) / 2, (b.min[2] + b.max[2]) / 2] as const) : null;
  };
  const spk = centre("speaker-28mm");
  if (spk) body = body.cut(speakerGrille(hw - W - 1, hw + 1, spk[0], spk[1]));
  const mic = centre("mic-inmp441");
  if (mic) body = body.cut(cylX(3, hw - W - 1, hw + 1, mic[0], mic[1]));
  return body;
}

function buildBack(s: StyleDef, project: ProjectDoc): Shape3D {
  const p = project.shell.params;
  const hd = p.depth / 2;
  let back = rounded(p.width, p.depth, p.height, p.cornerRadius, 0).intersect(block([-p.width, hd - W, -1], [p.width, hd + 1, p.height + 1])) as Shape3D;
  for (const [x, z] of bossPositions(p, project.parts.some((q) => q.partId === "servo-sg90"))) back = back.cut(cylY(1.2, hd - W - 1, hd + 1, x, z));
  // One wide opening over both USB-C ports on the board's end.
  const zUsb = W + BOARD_LIFT + PIN_DEPTH + 3.2;
  back = back.cut(block([-12, hd - W - 1, zUsb - 3.5], [12, hd + 1, zUsb + 3.5]));
  return back;
}

/** Head shell: prints upright (open bottom on the bed). The neck piece screws into its side walls. */
function buildHead(s: StyleDef, project: ProjectDoc): Shape3D {
  const p = project.shell.params;
  const hw = p.width / 2, hd = p.depth / 2;
  const z0 = s.headBottomZ(p);
  const zc = z0 + p.headHeight / 2;
  const parts = new Set(project.parts.map((x) => x.partId));
  let head = rounded(p.width, p.depth, p.headHeight, p.cornerRadius, z0).cut(
    rounded(p.width - 2 * W, p.depth - 2 * W, p.headHeight - W + 2, p.cornerRadius - W, z0 - 2),
  );
  // Screw holes for the neck piece's tabs.
  head = head.cut(cylX(1.2, -hw - 1, -hw + W + 1, 0, z0 + 8)).cut(cylX(1.2, hw - W - 1, hw + 1, 0, z0 + 8));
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
  const y = NECK.halfY;
  let neck = block([-xi, -y, z0], [xi, y, z0 + 4])
    .fuse(block([-xi, -y, z0], [-xi + 3, y, z0 + 12]))
    .fuse(block([xi - 3, -y, z0], [xi, y, z0 + 12]))
    .fuse(block([-NECK.halfX, -y, zp - NECK.belowPivot], [NECK.halfX, y, z0 + 4]))
    .cut(cylX(0.9, -xi - 1, -xi + 4, 0, z0 + 8))
    .cut(cylX(0.9, xi - 4, xi + 1, 0, z0 + 8))
    // Wire channel for the head's display and button wires.
    .cut(cylZ(NECK.channelR, zp - NECK.belowPivot - 1, z0 + 5, NECK.channelX, NECK.channelY));
  if (project.parts.some((x) => x.partId === "servo-sg90")) {
    neck = neck
      // Servo horn pocket (single-arm SG90 horn) on the left face.
      .cut(cylX(3.75, -NECK.halfX - 0.1, -NECK.halfX + SERVO.hornGap, 0, zp))
      .cut(block([-NECK.halfX - 0.1, -2.6, zp], [-NECK.halfX + SERVO.hornGap, 2.6, zp + 16]))
      // Pin hole on the right face.
      .cut(cylX(HINGE.holeD / 2, 2, NECK.halfX + 0.1, 0, zp));
  }
  return neck as Shape3D;
}

function buildPin(s: StyleDef, project: ProjectDoc): Shape3D {
  const zp = s.pivotZ(project.shell.params);
  return cylX(HINGE.pinD / 2, 2.5, HINGE.outerX, 0, zp).fuse(cylX(3, HINGE.outerX, HINGE.outerX + 1.5, 0, zp));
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

export async function buildPieces(project: ProjectDoc): Promise<{ pieces: BuiltPiece[]; solids: Partial<Record<PieceName, Shape3D>> }> {
  const s = STYLES[project.shell.styleId];
  const servo = project.parts.some((x) => x.partId === "servo-sg90");
  const make: Record<PieceName, () => Shape3D> = s.pieces.includes("head")
    ? {
        body: () => buildBody(s, project),
        head: () => buildHead(s, project),
        neck: () => buildNeck(s, project),
        back: () => buildBack(s, project),
        pin: () => buildPin(s, project),
      }
    : {
        body: () => buildPodBody(project),
        back: () => buildPodBack(project),
        head: () => { throw new Error("no head"); },
        neck: () => { throw new Error("no neck"); },
        pin: () => { throw new Error("no pin"); },
      };
  const solids: Partial<Record<PieceName, Shape3D>> = {};
  const pieces: BuiltPiece[] = [];
  for (const name of PIECE_NAMES) {
    if (!s.pieces.includes(name) || (name === "pin" && !servo)) continue;
    const shape = (solids[name] = make[name]());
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
