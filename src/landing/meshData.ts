import { newProject, type ProjectDoc, type ShellParams, type PinAssignment } from "@/model/project";
import { selectParts } from "@/derive/selectParts";
import { assignPins } from "@/derive/assignPins";
import { STYLES, allowedFeatures } from "@/geometry/styles";
import type { FeatureId, PieceName, StyleId } from "@/model/ids";
import type { Placement } from "@/geometry/types";
import type { Route } from "@/geometry/wiring";

/** The desk bot the hero shows. */
export const HERO_FEATURES: FeatureId[] = ["clock", "reminders", "face", "alarm-sound", "dismiss-button", "nod"];

export const HERO_PARAMS: ShellParams = { ...STYLES["rounded-cube"].defaults, color: "#e9603f" };

export function heroProject(styleId: StyleId): ProjectDoc {
  const p = newProject("a little robot that tells the time, reminds me of things and nods at me");
  const features = allowedFeatures(styleId, HERO_FEATURES);
  p.features = features.map((id) => ({ id, enabled: true }));
  p.parts = selectParts(features, styleId);
  p.pins = assignPins(p.parts);
  p.shell = { styleId, params: { ...STYLES[styleId].defaults, color: HERO_PARAMS.color } };
  return p;
}

export type HeroPieceName = "body" | "head" | "neck" | "back" | "frame";
/** Every piece a hero mesh can have. */
export const HERO_PIECES: HeroPieceName[] = ["body", "head", "neck", "back", "frame"];
export const isHeroPiece = (name: string): name is HeroPieceName => (HERO_PIECES as string[]).includes(name);
/** The pieces this body's hero mesh has (the hinge pin is too small to show). */
export function heroPieces(styleId: StyleId): HeroPieceName[] {
  return HERO_PIECES.filter((n) => STYLES[styleId].pieces.includes(n));
}

/**
 * One piece, small enough for a web page: corners in 1/100 mm, normals in 1/127, and the corners of each triangle.
 * Base64 of an Int16Array, an Int8Array and a Uint16Array.
 */
export type PackedPiece = { p: string; n: string; i: string };
export type LandingMesh = {
  styleId: StyleId;
  params: ShellParams;
  pivotZ: number;
  pieces: Partial<Record<HeroPieceName, PackedPiece>>;
  placements: Placement[];
  pins: PinAssignment[];
  hash: string;
};

/** The bot cut open (public/landing/<style>-inside.json): what is left of each piece, and every wire. */
export type InsideMesh = { styleId: StyleId; cutX: number; pieces: Partial<Record<PieceName, PackedPiece>>; routes: Route[] };

const PER_MM = 100;
/** The furthest corner an Int16 can hold (mm). Beyond it a corner would wrap round to the other side. */
export const REACH = 32767 / PER_MM;

const toB64 = (a: Int16Array | Int8Array | Uint16Array): string => {
  const bytes = new Uint8Array(a.buffer, a.byteOffset, a.byteLength);
  if (typeof Buffer !== "undefined") return Buffer.from(bytes).toString("base64");
  let s = "";
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s);
};
const fromB64 = (b64: string): ArrayBuffer => Uint8Array.from(atob(b64), (c) => c.charCodeAt(0)).buffer;

export function packPiece(vertices: number[], normals: number[], triangles: number[]): PackedPiece {
  if (vertices.length / 3 > 65535) throw new Error("too many corners for a landing mesh");
  if (vertices.some((v) => Math.abs(v) > REACH)) throw new Error(`a landing mesh reaches past ${REACH} mm`);
  return {
    p: toB64(Int16Array.from(vertices, (v) => Math.round(v * PER_MM))),
    n: toB64(Int8Array.from(normals, (v) => Math.round(Math.max(-1, Math.min(1, v)) * 127))),
    i: toB64(Uint16Array.from(triangles)),
  };
}

/** Back to millimetres: corners, normals and triangles. */
export function unpackPiece({ p, n, i }: PackedPiece): { positions: Float32Array; normals: Float32Array; index: Uint16Array } {
  return {
    positions: Float32Array.from(new Int16Array(fromB64(p)), (v) => v / PER_MM),
    normals: Float32Array.from(new Int8Array(fromB64(n)), (v) => v / 127),
    index: new Uint16Array(fromB64(i)),
  };
}
