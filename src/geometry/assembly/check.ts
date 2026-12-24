/**
 * Puts a design together on paper, step by step, the way the guide says, and reports whatever could not be done: a part or a
 * printed piece that hits something on its way in, a screw that reaches no plastic or no screwdriver, a part nothing holds,
 * a plug no hand can push on, a wire that is too short. Pure: the solids come in as triangles (./shape.ts).
 *
 * Every step moves one sub-assembly along a path of straight moves until it rests on another. What has been joined stays
 * joined, so a step can leave nothing out: everything joined so far is in the way.
 */
import type { Vec3 } from "../types";
import { latticePoint, latticeSpans, lineSpans, rodShell, type Axis, type Spans, type Thing } from "./shape";

/** A self-tapping screw: `seat` is the point under its head, `dir` the way it is driven. */
export type Screw = { through: string; into: string; seat: Vec3; dir: Vec3; length?: number };

export type Step = {
  /** The guide step it belongs to, or a word for a check that has none. */
  id: string;
  /** What is moved, in the guide's words: "the screen". */
  what: string;
  /** Any thing of the sub-assembly that moves, and of the one it is put on. The same: nothing moves (screws or plugs only). */
  move: string;
  to: string;
  /** How far from its place it is at each corner of its way in; the last is [0, 0, 0]. Every leg runs along one axis. */
  path: Vec3[];
  screws?: Screw[];
  /** What keeps it from coming back out: its screws, the shape round it, the shape and a dab of glue where it came in, what a later step adds, or a plug's own grip. */
  held: "screws" | "shape" | "glue" | "later" | "plug";
};

/** A wire pushed onto its pins during `step`. */
export type Wire = {
  step: string;
  name: string;
  /** Its two pins, at rest. */
  from: { on: string; at: Vec3 };
  to: { on: string; at: Vec3 };
  /** Corners it has to go round (the neck), at rest, held by the sub-assembly of `from`. */
  via?: Vec3[];
  /** How far `to`'s sub-assembly stands off its place while the wire is pushed on. */
  pose: Vec3;
  length: number;
};

/** A plug pushed onto its pins during `step`, with a hand round it: `at` the pin's foot, `out` the way the plug comes off. */
export type Plug = { step: string; name: string; on: string; at: Vec3; out: Vec3; pose: Vec3; from: string };

export type Plan = { things: Thing[]; steps: Step[]; plugs?: Plug[]; wires?: Wire[] };
export type AssemblyIssue = {
  code: "hits" | "overlaps" | "screw-no-bite" | "screw-no-seat" | "no-screwdriver" | "loose" | "never-joined" | "no-hand" | "short-wire";
  step: string;
  message: string;
  /** Where, in the finished bot. */
  at?: Vec3;
};

/** Two solids may share this much along a line before it counts: the meshes follow curves to 0.1 mm. */
const TOUCH = 0.15;
/** Lines that must agree before a hit counts: about 1.4 mm². */
const LINES = 4;
/** How far a held part may move before something stops it (mm). */
export const PLAY = 3.2;
/** What must stay spare of a wire (mm). */
export const SPARE = 15;
export const SCREW = { length: 8, headR: 1.9, bite: 4 };
/** A small screwdriver: its shaft, then its handle. */
export const DRIVER = { shaftR: 2.2, shaft: 60, handleR: 9, handle: 90 };

