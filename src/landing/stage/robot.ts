/**
 * The bot on the landing page: the very pieces Poiara prints (public/landing/*.json), with the parts it is built around
 * drawn where the design puts them. The files are in CAD axes (Z up, front −Y); here Y is up and the front is +Z.
 */
import { isButton, isScreen } from "@/catalog/roles";
import * as THREE from "three";
import { getPart } from "@/catalog/parts";
import { DUPONT, visibleArea } from "@/geometry/styles";
import type { PieceMesh } from "@/geometry/build";
import { BOARD, BUTTON } from "@/geometry/kit/layout";
import type { Placement } from "@/geometry/types";
import type { PartId, PieceName, StyleId } from "@/model/ids";
import type { PinAssignment } from "@/model/project";
import { wireEnds } from "@/ui/wireEnds";
import { isHeroPiece, unpackPiece, type HeroPieceName, type InsideMesh, type LandingMesh, type PackedPiece } from "../meshData";
import { WIRE_HEX } from "../tones";
import { boxOf, groupOf, meshOf, metal, rod } from "./shapes";


/** How far each group rises when the bot comes apart (mm). */
const RISE = { nodding: { body: 52, neck: 72, head: 94 }, still: { body: 56, neck: 0, head: 0 } };
const FORWARD = 44;
/** How far the glass goes on behind the edge of the window (mm), so that no plastic shows between the two. */
const GLASS = 2;

type V = [number, number, number];
const turn = ([x, y, z]: readonly number[]): V => [x, z, -y];
const centre = (p: Placement): V => turn([0, 1, 2].map((k) => (p.box.min[k] + p.box.max[k]) / 2));
const size = (p: Placement): V => [0, 1, 2].map((k) => p.box.max[k] - p.box.min[k]) as V;

/** Any design's bot. The landing page's three come packed from a file, everyone else's straight from the CAD. */
export type RobotData = {
  /** Another id is another bot. */
  id: string;
  styleId: StyleId;
  pivotZ: number;
  placements: Placement[];
  pins: PinAssignment[];
  pieces: Partial<Record<PieceName, PackedPiece | PieceMesh>>;
};
/** The landing page's bodies all have a button hole; a body made for a design has one only for its button. */
export const fromFile = (d: LandingMesh): RobotData & { holed: true } => ({ ...d, id: d.styleId, holed: true });

function geometryOf(piece: PackedPiece | PieceMesh): THREE.BufferGeometry {
  // A copy: the design's own pieces are also what gets printed.
  const { positions, normals, index } = "p" in piece ? unpackPiece(piece) : { positions: piece.positions.slice(), normals: piece.normals.slice(), index: null };
  for (const a of [positions, normals])
    for (let i = 0; i < a.length; i += 3) {
      const y = a[i + 1];
      a[i + 1] = a[i + 2];
      a[i + 2] = -y;
    }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.BufferAttribute(positions, 3));
  g.setAttribute("normal", new THREE.BufferAttribute(normals, 3));
  if (index) g.setIndex(new THREE.BufferAttribute(index, 1));
  return g;
}

export type Look = { shell: THREE.Material; sketch: THREE.ShaderMaterial; face: THREE.Material; /** The bot cut open: its plastic, and the faces of the cut. */ section: THREE.Material; slice: THREE.Material };

