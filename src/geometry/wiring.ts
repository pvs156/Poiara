/**
 * Plans every wire of a design inside its printed body, and checks it: where each plug goes, the free path from pin to
 * pin, and whether anything is in the way. Nothing here is placed by hand: the only inputs are the printed pieces, where
 * the parts sit and which pin goes where. Pure (no CAD, no three.js), so it runs in the CAD worker and in tests.
 *
 * The space is a grid of 1 mm cells, filled by the pieces and the parts. A path is the cheapest way through free cells:
 * it keeps off the walls and off other wires where it can. Millimetres, CAD axes (front −Y, up +Z).
 */
import { getPart } from "@/catalog/parts";
import type { PinAssignment } from "@/model/project";
import type { PartId, PieceName } from "@/model/ids";
import { DUPONT, NECK, PIN_DEPTH } from "./styles";
import { isKitPlaced, kitSockets, type End } from "./kit/sockets";
import { KIT_BUTTON, KIT_SCREEN } from "./kit/layout";
import type { AABB, Placement, Vec3 } from "./types";

/** The jumper wires in the kit (mm), and what must stay spare so nothing is pulled tight. */
export const WIRE_LENGTH = 200;
export const WIRE_SLACK = 15;
/** A jumper wire with its insulation, and a Dupont housing's side (mm). */
export const WIRE_D = 1.3;
export const PLUG_W = 2.5;
const PITCH = 2.54;
/** Header pins sit this far in from the board's edge. */
export const PIN_INSET = 1.3;

export type Route = { key: string; partId: PartId; partPin: string; boardPin: string; color: string; /** From the part's pin to the other end. */ path: Vec3[]; length: number };
export type WiringIssue = { code: "blocked-plug" | "no-path" | "too-long"; key: string; partId: PartId; message: string };
/** The next length jumper wires are sold in, for a body too big for the usual ones (mm). */
export const LONG_WIRE = 300;
/** The parts with a cable of their own, 20 cm long: no longer one can be bought. */
export const OWN_CABLE: PartId[] = [KIT_SCREEN, KIT_BUTTON];
/** The jumper wires this plan needs (mm), or null when even the long ones, or a part's own cable, are too short. A part with a cable of its own needs none. */
export function wireToBuy(routes: Pick<Route, "length" | "partId">[]): number | null {
  if (routes.some((r) => OWN_CABLE.includes(r.partId) && r.length > WIRE_LENGTH)) return null;
  const longest = Math.max(0, ...routes.filter((r) => !OWN_CABLE.includes(r.partId)).map((r) => r.length)) + WIRE_SLACK;
  return longest <= WIRE_LENGTH ? WIRE_LENGTH : longest <= LONG_WIRE ? LONG_WIRE : null;
}
export type WiringPlan = { routes: Route[]; issues: WiringIssue[] };
/** Three corners after each other, no index. */
export type SolidPiece = { name: PieceName; positions: ArrayLike<number> };


const mid = (b: AABB): Vec3 => [0, 1, 2].map((k) => (b.min[k] + b.max[k]) / 2) as Vec3;
const along = (a: Vec3, d: Vec3, k: number): Vec3 => [a[0] + d[0] * k, a[1] + d[1] * k, a[2] + d[2] * k];
const dist = (a: Vec3, b: Vec3) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);

