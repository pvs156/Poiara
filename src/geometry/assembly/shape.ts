/**
 * Solids for the assembly check: closed triangle meshes (a printed piece, or a bought part put together from boxes and
 * cylinders), and where straight lines go through them. Pure: no CAD, no three.js. Millimetres, CAD axes (front −Y, up +Z).
 */
import type { AABB, Vec3 } from "../types";

export type Axis = 0 | 1 | 2;
/** Three corners after each other, no index: one closed surface. */
export type Shell = ArrayLike<number>;
/** One solid thing: the space inside any of its shells. */
export type Thing = { id: string; name: string; kind: "piece" | "part" | "plug"; shells: Shell[] };

export const boxShell = ({ min: a, max: b }: AABB): Shell => {
  const c = (i: number): Vec3 => [i & 1 ? b[0] : a[0], i & 2 ? b[1] : a[1], i & 4 ? b[2] : a[2]];
  return [[0, 2, 1], [1, 2, 3], [4, 5, 6], [5, 7, 6], [0, 1, 4], [1, 5, 4], [2, 6, 3], [3, 6, 7], [0, 4, 2], [2, 4, 6], [1, 3, 5], [3, 7, 5]].flatMap((t) => t.flatMap(c));
};

/** A cylinder along `axis` from `from` to `to`; `at` is its centre on the other two axes, in order. Its flats lie outside the circle. */
export function rodShell(axis: Axis, at: [number, number], r: number, from: number, to: number, n = 24): Shell {
  const out: number[] = [];
  const R = r / Math.cos(Math.PI / n);
  const put = (u: number, v: number, w: number) => {
    const p: number[] = [u, v];
    p.splice(axis, 0, w);
    out.push(...p);
  };
  const [lo, hi] = [Math.min(from, to), Math.max(from, to)];
  const pt = (i: number): [number, number] => [at[0] + R * Math.cos((2 * Math.PI * (i + 0.5)) / n), at[1] + R * Math.sin((2 * Math.PI * (i + 0.5)) / n)];
  for (let i = 0; i < n; i++) {
    const [p, q] = [pt(i), pt(i + 1)];
    put(...p, lo); put(...q, lo); put(...q, hi);
    put(...p, lo); put(...q, hi); put(...p, hi);
    put(at[0], at[1], lo); put(...q, lo); put(...p, lo);
    put(at[0], at[1], hi); put(...p, hi); put(...q, hi);
  }
  return out;
}

export const box = (min: Vec3, max: Vec3): Shell => boxShell({ min, max });

const others = (axis: Axis): [Axis, Axis] => (axis === 0 ? [1, 2] : axis === 1 ? [0, 2] : [0, 1]);

/** Sorted stretches of a line that are inside, flat: in, out, in, out. */
export type Spans = number[];

function merge(s: Spans): Spans {
  if (s.length <= 2) return s;
  const pairs: [number, number][] = [];
  for (let i = 0; i + 1 < s.length; i += 2) pairs.push([s[i], s[i + 1]]);
  pairs.sort((a, b) => a[0] - b[0]);
  const out: Spans = [];
  for (const [a, b] of pairs) {
    if (out.length && a <= out[out.length - 1] + 1e-6) out[out.length - 1] = Math.max(out[out.length - 1], b);
    else out.push(a, b);
  }
  return out;
}

/** The distance between the lines of the lattice (mm), and how far off round numbers they lie, so none runs along a face. */
export const PITCH = 0.6;
const PHASE = [0.2137, 0.3871];
const KEY = 4096;

/**
 * Where the lattice's lines along `axis` are inside the thing, once it is moved sideways by `off`. One entry per line that
 * meets it. The lines are 0.6 mm apart; along a line the result is exact.
 */