/** The parts you buy, drawn to size in their own box. Width X, height Y, depth Z. */
function partModel(p: Placement): THREE.Object3D | null {
  const [w, d, h] = size(p);
  const steel = metal("#c9ccd1", 0.28, 1);
  const gold = metal("#d9a441", 0.35, 1);
  const black = metal("#15161a", 0.45);
  const cream = metal("#fbf5ea", 0.42);
  switch (p.partId) {
    case "esp32s3-devkitc1": {
      const y = -h / 2 + 9;
      const pins = new THREE.InstancedMesh(boxOf(0.7, 8, 0.7), gold, 44);
      const at = new THREE.Matrix4();
      for (let i = 0; i < 44; i++) pins.setMatrixAt(i, at.makeTranslation(i % 2 ? w / 2 - 1.4 : -w / 2 + 1.4, y - 4, -28 + Math.floor(i / 2) * 2.54));
      return groupOf(
        meshOf(boxOf(w, 1.6, d), metal("#12261f"), 0, y, 0),
        meshOf(boxOf(18, 3.2, 19), steel, 0, y + 2.2, d / 2 - 13),
        meshOf(boxOf(9, 3.4, 7.4), steel, -6, y + 2.3, -d / 2 + 3),
        meshOf(boxOf(9, 3.4, 7.4), steel, 6, y + 2.3, -d / 2 + 3),
        meshOf(boxOf(7, 1.2, 7), black, 0, y + 1.4, -4),
        meshOf(boxOf(2.5, 2.4, 56), black, -w / 2 + 1.4, y - 1.8, 2),
        meshOf(boxOf(2.5, 2.4, 56), black, w / 2 - 1.4, y - 1.8, 2),
        pins,
      );
    }
    case "esp32s3-waveshare": {
      // Its parts side down and its pins up, the USB port at the back.
      const y = -h / 2 + BOARD.parts + BOARD.pcb / 2;
      const pins = new THREE.InstancedMesh(boxOf(0.7, BOARD.pins, 0.7), gold, 2 * BOARD.count);
      const at = new THREE.Matrix4();
      for (let i = 0; i < 2 * BOARD.count; i++) pins.setMatrixAt(i, at.makeTranslation(i % 2 ? BOARD.row : -BOARD.row, h / 2 - BOARD.pins / 2, -d / 2 + BOARD.first + Math.floor(i / 2) * BOARD.pitch));
      const middle = -d / 2 + BOARD.first + ((BOARD.count - 1) / 2) * BOARD.pitch;
      return groupOf(
        meshOf(boxOf(w, BOARD.pcb, d), metal("#14181d"), 0, y, 0),
        meshOf(boxOf(18, 2.7, 19), steel, 0, y - 2.1, d / 2 - 12),
        meshOf(boxOf(9, 2.7, 7.4), steel, 0, y - 2.1, -d / 2 + 3),
        ...[-1, 1].map((k) => meshOf(boxOf(2.5, 2.5, BOARD.count * BOARD.pitch), black, k * BOARD.row, y + 2, middle)),
        pins,
      );
    }
    case "button-adafruit-4431": {
      // Without its cap: that one moves when it is pressed.
      const y = -h / 2 + BUTTON.pcb / 2;
      return groupOf(meshOf(boxOf(w, BUTTON.pcb, d), black, 0, y, 0), meshOf(boxOf(12, 5, 12), metal("#22252b"), 0, y + 3.2, d / 2 - BUTTON.front), meshOf(boxOf(8, 4.6, 6), cream, 0, y + 3, -d / 2 + 3.5));
    }
    case "button-tact-12mm":
      return groupOf(meshOf(boxOf(w, h * 0.5, d), black, 0, -h * 0.2, 0), meshOf(boxOf(w - 1, 0.6, d - 1), steel, 0, h * 0.07, 0));
    case "servo-sg90": {
      const blue = new THREE.MeshPhysicalMaterial({ color: "#1c62c9", roughness: 0.25, clearcoat: 0.5 });
      const horn = meshOf(rod(5.8, 4), blue, w / 2 - 2, 0, -d / 2 + 11);
      const shaft = meshOf(rod(2.4, 4), cream, w / 2 + 1, 0, -d / 2 + 11);
      horn.rotation.z = shaft.rotation.z = Math.PI / 2;
      return groupOf(meshOf(boxOf(w - 4, h, d - 9.4), blue, -2, 0, 0), meshOf(boxOf(2.4, h, d), blue, w / 2 - 7, 0, 0), meshOf(boxOf(8, h + 0.2, d - 9.2), metal("#f1efe9", 0.6), -5, 0, 0), horn, shaft);
    }
    case "buzzer-ps1240":
    case "buzzer-passive-12mm": {
      const can = meshOf(rod(h / 2, w), black);
      const hole = meshOf(rod(1.3, 0.3), metal("#000000"), w / 2 + 0.1);
      can.rotation.z = hole.rotation.z = Math.PI / 2;
      return groupOf(can, hole);
    }
    case "usbc-power-in":
      return groupOf(meshOf(boxOf(w, 1.6, d), metal("#1c2b52"), 0, -h / 2 + 1, 0), meshOf(boxOf(9, 3.4, 7.4), steel, 0, -h / 2 + 3.4, -d / 2 + 3.7), meshOf(boxOf(12, 8, 7), metal("#2f7f5b", 0.6), 0, -h / 2 + 5.6, d / 2 - 4));
    case "power-hub":
      return groupOf(
        meshOf(boxOf(w, 1.6, d), metal("#22252b"), 0, -h / 2 + 1, 0),
        ...[-1, 0, 1].map((k) => meshOf(boxOf(w - 6, 6, 5), [metal("#23262c"), metal("#ee8233"), metal("#dd3a2a")][k + 1], 0, -h / 2 + 4.6, (k * d) / 4)),
      );
    case "amp-max98357a":
      return flatBoard([w, h, d], "#1d3f8f", metal("#2f7f5b", 0.6));
    case "mic-inmp441":
      return flatBoard([w, h, d], "#4b2f7a", steel);
    case "speaker-28mm": {
      // Round, facing along its shortest side.
      const r = Math.max(w, h, d) / 2;
      const thin = Math.min(w, h, d);
      const o = groupOf(meshOf(rod(r, thin * 0.5), steel, 0, -thin * 0.2, 0), meshOf(rod(r * 0.86, thin * 0.3), black, 0, thin * 0.2, 0), meshOf(rod(r * 0.34, thin * 0.2), metal("#2c2d33", 0.3), 0, thin * 0.4, 0));
      if (thin === w) o.rotation.z = -Math.PI / 2;
      else if (thin === d) o.rotation.x = Math.PI / 2;
      return groupOf(o);
    }
    default:
      return null;
  }
}