/** Both ends of every wire: which physical pin it uses and which way its plug points. */
export function wireSockets(pins: PinAssignment[], placements: Placement[]): { from: End; to: End }[] {
  if (isKitPlaced(placements)) return kitSockets(pins, placements);
  const at = new Map(placements.map((p) => [p.partId, p.box]));
  const board = at.get("esp32s3-devkitc1");
  const hub = at.get("power-hub");
  if (!board) return [];
  const rows = { left: 0, right: 0 };
  const slots: Record<string, number> = {};
  const RAIL: Record<string, number> = { "5V": 0, "3V3": 1, GND: 2 };
  const hubEnd = (rail: string, input: boolean): End => {
    const n = (slots[`${rail}${input}`] = (slots[`${rail}${input}`] ?? -1) + 1);
    const b = hub!;
    const y = b.min[1] + ((RAIL[rail] ?? 0) + 1) * ((b.max[1] - b.min[1]) / 4);
    return { pin: [input ? b.max[0] - 3 : b.min[0] + 3 + n * PITCH, y, b.max[2]], out: [0, 0, 1], plug: input ? 0 : DUPONT, partId: "power-hub" };
  };
  const boardEnd = (pin: string): End => {
    const power = pin === "3V3" || pin === "5V" || pin === "GND";
    const n = power ? rows.left++ : rows.right++;
    // The plug is pushed over the pin, so it starts at the board and hangs down past the pin's tip.
    return { pin: [power ? board.min[0] + PIN_INSET : board.max[0] - PIN_INSET, board.min[1] + 6 + n * PITCH, board.min[2] + PIN_DEPTH], out: [0, 0, -1], plug: DUPONT, partId: "esp32s3-devkitc1" };
  };
  const partEnd = (a: PinAssignment): End => {
    const b = at.get(a.partId) ?? board;
    const c = mid(b);
    const part = getPart(a.partId);
    const all = pins.filter((p) => p.partId === a.partId);
    const i = all.indexOf(a);
    const off = (i - (all.length - 1) / 2) * PITCH;
    if (a.partId === "power-hub") return hubEnd(a.partPin.split("_")[0], false);
    if (part.category === "display") {
      const side = part.extra?.pinSide;
      if (side) return { pin: [side < 0 ? b.min[0] + PIN_INSET : b.max[0] - PIN_INSET, b.max[1], c[2] - off], out: [0, 1, 0], plug: DUPONT, partId: a.partId };
      return { pin: [c[0] + off, b.max[1], b.max[2] - PIN_INSET], out: [0, 1, 0], plug: DUPONT, partId: a.partId };
    }
    // The power input's screw terminal is at the end away from its socket.
    if (a.partId === "usbc-power-in") return { pin: [c[0] + off, b.min[1], c[2]], out: [0, -1, 0], plug: 0, partId: a.partId };
    if (a.partId === "button-tact-12mm") return { pin: [c[0] + off * 2, c[1], b.min[2]], out: [0, 0, -1], plug: 0, partId: a.partId };
    // The servo's own lead leaves the end of its case, on the open side of the cradle.
    if (a.partId === "servo-sg90") return { pin: [b.min[0] + 5 + off / 2, b.max[1], c[2]], out: [0, 1, 0], plug: 0, partId: a.partId };
    // Everything else: from the side that faces the middle of the body.
    const wide = Math.abs(c[0]) >= Math.abs(c[1]);
    const s = wide ? -Math.sign(c[0]) || 1 : -Math.sign(c[1]) || 1;
    return wide ? { pin: [s < 0 ? b.min[0] : b.max[0], c[1] + off, c[2]], out: [s, 0, 0], plug: 0, partId: a.partId } : { pin: [c[0] + off, s < 0 ? b.min[1] : b.max[1], c[2]], out: [0, s, 0], plug: 0, partId: a.partId };
  };
  return pins.map((a) => ({
    from: partEnd(a),
    to: hub && a.boardPin.startsWith("HUB-") ? hubEnd(a.boardPin.slice(4).replace("_IN", ""), a.boardPin.endsWith("_IN")) : boardEnd(a.boardPin),
  }));
}