const minus = (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const plus = (a: Vec3, b: Vec3): Vec3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const len = (a: Vec3) => Math.hypot(...a);
const axisOf = (d: Vec3): Axis => (Math.abs(d[0]) > 1e-9 ? 0 : Math.abs(d[1]) > 1e-9 ? 1 : 2);
const sides = (p: Vec3, k: Axis): [number, number] => p.filter((_, i) => i !== k) as [number, number];
const r1 = (p: Vec3) => p.map((v) => Math.round(v * 10) / 10).join(", ");

/** Looks lattices up once: a body is asked about many times. */
class Lattices {
  private readonly cache = new Map<string, Map<number, Spans>>();
  private readonly ids = new WeakMap<Thing, number>();
  private n = 0;
  of(t: Thing, axis: Axis, off: [number, number]): Map<number, Spans> {
    let id = this.ids.get(t);
    if (id === undefined) this.ids.set(t, (id = this.n++));
    const key = `${id}|${axis}|${off[0].toFixed(4)}|${off[1].toFixed(4)}`;
    let m = this.cache.get(key);
    if (!m) this.cache.set(key, (m = latticeSpans(t, axis, off)));
    return m;
  }
  /** Where `m`, moved from `a` to `b` (offsets along one axis), runs into `s`; null when it goes free. */
  hit(m: Thing, s: Thing, a: Vec3, b: Vec3, axis: Axis = axisOf(minus(b, a))): Vec3 | null {
    const [lo, hi] = [Math.min(a[axis], b[axis]), Math.max(a[axis], b[axis])];
    const M = this.of(m, axis, sides(a, axis));
    const S = this.of(s, axis, [0, 0]);
    let lines = 0;
    let at: Vec3 | null = null;
    const [few, many, swap] = M.size <= S.size ? [M, S, false] : [S, M, true];
    for (const [k, one] of few) {
      const two = many.get(k);
      if (!two) continue;
      const [ms, ss] = swap ? [two, one] : [one, two];
      let got = false;
      for (let i = 0; !got && i + 1 < ms.length; i += 2)
        for (let j = 0; j + 1 < ss.length; j += 2) {
          const from = Math.max(ms[i] + lo, ss[j]), to = Math.min(ms[i + 1] + hi, ss[j + 1]);
          if (to - from <= TOUCH) continue;
          got = true;
          at ??= latticePoint(axis, k, (from + to) / 2);
          break;
        }
      if (got && ++lines >= LINES) return at;
    }
    return null;
  }
}

export function checkAssembly({ things, steps, plugs = [], wires = [] }: Plan): AssemblyIssue[] {
  const issues: AssemblyIssue[] = [];
  const byId = new Map(things.map((t) => [t.id, t]));
  const get = (id: string) => {
    const t = byId.get(id);
    if (!t) throw new Error(`The assembly has no ${id}.`);
    return t;
  };
  const lat = new Lattices();
  const group = new Map<string, Set<string>>(things.map((t) => [t.id, new Set([t.id])]));
  const say = (code: AssemblyIssue["code"], step: string, message: string, at?: Vec3) => {
    if (!issues.some((i) => i.code === code && i.step === step && i.message === message)) issues.push({ code, step, message, at });
  };
  const later: { step: Step; moved: string[] }[] = [];

  /** The ways a thing or sub-assembly can still go: nothing within PLAY stops it. */
  const free = (moved: string[], still: string[]): Vec3[] =>
    ([[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]] as Vec3[]).filter(
      (d) => !moved.some((m) => still.some((s) => lat.hit(get(m), get(s), [0, 0, 0], [d[0] * PLAY, d[1] * PLAY, d[2] * PLAY]))),
    );
  const WAY = (d: Vec3) => (d[0] ? (d[0] > 0 ? "to the right" : "to the left") : d[1] ? (d[1] > 0 ? "backwards" : "forwards") : d[2] > 0 ? "up" : "down");

  for (const step of steps) {
    const M = [...group.get(step.move)!], S = [...group.get(step.to)!];
    const same = M.includes(step.to);
    if (!same) {
      for (let i = 1; i < step.path.length; i++) {
        const [a, b] = [step.path[i - 1], step.path[i]];
        if (minus(b, a).filter((v) => Math.abs(v) > 1e-9).length > 1) throw new Error(`${step.id}: a leg of the way in runs along two axes.`);
        for (const m of M)
          for (const s of S) {
            const at = lat.hit(get(m), get(s), a, b);
            if (at) say("hits", step.id, `${step.what}: the ${get(m).name} hits the ${get(s).name} on its way in, near ${r1(at)}.`, at);
          }
      }
      // At rest, seen along all three axes: a thin overlap can hide from one of them. A plug is meant to take its pins in.
      if (step.held !== "plug") for (const m of M)
        for (const s of S)
          for (const k of [0, 1, 2] as Axis[]) {
            const at = lat.hit(get(m), get(s), [0, 0, 0], [0, 0, 0], k);
            if (at) say("overlaps", step.id, `${step.what}: the ${get(m).name} and the ${get(s).name} take the same room near ${r1(at)}.`, at);
          }
    }
    const all = same ? M : [...M, ...S];
    for (const w of step.screws ?? []) checkScrew(w, step, all.map(get), lat, say);
    if (!same) {
      if (step.held === "screws") {
        if ((step.screws ?? []).length < 2) say("loose", step.id, `${step.what}: one screw lets it turn.`);
      } else if (step.held === "plug") {
        // A plug grips its pins.
      } else if (step.held === "later") later.push({ step, moved: M });
      else {
        const out = free(M, S);
        const back = step.path.length > 1 ? minus(step.path[step.path.length - 2], [0, 0, 0]) : ([0, 0, 1] as Vec3);
        const k = axisOf(back);
        const bad = out.filter((d) => !(step.held === "glue" && axisOf(d) === k && Math.sign(d[k]) === Math.sign(back[k])));
        for (const d of bad) say("loose", step.id, `${step.what}: nothing stops it from moving ${WAY(d)}.`);
      }
      const joined = new Set(all);
      for (const id of all) group.set(id, joined);
    }
  }
  for (const { step, moved } of later) {
    const still = [...group.get(step.move)!].filter((id) => !moved.includes(id));
    for (const d of free(moved, still)) say("loose", step.id, `${step.what}: in the finished bot nothing stops it from moving ${WAY(d)}.`);
  }
  const biggest = [...group.values()].sort((a, b) => b.size - a.size)[0];
  for (const t of things) if (t.kind !== "plug" && !biggest?.has(t.id)) say("never-joined", "all", `No step puts the ${t.name} in.`);

  // Hands: what is joined by a plug's step stands round it, moved apart as the step says.
  for (const p of plugs) {
    const until = steps.findLastIndex((q) => q.id === p.step) + 1;
    let together = joinedAfter(things, steps.slice(0, until));
    // Held apart while the plug goes on: that is before the step that joins them.
    for (let n = until; len(p.pose) && n > 0 && together.get(p.on)!.has(p.from); n--) together = joinedAfter(things, steps.slice(0, n - 1));
    const own = together.get(p.on)!;
    const rest = [...new Set([...together.get(p.from)!])].filter((id) => !own.has(id));
    const k = axisOf(p.out);
    const s = Math.sign(p.out[k]);
    // Two fingers on the plug's upper half, coming from the way it points.
    const hand = (off: Vec3): Thing => {
      const at = plus(p.at, off);
      return { id: "hand", name: "hand", kind: "part", shells: [rodShell(k, sides(at, k), HAND.r, at[k] + s * HAND.from, at[k] + s * HAND.to, 12)] };
    };
    const inWay = [...own].filter((id) => get(id).kind !== "plug").find((id) => lat.hit(hand([0, 0, 0]), get(id), [0, 0, 0], [0, 0, 0], k)) ?? rest.filter((id) => get(id).kind !== "plug").find((id) => lat.hit(hand(p.pose), get(id), [0, 0, 0], [0, 0, 0], k));
    if (inWay) say("no-hand", p.step, `No room for a hand to push the ${p.name} plug on: the ${get(inWay).name} is in the way.`, p.at);
  }
  for (const w of wires) {
    const way = [w.from.at, ...(w.via ?? []), plus(w.to.at, w.pose)];
    const far = way.slice(1).reduce((n, q, i) => n + len(minus(q, way[i])), 0);
    if (far > w.length - SPARE) say("short-wire", w.step, `The ${w.name} wire has ${Math.ceil(far)} mm to go while it is pushed on: too far for ${w.length} mm.`);
  }
  return issues;
}

/** Two fingers holding a plug: how far round it, and from where to where along it (mm from the pin's foot). */
export const HAND = { r: 8, from: 12, to: 70 };

function joinedAfter(things: Thing[], steps: Step[]): Map<string, Set<string>> {
  const group = new Map<string, Set<string>>(things.map((t) => [t.id, new Set([t.id])]));
  for (const s of steps) {
    const all = new Set([...group.get(s.move)!, ...group.get(s.to)!]);
    for (const id of all) group.set(id, all);
  }
  return group;
}

function checkScrew(w: Screw, step: Step, present: Thing[], lat: Lattices, say: (code: AssemblyIssue["code"], step: string, message: string, at?: Vec3) => void) {
  const k = axisOf(w.dir), s = Math.sign(w.dir[k]);
  const at = sides(w.seat, k);
  const L = w.length ?? SCREW.length;
  const find = (id: string) => present.find((t) => t.id === id);
  const through = find(w.through), into = find(w.into);
  if (!through || !into) return say("screw-no-bite", step.id, `${step.what}: a screw goes into something that isn't there yet.`, w.seat);
  /** The solid stretches along a line, as distances from the head, the way the screw goes. */
  const spans = (t: Thing, du: number, dv: number): [number, number][] => {
    const f = lineSpans(t, k, [at[0] + du, at[1] + dv]);
    const out: [number, number][] = [];
    for (let i = 0; i + 1 < f.length; i += 2) {
      const [a, b] = [(f[i] - w.seat[k]) * s, (f[i + 1] - w.seat[k]) * s];
      out.push([Math.min(a, b), Math.max(a, b)]);
    }
    return out;
  };
  const inWay = (t: Thing, a: number, b: number, du = 0, dv = 0) => spans(t, du, dv).reduce((n, [x, y]) => n + Math.max(0, Math.min(y, b) - Math.max(x, a)), 0);
  const ring = (r: number) => Array.from({ length: 8 }, (_, i) => [r * Math.cos((i * Math.PI) / 4 + 0.2), r * Math.sin((i * Math.PI) / 4 + 0.2)] as const);
  // The head needs plastic (or the part's board) straight under it, and a hole for the thread.
  const seated = ring(1.65).filter(([u, v]) => spans(through, u, v).some(([a, b]) => a > -0.35 && a < 0.35 && b - a > 0.8)).length;
  if (seated < 5) say("screw-no-seat", step.id, `${step.what}: a screw's head has nothing to press on at ${r1(w.seat)}.`, w.seat);
  if (through !== into && inWay(through, 0.1, L) > 0.2) say("screw-no-seat", step.id, `${step.what}: there is no hole for the screw through the ${through.name} at ${r1(w.seat)}.`, w.seat);
  // The thread bites where there is plastic round an open pilot hole.
  const bites = ring(1.5).map(([u, v]) => inWay(into, 0, L, u, v)).sort((a, b) => a - b);
  if (bites[2] < SCREW.bite) say("screw-no-bite", step.id, `${step.what}: a screw gets ${bites[2].toFixed(1)} mm into the ${into.name} at ${r1(w.seat)}, and needs ${SCREW.bite}.`, w.seat);
  if (inWay(into, 0.1, L + 0.2) > 0.2) say("screw-no-bite", step.id, `${step.what}: a screw's hole in the ${into.name} is too short or missing at ${r1(w.seat)}.`, w.seat);
  const z = w.seat[k];
  const rod = (r: number, a: number, b: number): Thing => ({ id: "driver", name: "screwdriver", kind: "part", shells: [rodShell(k, at, r, z - s * a, z - s * b, 16)] });
  const tools = [rod(DRIVER.shaftR, 0.3, DRIVER.shaft), rod(DRIVER.handleR, DRIVER.shaft, DRIVER.shaft + DRIVER.handle)];
  for (const t of present) for (const d of tools) if (lat.hit(d, t, [0, 0, 0], [0, 0, 0], k)) return say("no-screwdriver", step.id, `${step.what}: the ${t.name} is in the screwdriver's way at ${r1(w.seat)}.`, w.seat);
}
