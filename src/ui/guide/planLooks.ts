/** Which things a picture of an assembly step shows, how far each is off its place, and from where it is seen. Pure. */
import type { Plan, Step } from "@/geometry/assembly/check";
import { KIT_BOARD } from "@/geometry/kit/layout";
import type { Vec3 } from "@/geometry/types";

export type PlanLook = {
  /** The guide step it is for. */
  step: string;
  things: { id: string; off: Vec3; hand: boolean }[];
  /** Drawn see-through: they would hide the one in hand. */
  through: string[];
  arrows: { at: Vec3; dir: Vec3; length: number }[];
  from: Vec3;
  up: Vec3;
};

const len = (v: Vec3) => Math.hypot(...v);
/** What is in hand has the one of these furthest from the body's colour. */
const HANDS = ["#ffc21a", "#19a05f", "#ff7a1a"];
const rgb = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
export const handColour = (body: string): string => {
  const far = (h: string) => len(rgb(h).map((v, i) => v - rgb(body)[i]) as Vec3);
  return HANDS.reduce((a, b) => (far(b) > far(a) ? b : a));
};
/** How far something is held off its place in a picture (mm). */
const OFF = 55;

function centre(shells: ArrayLike<number>[]): Vec3 {
  const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
  for (const s of shells)
    for (let i = 0; i < s.length; i++) {
      lo[i % 3] = Math.min(lo[i % 3], s[i]);
      hi[i % 3] = Math.max(hi[i % 3], s[i]);
    }
  return lo.map((v, i) => (v + hi[i]) / 2) as Vec3;
}

export function looks(plan: Plan, pod: boolean): PlanLook[] {
  const out: PlanLook[] = [];
  const thing = new Map(plan.things.map((t) => [t.id, t]));
  /** What is joined to what, by now. */
  const group = new Map(plan.things.map((t) => [t.id, new Set([t.id])]));
  const join = (a: string, b: string) => {
    const all = new Set([...group.get(a)!, ...group.get(b)!]);
    for (const id of all) group.set(id, all);
  };
  const ids = [...new Set(plan.steps.map((s) => s.id))].filter((id) => id !== "wires");
  for (const id of ids) {
    const own = plan.steps.filter((s) => s.id === id);
    const off = new Map<string, Vec3>();
    const hand = new Set<string>();
    const moves: Step[] = [];
    for (const s of own) {
      const moving = [...group.get(s.move)!];
      if (s.held !== "plug") {
        moves.push(s);
        // Out along its last leg, further for each one after another: they are put in nearest first.
        const last = [...s.path].reverse().find((v) => len(v) > 20) ?? s.path[0];
        const d = len(last) || 1;
        const far = OFF * moves.filter((m) => m.to === s.to || group.get(m.to)!.has(s.to)).length;
        for (const t of moving) {
          const was = off.get(t) ?? [0, 0, 0];
          off.set(t, was.map((v, i) => v + (last[i] / d) * far) as Vec3);
          if (thing.get(t)!.kind !== "plug" && t === s.move) hand.add(t);
        }
      }
      join(s.move, s.to);
    }
    const shown = [...new Set(own.flatMap((s) => [...group.get(s.to)!]))].filter((t) => t !== "plugs" || id === "close");
    const back = ["sound", "screen", "button"].includes(id) && pod;
    out.push({
      step: id,
      things: shown.map((t) => ({ id: t, off: off.get(t) ?? [0, 0, 0], hand: hand.has(t) })),
      through: [],
      arrows: moves.map((s) => {
        const o = off.get(s.move)!, c = centre(thing.get(s.move)!.shells);
        const d = len(o) || 1;
        return { at: c.map((v, i) => v + o[i]) as Vec3, dir: o.map((v) => -v / d || 0) as Vec3, length: Math.min(d, OFF) * 0.8 };
      }),
      // The Pod lies on its front with its top away from the builder: they look down into its open back.
      from: back ? [-0.35, 1, -0.45] : id === "board" ? [0.8, -0.9, 0.9] : id === "sound" || id === "close" ? [-0.7, 1, 0.5] : [0.7, -1, 0.5],
      up: [0, 0, 1],
    });
  }
  // The software goes on the board alone (src/guide/kitSteps.ts): its USB port and small buttons up, as it lies on the table.
  if (thing.has(KIT_BOARD)) out.push({ step: "flash", things: [{ id: KIT_BOARD, off: [0, 0, 0], hand: false }], through: [], arrows: [], from: [0.6, 1, -0.9], up: [0, 0, -1] });
  return out;
}