/** The body as 1 mm cells: 0 free, 1 plastic, 2 a part, 3 a plug. */
export class Space {
  readonly o: Vec3;
  readonly n: Vec3;
  readonly cells: Uint8Array;
  constructor(pieces: SolidPiece[], margin = 3) {
    const lo: Vec3 = [Infinity, Infinity, Infinity];
    const hi: Vec3 = [-Infinity, -Infinity, -Infinity];
    for (const { positions: p } of pieces)
      for (let i = 0; i < p.length; i++) {
        lo[i % 3] = Math.min(lo[i % 3], p[i]);
        hi[i % 3] = Math.max(hi[i % 3], p[i]);
      }
    this.o = lo.map((v) => Math.floor(v) - margin) as Vec3;
    this.n = hi.map((v, k) => Math.ceil(v) + margin - this.o[k]) as Vec3;
    this.cells = new Uint8Array(this.n[0] * this.n[1] * this.n[2]);
    for (const p of pieces) this.fill(p.positions);
  }
  index = (x: number, y: number, z: number) => x + this.n[0] * (y + this.n[1] * z);
  cellOf = (p: Vec3): Vec3 => p.map((v, k) => Math.min(this.n[k] - 1, Math.max(0, Math.floor(v - this.o[k])))) as Vec3;
  centre = (c: Vec3): Vec3 => c.map((v, k) => v + this.o[k] + 0.5) as Vec3;
  at = (p: Vec3) => {
    const c = this.cellOf(p);
    return this.cells[this.index(c[0], c[1], c[2])];
  };
  /** Plastic is between the 1st and 2nd wall a vertical line meets, the 3rd and 4th, and so on. */
  private fill(p: ArrayLike<number>) {
    const hits = new Map<number, number[]>();
    const [nx, ny] = this.n;
    // A hair off the cell's centre, so a line never runs along an edge.
    const sx = this.o[0] + 0.5137;
    const sy = this.o[1] + 0.4871;
    for (let i = 0; i < p.length; i += 9) {
      const [ax, ay, az, bx, by, bz, cx, cy, cz] = [p[i], p[i + 1], p[i + 2], p[i + 3], p[i + 4], p[i + 5], p[i + 6], p[i + 7], p[i + 8]];
      const area = (bx - ax) * (cy - ay) - (cx - ax) * (by - ay);
      if (Math.abs(area) < 1e-9) continue;
      const x1 = Math.min(nx - 1, Math.floor(Math.max(ax, bx, cx) - sx));
      const y1 = Math.min(ny - 1, Math.floor(Math.max(ay, by, cy) - sy));
      for (let y = Math.max(0, Math.ceil(Math.min(ay, by, cy) - sy)); y <= y1; y++)
        for (let x = Math.max(0, Math.ceil(Math.min(ax, bx, cx) - sx)); x <= x1; x++) {
          const px = x + sx;
          const py = y + sy;
          const u = ((bx - px) * (cy - py) - (cx - px) * (by - py)) / area;
          const v = ((cx - px) * (ay - py) - (ax - px) * (cy - py)) / area;
          if (u < 0 || v < 0 || u + v > 1) continue;
          const k = x + nx * y;
          (hits.get(k) ?? hits.set(k, []).get(k)!).push(u * az + v * bz + (1 - u - v) * cz);
        }
    }
    for (const [k, zs] of hits) {
      zs.sort((a, b) => a - b);
      for (let i = 0; i + 1 < zs.length; i += 2)
        for (let z = Math.max(0, Math.ceil(zs[i] - this.o[2] - 0.5)); z <= Math.min(this.n[2] - 1, Math.floor(zs[i + 1] - this.o[2] - 0.5)); z++) this.cells[k + nx * ny * z] = 1;
    }
  }
  /** Marks a box, without covering plastic. */
  box(b: AABB, as: number) {
    const [a, c] = [this.cellOf(b.min.map((v) => v + 0.5) as Vec3), this.cellOf(b.max.map((v) => v - 0.5) as Vec3)];
    for (let z = a[2]; z <= c[2]; z++) for (let y = a[1]; y <= c[1]; y++) for (let x = a[0]; x <= c[0]; x++) if (this.cells[this.index(x, y, z)] !== 1) this.cells[this.index(x, y, z)] = as;
  }
}

/** The room a plug takes, from the pin outwards. */
const plugBox = (e: End): AABB => {
  const a = along(e.pin, e.out, 0.3);
  const b = along(e.pin, e.out, e.plug);
  const w = (k: number) => (e.out[k] ? 0 : PLUG_W / 2);
  return { min: [0, 1, 2].map((k) => Math.min(a[k], b[k]) - w(k)) as Vec3, max: [0, 1, 2].map((k) => Math.max(a[k], b[k]) + w(k)) as Vec3 };
};
/** How much of a box is plastic, looked at every half millimetre a little inside its skin. */
function plasticIn(space: Space, b: AABB): boolean {
  let hit = 0;
  for (let x = b.min[0] + 0.35; x < b.max[0]; x += 0.6) for (let y = b.min[1] + 0.35; y < b.max[1]; y += 0.6) for (let z = b.min[2] + 0.35; z < b.max[2]; z += 0.6) if (space.at([x, y, z]) === 1) hit++;
  return hit > 3;
}

const STEPS: { d: Vec3; len: number }[] = [];
for (let z = -1; z <= 1; z++) for (let y = -1; y <= 1; y++) for (let x = -1; x <= 1; x++) if (x || y || z) STEPS.push({ d: [x, y, z], len: Math.hypot(x, y, z) });

/** What a search writes down for each cell, kept between searches: `seen` says which search a value is from. */
type Notes = { cost: Float32Array; back: Int32Array; seen: Int32Array; done: Int32Array; run: number };
const notesFor = (cells: number): Notes => ({ cost: new Float32Array(cells), back: new Int32Array(cells), seen: new Int32Array(cells), done: new Int32Array(cells), run: 0 });