/** A small board lying across its shortest side, with one thing on it that tells it apart. */
function flatBoard(box: V, hex: string, block: THREE.Material): THREE.Object3D {
  const thin = box.indexOf(Math.min(...box));
  const part = (thick: number, k: number): V => box.map((v, i) => (i === thin ? thick : v * k)) as V;
  const at = (v: number): V => [0, 1, 2].map((i) => (i === thin ? v : 0)) as V;
  return groupOf(meshOf(boxOf(...part(1.6, 1)), metal(hex), 0, 0, 0), meshOf(boxOf(...part(3, 0.42)), block, ...at(2)), meshOf(boxOf(...part(2, 0.2)), metal("#15161a", 0.45), ...at(-1.6)));
}

export type Robot = ReturnType<typeof buildRobot>;

export function buildRobot(data: RobotData & { holed?: boolean }, look: Look) {
  const style: StyleId = data.styleId;
  const nods = !!data.pieces.head;
  const rise = nods ? RISE.nodding : RISE.still;
  const screen = data.placements.find((p) => isScreen(p.partId));
  const button = data.placements.find((p) => isButton(p.partId));

  const root = new THREE.Group();
  const body = new THREE.Group();
  const pivot = new THREE.Group();
  const neck = new THREE.Group();
  const head = new THREE.Group();
  const front = new THREE.Group();
  const inside = new THREE.Group();
  /** What is fixed in the head goes where the head goes. */
  const inHead = new THREE.Group();
  const back = new THREE.Group();
  /** The hinge's pin: inside the neck, so it is only shown while it goes in. */
  const pin = new THREE.Group();
  root.add(body, pivot, inside, pin);
  body.add(back);
  pivot.position.y = data.pivotZ;
  neck.position.y = head.position.y = -data.pivotZ;
  pivot.add(neck, head);
  head.add(inHead);
  const top = nods ? head : body;
  top.add(front);

  const black = new THREE.MeshPhysicalMaterial({ color: "#121316", roughness: 0.42, clearcoat: 0.25, side: THREE.DoubleSide, shadowSide: THREE.BackSide });
  const holder: Record<HeroPieceName, THREE.Group> = { body, back, head, neck, frame: front };
  const shells: THREE.Mesh[] = [];
  const box = new THREE.Box3();
  for (const [name, piece] of Object.entries(data.pieces) as [PieceName, PackedPiece][]) {
    if (name === "pin") {
      pin.add(meshOf(geometryOf(piece), look.slice));
      continue;
    }
    if (!isHeroPiece(name)) continue; // inside: never seen
    const m = meshOf(geometryOf(piece), name === "frame" ? black : look.shell);
    holder[name].add(m);
    shells.push(m);
    box.expandByObject(m);
  }
  root.updateMatrixWorld(true);
  box.makeEmpty();
  for (const m of shells) box.expandByObject(m);

  // The screen: its board, the glass over it, and what it shows, exactly where the picture area is.
  const glow = new THREE.PointLight("#8df5c0", 0, 420, 1.6);
  const panel = new THREE.Group();
  /** The screen itself, without the printed frame round it. */
  const display = new THREE.Group();
  front.add(display, glow);
  display.add(panel);
  let screenAt: V = [0, box.max.y * 0.7, box.max.z];
  if (screen) {
    const [sx, sy, sz] = centre(screen);
    // The glass sits right behind the frame, so no plastic shows between the two.
    const frame = new THREE.Box3().setFromObject(data.pieces.frame ? front : root);
    const glassZ = data.pieces.frame ? frame.min.z - 0.1 : sz + 3;
    const seen = visibleArea(getPart(screen.partId));
    const [bw, , bh] = size(screen);
    const glass = new THREE.MeshPhysicalMaterial({ color: "#0a0d10", roughness: 0.16, clearcoat: 1, clearcoatRoughness: 0.05, envMapIntensity: 1.25 });
    const picture = meshOf(new THREE.PlaneGeometry(seen.w, seen.h), look.face, sx + seen.offX, sy + seen.offY, glassZ + 0.05, false);
    picture.renderOrder = 3;
    panel.add(meshOf(boxOf(bw - 0.8, bh - 0.8, 1.6), metal(screen.partId === "ips-2.4-ili9341" ? "#1f3f78" : "#7c1f22"), sx, sy, sz - 1.4), meshOf(boxOf(Math.min(bw - 0.8, seen.w + 12), Math.min(bh - 1.2, seen.h + 6), 3), metal("#22252a", 0.4), sx, sy, sz + 0.5));
    glow.position.set(sx, sy - 48, glassZ + 46);
    display.add(meshOf(boxOf(seen.w + 2 * GLASS, seen.h + 2 * GLASS, 0.6), glass, sx + seen.offX, sy + seen.offY, glassZ - 0.3), picture);
    screenAt = [sx, sy, glassZ];
  }

  // The button pokes through its own hole. Where a hole has no button, it is closed.
  let capAt: V = [0, box.max.y, 0];
  let cap: THREE.Group | null = null;
  let plug: THREE.Mesh | null = null;
  if (button) {
    const [bx, by, middle] = centre(button);
    // On its own small board the cap is nearer the front edge.
    const bz = button.partId === "button-adafruit-4431" ? middle + size(button)[1] / 2 - BUTTON.front : middle;
    const roof = by + size(button)[2] / 2 + 2;
    capAt = [bx, roof + 2, bz];
    const on = button.piece === "head" ? head : body;
    on.add((cap = groupOf(meshOf(rod(5.9, 7), metal("#fbf5ea", 0.42), bx, roof - 0.4, bz))));
    if (data.holed) on.add((plug = meshOf(rod(6.3, 1.9), look.shell, bx, roof - 0.96, bz)));
  }

  const parts = new Map<PartId, THREE.Object3D>();
  for (const p of data.placements) {
    const m = partModel(p);
    if (!m) continue;
    m.position.set(...centre(p));
    m.userData.home = m.position.clone();
    (nods && p.piece === "head" ? inHead : inside).add(m);
    parts.set(p.partId, m);
  }

  /** What each part is made of here, to light up the one in hand. */
  const lit = new Map<PartId, THREE.MeshStandardMaterial[]>();
  const made = (o: THREE.Object3D) => {
    const all = new Set<THREE.MeshStandardMaterial>();
    o.traverse((m) => m instanceof THREE.Mesh && m.material instanceof THREE.MeshStandardMaterial && all.add(m.material));
    return [...all];
  };
  for (const [id, o] of parts) lit.set(id, made(o));
  if (screen) lit.set(screen.partId, made(panel));

  const sketches = [...shells, ...(plug ? [plug] : [])].map((o) => {
    const g = new THREE.Mesh(o.geometry, look.sketch);
    g.renderOrder = 4;
    o.add(g);
    return g;
  });

  const wires = new THREE.Group();
  root.add(wires);
  // The screen's own wires, from its pins to the board and the power board.
  const ends = wireEnds(data.pins, data.placements).filter((e) => e.partId === screen?.partId);
  let drawn = "";
  const drawWires = (count: number, headUp: number, out: number) => {
    const key = `${count} ${headUp.toFixed(1)} ${out.toFixed(1)}`;
    if (key === drawn) return;
    drawn = key;
    for (const c of wires.children as THREE.Mesh[]) {
      c.geometry.dispose();
      (c.material as THREE.Material).dispose();
    }
    wires.clear();
    if (!screen) return;
    const [sx, sy, sz] = centre(screen);
    ends.slice(0, count).forEach((e, i) => {
      const a = new THREE.Vector3(sx - 33.7, sy + (i - 3.5) * 2.54 + headUp, sz - 2.4 + out);
      const b = new THREE.Vector3(...turn(e.to));
      const side = -box.max.x - 4 - i * 2.6;
      const curve = new THREE.CatmullRomCurve3([a, new THREE.Vector3(a.x - 16, a.y - 5, a.z - 4), new THREE.Vector3(side, (a.y + b.y) / 2 + i * 3 - 8, (a.z + b.z) / 2 + 6), new THREE.Vector3(b.x - 20, b.y - 5, b.z + 2), b]);
      wires.add(meshOf(new THREE.TubeGeometry(curve, 48, 0.95, 10), metal(WIRE_HEX[e.color] ?? "#888888")));
    });
  };

  return { id: data.id, style, nods, root, holder, shells, opened: null as Opened | null, back, pin, display, lit, screenId: screen?.partId ?? null, body, neck, head, pivot, front, inside, inHead, parts, panel, cap, plug, sketches, wires, glow, rise, forward: FORWARD, pivotY: data.pivotZ, top: Math.ceil(box.max.y), box, drawWires, capAt, screenAt };
}