export function latticeSpans(thing: Thing, axis: Axis, off: [number, number]): Map<number, Spans> {
  const [ku, kv] = others(axis);
  const all = new Map<number, Spans>();
  for (const p of thing.shells) {
    const hits = new Map<number, number[]>();
    for (let i = 0; i < p.length; i += 9) {
      const au = p[i + ku] + off[0], av = p[i + kv] + off[1], aw = p[i + axis];
      const bu = p[i + 3 + ku] + off[0], bv = p[i + 3 + kv] + off[1], bw = p[i + 3 + axis];
      const cu = p[i + 6 + ku] + off[0], cv = p[i + 6 + kv] + off[1], cw = p[i + 6 + axis];
      const area = (bu - au) * (cv - av) - (cu - au) * (bv - av);
      if (Math.abs(area) < 1e-9) continue;
      const u0 = Math.ceil((Math.min(au, bu, cu) - PHASE[0]) / PITCH), u1 = Math.floor((Math.max(au, bu, cu) - PHASE[0]) / PITCH);
      const v0 = Math.ceil((Math.min(av, bv, cv) - PHASE[1]) / PITCH), v1 = Math.floor((Math.max(av, bv, cv) - PHASE[1]) / PITCH);
      for (let iv = v0; iv <= v1; iv++)
        for (let iu = u0; iu <= u1; iu++) {
          const u = iu * PITCH + PHASE[0], v = iv * PITCH + PHASE[1];
          const a = ((bu - u) * (cv - v) - (cu - u) * (bv - v)) / area;
          const b = ((cu - u) * (av - v) - (au - u) * (cv - v)) / area;
          if (a < 0 || b < 0 || a + b > 1) continue;
          const k = iu + KEY / 2 + KEY * (iv + KEY / 2);
          const w = a * aw + b * bw + (1 - a - b) * cw;
          const h = hits.get(k);
          if (h) h.push(w);
          else hits.set(k, [w]);
        }
    }
    for (const [k, h] of hits) {
      if (h.length % 2) continue; // the line grazes an edge: its neighbours tell
      h.sort((x, y) => x - y);
      const had = all.get(k);
      if (had) had.push(...h);
      else all.set(k, h);
    }
  }
  if (thing.shells.length > 1) for (const [k, s] of all) all.set(k, merge(s));
  return all;
}

/** The point on `axis`' lattice that a key and a height stand for. */
export function latticePoint(axis: Axis, key: number, w: number): Vec3 {
  const p = [((key % KEY) - KEY / 2) * PITCH + PHASE[0], (Math.floor(key / KEY) - KEY / 2) * PITCH + PHASE[1]];
  p.splice(axis, 0, w);
  return p as Vec3;
}

/** Where one line along `axis` through `at` (its other two coordinates) is inside the thing. Exact. */
export function lineSpans(thing: Thing, axis: Axis, at: [number, number]): Spans {
  const [ku, kv] = others(axis);
  // A hair to the side, so the line never runs through a corner of the mesh.
  const u = at[0] + 1.7e-4, v = at[1] + 2.3e-4;
  const all: Spans = [];
  for (const p of thing.shells) {
    const h: number[] = [];
    for (let i = 0; i < p.length; i += 9) {
      const au = p[i + ku], av = p[i + kv], bu = p[i + 3 + ku], bv = p[i + 3 + kv], cu = p[i + 6 + ku], cv = p[i + 6 + kv];
      if ((au < u && bu < u && cu < u) || (au > u && bu > u && cu > u) || (av < v && bv < v && cv < v) || (av > v && bv > v && cv > v)) continue;
      const area = (bu - au) * (cv - av) - (cu - au) * (bv - av);
      if (Math.abs(area) < 1e-9) continue;
      const a = ((bu - u) * (cv - v) - (cu - u) * (bv - v)) / area;
      const b = ((cu - u) * (av - v) - (au - u) * (cv - v)) / area;
      if (a < 0 || b < 0 || a + b > 1) continue;
      h.push(a * p[i + axis] + b * p[i + 3 + axis] + (1 - a - b) * p[i + 6 + axis]);
    }
    h.sort((x, y) => x - y);
    if (h.length % 2 === 0) all.push(...h);
  }
  return merge(all);
}

/** Is this point inside the thing? */
export function inside(thing: Thing, p: Vec3): boolean {
  const s = lineSpans(thing, 2, [p[0], p[1]]);
  for (let i = 0; i + 1 < s.length; i += 2) if (p[2] > s[i] && p[2] < s[i + 1]) return true;
  return false;
}
