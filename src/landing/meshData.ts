import { newProject, type ProjectDoc, type ShellParams, type PinAssignment } from "@/model/project";
import { selectParts } from "@/derive/selectParts";
import { assignPins } from "@/derive/assignPins";
import { STYLES } from "@/geometry/styles";
import type { FeatureId, StyleId } from "@/model/ids";
import type { Placement } from "@/geometry/types";

/** The desk bot the hero shows. */
export const HERO_FEATURES: FeatureId[] = ["clock", "reminders", "face", "alarm-sound", "dismiss-button", "nod"];

/** One shared shell size for every style, so the parts stay still when the body switches. */
export const HERO_PARAMS: ShellParams = { ...STYLES["rounded-cube"].defaults, color: "#e9603f" };

export function heroProject(styleId: StyleId): ProjectDoc {
  const p = newProject("a little robot that tells the time, reminds me of things and nods at me");
  p.features = HERO_FEATURES.map((id) => ({ id, enabled: true }));
  p.parts = selectParts(HERO_FEATURES);
  p.pins = assignPins(p.parts);
  p.shell = { styleId, params: { ...HERO_PARAMS } };
  return p;
}

export type HeroPieceName = "body" | "head" | "neck" | "back";
export const HERO_PIECES: HeroPieceName[] = ["body", "head", "neck", "back"];

export type LandingMesh = {
  styleId: StyleId;
  params: ShellParams;
  pivotZ: number;
  pieces: Record<HeroPieceName, { positions: string; normals: string }>;
  placements: Placement[];
  pins: PinAssignment[];
  firmware: string;
  hash: string;
};

const toB64 = (bytes: Uint8Array) => {
  if (typeof Buffer !== "undefined") return Buffer.from(bytes).toString("base64");
  let s = "";
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s);
};
const fromB64 = (b64: string) => {
  if (typeof Buffer !== "undefined") return new Uint8Array(Buffer.from(b64, "base64"));
  return Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
};

export function encodeF32(a: Float32Array): string {
  return toB64(new Uint8Array(a.buffer, a.byteOffset, a.byteLength));
}

export function decodeF32(s: string): Float32Array {
  const bytes = fromB64(s);
  return new Float32Array(bytes.buffer, bytes.byteOffset, bytes.byteLength / 4);
}