/** The cheapest path between two cells through free ones, or null. */
function search(space: Space, extra: Float32Array, notes: Notes, from: Vec3, to: Vec3): Vec3[] | null {
  const { cells, n, index } = space;
  const goal = index(...to);
  const start = index(...from);
  const { cost, back, seen, done } = notes;
  const run = ++notes.run;
  cost[start] = 0;
  back[start] = -1;
  seen[start] = run;
  const jump = STEPS.map((s) => s.d[0] + n[0] * (s.d[1] + n[1] * s.d[2]));
  const sides = STEPS.map(({ d }) =>
    STEPS.flatMap((s, i) => (s.d.every((v, k) => v === 0 || v === d[k]) && s.d.some((v, k) => v !== d[k]) ? [jump[i]] : [])),
  );
  // A binary heap of [priority, cell].
  const heap: [number, number][] = [[0, start]];
  const push = (e: [number, number]) => {
    let i = heap.push(e) - 1;
    while (i) {
      const up = (i - 1) >> 1;
      if (heap[up][0] <= e[0]) break;
      heap[i] = heap[up];
      i = up;
    }
    heap[i] = e;
  };
  const pop = () => {
    const top = heap[0];
    const e = heap.pop()!;
    if (heap.length) {
      let i = 0;
      for (;;) {
        let k = 2 * i + 1;
        if (k >= heap.length) break;
        if (k + 1 < heap.length && heap[k + 1][0] < heap[k][0]) k++;
        if (heap[k][0] >= e[0]) break;
        heap[i] = heap[k];
        i = k;
      }
      heap[i] = e;
    }
    return top;
  };
  while (heap.length) {
    const c = pop()[1];
    if (c === goal) {
      const out: Vec3[] = [];
      for (let q = c; q >= 0; q = back[q]) out.push([q % n[0], Math.floor(q / n[0]) % n[1], Math.floor(q / (n[0] * n[1]))]);
      return out.reverse();
    }
    if (done[c] === run) continue;
    done[c] = run;
    const x = c % n[0];
    const y = Math.floor(c / n[0]) % n[1];
    const z = Math.floor(c / (n[0] * n[1]));
    if (!x || !y || !z || x === n[0] - 1 || y === n[1] - 1 || z === n[2] - 1) continue; // the margin round the body
    const g = cost[c];
    for (let s = 0; s < 26; s++) {
      const i = c + jump[s];
      if ((cells[i] && i !== goal) || done[i] === run) continue;
      const { d, len } = STEPS[s];
      // No cutting across a corner: every cell the step brushes past is free too.
      if (len > 1 && sides[s].some((q) => cells[c + q])) continue;
      const to_ = g + len * (1 + extra[i]);
      if (seen[i] === run && to_ >= cost[i]) continue;
      seen[i] = run;
      cost[i] = to_;
      back[i] = c;
      const [ex, ey, ez] = [x + d[0] - to[0], y + d[1] - to[1], z + d[2] - to[2]];
      push([to_ + Math.sqrt(ex * ex + ey * ey + ez * ez) * 1.05, i]);
    }
  }
  return null;
}

const lengthOf = (p: Vec3[]) => p.slice(1).reduce((s, q, i) => s + dist(p[i], q), 0);
/** How far a straightened wire's middle stays off anything (mm). Less than half a cell, so a path of cells always passes. */
const KEEP_OFF = 0.3;
const CORNERS: Vec3[] = [-1, 1].flatMap((x) => [-1, 1].flatMap((y) => [-1, 1].map((z): Vec3 => [x * KEEP_OFF, y * KEEP_OFF, z * KEEP_OFF])));
const free = (space: Space, a: Vec3, b: Vec3): boolean => {
  const n = Math.ceil(dist(a, b) / 0.25);
  for (let i = 0; i <= n; i++) {
    const p = along(a, [b[0] - a[0], b[1] - a[1], b[2] - a[2]], i / (n || 1));
    for (const c of CORNERS) if (space.at([p[0] + c[0], p[1] + c[1], p[2] + c[2]])) return false;
  }
  return true;
};
/** Is there plastic on the straight line between two points? */
const plasticBetween = (space: Space, a: Vec3, b: Vec3): boolean => {
  const n = Math.ceil(dist(a, b) / 0.05);
  for (let i = 0; i <= n; i++) if (space.at(along(a, [b[0] - a[0], b[1] - a[1], b[2] - a[2]], i / (n || 1))) === 1) return true;
  return false;
};
const worst = (space: Space, used: Uint8Array, a: Vec3, b: Vec3): number => {
  const n = Math.ceil(dist(a, b));
  let m = 0;
  for (let i = 0; i <= n; i++) {
    const c = space.cellOf(along(a, [b[0] - a[0], b[1] - a[1], b[2] - a[2]], i / (n || 1)));
    m = Math.max(m, used[space.index(...c)]);
  }
  return m;
};
/** Straightens a path of cells, then rounds its corners, as long as it stays in free space. */
function relax(space: Space, used: Uint8Array, path: Vec3[]): Vec3[] {
  let out: Vec3[] = [path[0]];
  for (let i = 0; i < path.length - 1; ) {
    let j = Math.min(path.length - 1, i + 24);
    const through = Math.max(...path.slice(i, j + 1).map((p) => used[space.index(...space.cellOf(p))]));
    while (j > i + 1 && (!free(space, path[i], path[j]) || worst(space, used, path[i], path[j]) > through)) j--;
    out.push(path[j]);
    i = j;
  }
  for (let round = 0; round < 3; round++) {
    const next: Vec3[] = [out[0]];
    for (let i = 1; i < out.length - 1; i++) {
      const lerp = (a: Vec3, b: Vec3, t: number): Vec3 => a.map((v, k) => v + (b[k] - v) * t) as Vec3;
      const a = lerp(out[i], out[i - 1], 0.25);
      const b = lerp(out[i], out[i + 1], 0.25);
      if (free(space, a, b)) next.push(a, b);
      else next.push(out[i]);
    }
    out = [...next, out[out.length - 1]];
  }
  return out;
}