/** One wire inside the bot. `key`: its part and that part's pin. */
type Strand = { key: string; partId: PartId; mesh: THREE.Group; plastic: THREE.MeshStandardMaterial[] };
export type Opened = { cutX: number; pieces: THREE.Mesh[]; strands: Strand[] };

function closeRobot(r: Robot): void {
  for (const o of [...r.opened!.pieces, ...r.opened!.strands.map((x) => x.mesh)]) {
    o.removeFromParent();
    o.traverse((m) => m instanceof THREE.Mesh && m.geometry.dispose());
  }
  for (const x of r.opened!.strands) for (const m of x.plastic) m.dispose();
  r.opened = null;
}

/** Adds the bot cut open, with the wires where the planner put them. Hidden until the stage opens it. */
export function openRobot(r: Robot, data: InsideMesh, look: Look): Opened {
  if (r.opened) closeRobot(r);
  const pieces: THREE.Mesh[] = [];
  for (const [name, piece] of Object.entries(data.pieces) as [PieceName, PackedPiece][]) {
    const g = geometryOf(piece);
    // The faces of the cut are drawn in a lighter tone, so the walls read as solid.
    const at = g.getAttribute("position");
    const all = Array.from(g.index!.array);
    const cut: number[] = [];
    const rest: number[] = [];
    for (let i = 0; i < all.length; i += 3) {
      const t = all.slice(i, i + 3);
      (t.every((v) => Math.abs(at.getX(v) - data.cutX) < 0.03) ? cut : rest).push(...t);
    }
    g.setIndex([...rest, ...cut]);
    g.addGroup(0, rest.length, 0);
    g.addGroup(rest.length, cut.length, 1);
    const m = new THREE.Mesh(g, [look.section, look.slice]);
    m.castShadow = m.receiveShadow = true;
    // The clamps and the button's holder are screwed to the body or its back.
    (isHeroPiece(name) ? r.holder[name] : name === "board-clamp" ? r.holder.back : r.body).add(m);
    pieces.push(m);
  }
  const up = new THREE.Vector3(0, 0, 1);
  const strands = data.routes.map((w): Strand => {
    const color = metal(WIRE_HEX[w.color] ?? "#888888", 0.55);
    const black = metal("#1a1b1f", 0.6);
    const p = w.path.map((q) => new THREE.Vector3(...turn(q)));
    const mesh = new THREE.Group();
    const plug = (a: THREE.Vector3, b: THREE.Vector3) => {
      const o = meshOf(boxOf(2.5, 2.5, a.distanceTo(b)), black);
      o.position.copy(a).add(b).multiplyScalar(0.5);
      o.quaternion.setFromUnitVectors(up, b.clone().sub(a).normalize());
      mesh.add(o);
    };
    // A header pin has a plug on it: the first or last stretch, as long as a plug.
    if (Math.abs(p[0].distanceTo(p[1]) - DUPONT) < 0.3) plug(p.shift()!, p[0]);
    if (Math.abs(p[p.length - 1].distanceTo(p[p.length - 2]) - DUPONT) < 0.3) plug(p.pop()!, p[p.length - 1]);
    mesh.add(meshOf(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(p, false, "centripetal"), Math.min(160, p.length * 5), 0.75, 8), color));
    r.inside.add(mesh);
    return { key: `${w.partId}-${w.partPin}`, partId: w.partId, mesh, plastic: [color, black] };
  });
  return (r.opened = { cutX: data.cutX, pieces, strands });
}

/** Frees the graphics memory of a bot that is no longer shown. Shared materials stay. */
export function dropRobot(r: Robot, keep: Look): void {
  const kept = new Set<THREE.Material>([keep.shell, keep.sketch, keep.face, keep.section, keep.slice]);
  r.root.traverse((o) => {
    if (!(o instanceof THREE.Mesh)) return;
    o.geometry.dispose();
    for (const m of [o.material].flat() as THREE.Material[]) if (!kept.has(m)) m.dispose();
  });
}
