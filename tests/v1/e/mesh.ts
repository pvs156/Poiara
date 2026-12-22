/** Measuring triangle lists (x, y, z, … nine numbers a triangle) and designs to build, for stream E's tests. */
import { createRequire } from "node:module";
import { initCad } from "@/geometry/build";
import { requiredNeckGap } from "@/geometry/checks";
import { STYLES } from "@/geometry/styles";
import type { FeatureId, StyleId } from "@/model/ids";
import type { ProjectDoc } from "@/model/project";
import { designWith } from "../_kit/docs";

const require = createRequire(import.meta.url);
export const loadCad = async () => initCad((await import("replicad-opencascadejs")).default, require.resolve("replicad-opencascadejs/wasm"));

export const EVERYTHING: FeatureId[] = ["clock", "reminders", "face", "alarm-sound", "dismiss-button", "nod"];
export const bot = (styleId: StyleId, features: FeatureId[] = EVERYTHING): ProjectDoc => designWith(features, styleId);
/** The same bot with its sizes grown evenly, the neck gap raised so the head still clears the body. */
export function grown(doc: ProjectDoc, s: number): ProjectDoc {
  const { styleId, params: p } = doc.shell;
  const params = { ...p, width: p.width * s, depth: p.depth * s, height: p.height * s, headHeight: p.headHeight * s };
  if (STYLES[styleId].nods) params.neckGap = Math.max(p.neckGap, Math.ceil(requiredNeckGap(styleId, params)));
  return { ...doc, shell: { styleId, params } };
}

const key = (p: ArrayLike<number>, i: number) => `${p[i]},${p[i + 1]},${p[i + 2]}`;

/**
 * Edges not shared by exactly two triangles that run it in opposite directions, and triangles with a repeated corner.
 * Every triangle's three edges, sorted, must be the same list as those edges reversed, with none twice. (Typed arrays,
 * because a Pod's body has over a million triangles.)
 */
export function meshFaults(p: ArrayLike<number>): { openEdges: number; collapsed: number } {
  const ids = new Map<string, number>();
  const id = (i: number) => {
    const k = key(p, i);
    let n = ids.get(k);
    if (n === undefined) ids.set(k, (n = ids.size));
    return n;
  };
  const corners = Uint32Array.from({ length: p.length / 3 }, (_, i) => id(i * 3));
  const N = ids.size + 1;
  const there = new Float64Array(corners.length), back = new Float64Array(corners.length);
  let collapsed = 0;
  for (let t = 0; t < corners.length; t += 3) {
    const v = [corners[t], corners[t + 1], corners[t + 2]];
    if (v[0] === v[1] || v[1] === v[2] || v[0] === v[2]) collapsed++;
    for (let k = 0; k < 3; k++) {
      there[t + k] = v[k] * N + v[(k + 1) % 3];
      back[t + k] = v[(k + 1) % 3] * N + v[k];
    }
  }
  there.sort();
  back.sort();
  let openEdges = 0;
  for (let i = 0; i < there.length; i++) if (there[i] !== back[i] || there[i] === there[i - 1]) openEdges++;
  return { openEdges, collapsed };
}

/** How many separate solids a mesh holds (triangles joined through shared corners). */
export function solidCount(p: ArrayLike<number>): number {
  const parent = new Map<string, string>();
  const find = (a: string): string => {
    let r = a;
    while (parent.get(r) !== r) r = parent.get(r)!;
    while (parent.get(a) !== r) {
      const next = parent.get(a)!;
      parent.set(a, r);
      a = next;
    }
    return r;
  };
  for (let i = 0; i < p.length; i += 9) {
    const v = [key(p, i), key(p, i + 3), key(p, i + 6)];
    for (const x of v) if (!parent.has(x)) parent.set(x, x);
    parent.set(find(v[0]), find(v[1]));
    parent.set(find(v[1]), find(v[2]));
  }
  return new Set([...parent.keys()].map(find)).size;
}

/** The volume a closed mesh encloses (mm³): positive when its triangles face outward. */
export function enclosed(p: ArrayLike<number>): number {
  let v = 0;
  for (let i = 0; i < p.length; i += 9)
    v += p[i] * (p[i + 4] * p[i + 8] - p[i + 5] * p[i + 7]) - p[i + 1] * (p[i + 3] * p[i + 8] - p[i + 5] * p[i + 6]) + p[i + 2] * (p[i + 3] * p[i + 7] - p[i + 4] * p[i + 6]);
  return v / 6;
}

export function boundsOf(p: ArrayLike<number>): { min: number[]; max: number[] } {
  const min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < p.length; i++) {
    min[i % 3] = Math.min(min[i % 3], p[i]);
    max[i % 3] = Math.max(max[i % 3], p[i]);
  }
  return { min, max };
}

/** The area lying flat on the bed (mm²). */
export function areaOnBed(p: ArrayLike<number>): number {
  let a = 0;
  for (let i = 0; i < p.length; i += 9) {
    if (Math.max(p[i + 2], p[i + 5], p[i + 8]) > 0.001) continue;
    a += Math.abs((p[i + 3] - p[i]) * (p[i + 7] - p[i + 1]) - (p[i + 6] - p[i]) * (p[i + 4] - p[i + 1])) / 2;
  }
  return a;
}

/** A closed box as triangles, facing outward. */
export function boxMesh(min: [number, number, number], max: [number, number, number]): Float32Array {
  const c = (i: number) => [i & 1 ? max[0] : min[0], i & 2 ? max[1] : min[1], i & 4 ? max[2] : min[2]];
  const quads = [[0, 2, 3, 1], [4, 5, 7, 6], [0, 1, 5, 4], [2, 6, 7, 3], [0, 4, 6, 2], [1, 3, 7, 5]];
  return new Float32Array(quads.flatMap(([a, b, d, e]) => [a, b, d, a, d, e].flatMap(c)));
}