/** The nearest free cell to a point, within a few millimetres and with no plastic between. */
function opening(space: Space, p: Vec3): Vec3 | null {
  const c = space.cellOf(p);
  let best: Vec3 | null = null;
  let d = Infinity;
  for (let z = -3; z <= 3; z++)
    for (let y = -3; y <= 3; y++)
      for (let x = -3; x <= 3; x++) {
        const q: Vec3 = [c[0] + x, c[1] + y, c[2] + z];
        if (q.some((v, k) => v < 0 || v >= space.n[k]) || space.cells[space.index(...q)]) continue;
        const e = dist(space.centre(q), p);
        if (e < d && !plasticBetween(space, p, space.centre(q))) [best, d] = [q, e];
      }
  return best;
}

const nameOf = (id: PartId) => getPart(id).name.split(" (")[0];

export function planWiring(input: { pieces: SolidPiece[]; placements: Placement[]; pins: PinAssignment[] }): WiringPlan {
  const { pieces, placements, pins } = input;
  const routes: Route[] = [];
  const issues: WiringIssue[] = [];
  const sockets = wireSockets(pins, placements);
  if (!sockets.length || !pieces.length) return { routes, issues };
  const space = new Space(pieces);
  const keyOf = (i: number) => `${pins[i].partId}-${pins[i].partPin}-${i}`;

  // First the plugs: each needs its own room on its pin.
  const blocked = new Set<string>();
  sockets.forEach(({ from, to }, i) => {
    for (const e of [from, to]) {
      if (!e.plug || !plasticIn(space, plugBox(e))) continue;
      if (blocked.has(e.partId)) continue;
      blocked.add(e.partId);
      issues.push({ code: "blocked-plug", key: keyOf(i), partId: e.partId, message: `A printed part is in the way of the plugs on the ${nameOf(e.partId)}.` });
    }
  });
  for (const p of placements) space.box(p.box, 2);
  for (const { from, to } of sockets) for (const e of [from, to]) if (e.plug) space.box(plugBox(e), 3);

  // Outside the body is no place for a wire: what an outside corner can reach is closed off, one cell from the skin on.
  closeOutside(space);
  closePockets(space);

  const used = new Uint8Array(space.cells.length);
  const extra = new Float32Array(space.cells.length);
  const notes = notesFor(space.cells.length);
  const { n, cells, index } = space;
  for (let z = 1; z < n[2] - 1; z++)
    for (let y = 1; y < n[1] - 1; y++)
      for (let x = 1; x < n[0] - 1; x++) {
        const i = index(x, y, z);
        if (cells[i]) continue;
        const near = [i - 1, i + 1, i - n[0], i + n[0], i - n[0] * n[1], i + n[0] * n[1]].filter((q) => cells[q]).length;
        if (near) extra[i] = 0.5 * near;
      }
  // The longest way first: those wires go through the neck, where there is the least room.
  const order = sockets.map((s, i) => ({ i, d: dist(s.from.pin, s.to.pin) })).sort((a, b) => b.d - a.d);
  const found: (Route | null)[] = sockets.map(() => null);
  for (const { i } of order) {
    const { from, to } = sockets[i];
    const tail = (e: End) => along(e.pin, e.out, (e.plug || 0) + 1);
    const a = opening(space, tail(from));
    const b = opening(space, tail(to));
    const cellsOf = a && b && search(space, extra, notes, a, b);
    const key = keyOf(i);
    const { partId, partPin, boardPin, color } = pins[i];
    if (!cellsOf) {
      issues.push({ code: "no-path", key, partId, message: `There is no way through the body for the ${nameOf(partId)}'s ${partPin} wire.` });
      continue;
    }
    const inner = relax(space, used, cellsOf.map(space.centre));
    for (let k = 1; k < inner.length; k++) {
      const m = Math.ceil(dist(inner[k - 1], inner[k]));
      for (let t = 0; t < m; t++) {
        const c = space.cellOf(along(inner[k - 1], [inner[k][0] - inner[k - 1][0], inner[k][1] - inner[k - 1][1], inner[k][2] - inner[k - 1][2]], t / m));
        const q = index(...c);
        used[q] = Math.min(255, used[q] + 1);
        for (const s of STEPS) {
          const w = index(c[0] + s.d[0], c[1] + s.d[1], c[2] + s.d[2]);
          extra[w] = Math.min(6, extra[w] + 0.25);
        }
        extra[q] = Math.min(8, extra[q] + 1.5);
      }
    }
    const path = [from.pin, ...(from.plug ? [along(from.pin, from.out, from.plug)] : []), ...inner, ...(to.plug ? [along(to.pin, to.out, to.plug)] : []), to.pin];
    const length = lengthOf(path);
    // How big a body for the current parts may get is settled by how far its wires have to reach (./kit/wires.ts): here the corners a route turns are slack enough.
    if (length > WIRE_LENGTH - (isKitPlaced(placements) ? 0 : WIRE_SLACK)) issues.push({ code: "too-long", key, partId, message: `The ${nameOf(partId)}'s ${partPin} wire has ${Math.ceil(length)} mm to go, too far for a ${WIRE_LENGTH / 10} cm jumper wire.` });
    found[i] = { key, partId, partPin, boardPin, color, path, length };
  }
  routes.push(...found.filter((r): r is Route => r !== null));
  return { routes, issues };
}

/** Marks every free cell outside the pieces' own outline (row by row, the widest the plastic gets) as closed. */
function closeOutside(space: Space) {
  const { n, cells, index } = space;
  for (let z = 0; z < n[2]; z++)
    for (let y = 0; y < n[1]; y++) {
      let a = 0;
      let b = n[0] - 1;
      while (a < n[0] && cells[index(a, y, z)] !== 1) a++;
      while (b >= 0 && cells[index(b, y, z)] !== 1) b--;
      for (let x = 0; x < n[0]; x++) if ((x < a || x > b) && !cells[index(x, y, z)]) cells[index(x, y, z)] = 4;
    }
}

/** Keeps only the biggest room: a gap shut in on every side is no way out for a wire. */
function closePockets({ n, cells }: Space) {
  const room = new Int32Array(cells.length);
  const steps = [1, -1, n[0], -n[0], n[0] * n[1], -n[0] * n[1]];
  let count = 0;
  let best = 0;
  let most = 0;
  for (let i = 0; i < cells.length; i++) {
    if (cells[i] || room[i]) continue;
    room[i] = ++count;
    const todo = [i];
    let size = 0;
    while (todo.length) {
      const c = todo.pop()!;
      size++;
      for (const s of steps) {
        const q = c + s;
        if (q >= 0 && q < cells.length && !cells[q] && !room[q]) {
          room[q] = count;
          todo.push(q);
        }
      }
    }
    if (size > most) [best, most] = [count, size];
  }
  for (let i = 0; i < cells.length; i++) if (!cells[i] && room[i] !== best) cells[i] = 4;
}

/** Does this path go down the neck's round channel? */
export const throughNeck = (path: Vec3[], z: number): boolean =>
  path.slice(1).some((q, i) => {
    const p = path[i];
    if ((p[2] - z) * (q[2] - z) > 0 || p[2] === q[2]) return false;
    const at = along(p, [q[0] - p[0], q[1] - p[1], q[2] - p[2]], (z - p[2]) / (q[2] - p[2]));
    return Math.hypot(at[0] - NECK.channelX, at[1] - NECK.channelY) <= NECK.channelR;
  });
