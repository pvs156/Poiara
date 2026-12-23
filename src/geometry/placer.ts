/**
 * The placer: puts every part of a design into its body's zones. Pure and deterministic, with no store or UI
 * imports (the Worker bundle guard), so the UI, the CAD build, the guide and the 3D view can all call it.
 *
 * Parts go in rule priority order. Four are placed by rule, where the body's mechanism fixes them:
 * the board (flat on its rails, USB end against the back plate), the screen (where `screenWindow` puts its
 * board), the servo (on the nod axis) and the button (in the body's fixed button hole). Every other part goes
 * in the first of its rule's zones that the style has and that has room, corner first along the zone's fill
 * direction, keeping its clearance from the zone's edges, from the fixed mechanism and from other parts, and
 * keeping its headroom free.
 */
import type { ProjectDoc, ShellParams } from "@/model/project";
import type { PartId, PieceName, StyleId } from "@/model/ids";
import { getPart, type Cutout, type Face, type Part } from "@/catalog/parts";
import type { AABB, Placement, Vec3 } from "./types";
import { STYLES, SERVO, neckFor, screenWindow, buttonAt, edgeOf, edgeInset, POD, W, C, BOARD_LIFT, type Zone, type KeepOut } from "./styles";

export type { Zone } from "./styles";

export type PlaceResult = {
  placements: Placement[];
  /** Parts with placement rules that found no room (or, placed by rule, fall outside every zone). */
  unplaced: PartId[];
  /** The zone each placed part sits in. */
  zoneOf: Partial<Record<PartId, Zone["name"]>>;
};

/** Parts whose spot is fixed by the body's mechanism, not found by filling a zone. */
export const PLACED_BY_RULE: PartId[] = ["esp32s3-devkitc1", "ips-2.4-st7789", "servo-sg90", "button-tact-12mm"];

const FACE: Record<NonNullable<Zone["outward"]>, Face> = { front: "front", back: "back", left: "left", right: "right", up: "top", down: "bottom" };

type Held = { box: AABB; reserved: AABB; clearance: number; piece: PieceName };

const overlap = (a: AABB, b: AABB, m: number) => [0, 1, 2].every((k) => a.max[k] + m > b.min[k] && b.max[k] + m > a.min[k]);
const within = (b: AABB, z: AABB, eps = 1e-6) => [0, 1, 2].every((k) => b.min[k] >= z.min[k] - eps && b.max[k] <= z.max[k] + eps);

/**
 * Whether the box stays inside the shell's rounded inner skin (corners rounded in XY for the nodders, XZ for the Pod).
 * Near the top of a soft body the skin comes in on every side.
 */
function insideShell(styleId: StyleId, b: AABB, p: ShellParams, piece: PieceName): boolean {
  const nods = STYLES[styleId].nods;
  const top = piece === "head" ? STYLES[styleId].headBottomZ(p) + p.headHeight : p.height;
  const e = nods ? edgeOf(p) : 0;
  const inset = e > W ? edgeInset(e - W, top - W - (b.max[2] + C)) : 0;
  const A = p.width / 2 - W - inset;
  const B = (nods ? p.depth / 2 - W : p.height / 2 - W) - inset;
  const r = Math.max(0.5, Math.min(p.cornerRadius - W - inset, A - 0.5, B - 0.5));
  const k = nods ? 1 : 2;
  const c = nods ? 0 : POD.foot + p.height / 2;
  const xs = [Math.abs(b.min[0]), Math.abs(b.max[0])];
  const vs = [Math.abs(b.min[k] - c), Math.abs(b.max[k] - c)];
  return xs.every((x) => vs.every((v) => Math.hypot(Math.max(0, x + C - (A - r)), Math.max(0, v + C - (B - r))) <= r + 1e-9));
}

/** The part's size in the zone: flat on a floor, stood against a side wall, standing or flat against the back or front. */
function orientations(part: Part, zone: Zone): Vec3[] {
  const [a, b, c] = part.size;
  switch (zone.outward) {
    case "left":
    case "right":
      return [[c, a, b]];
    case "front":
    case "back":
      // A part whose opening is already on that end (the USB-C input) lies flat with that end to the wall.
      return part.cutouts.some((x) => x.face === zone.outward) ? [[a, b, c]] : [[a, c, b]];
    default:
      return a === b ? [[a, b, c]] : [[a, b, c], [b, a, c]];
  }
}

/** Axis the part is pressed flush against, and whether against the zone's max side. */
function flushOf(zone: Zone): [number, boolean] {
  switch (zone.outward) {
    case "left": return [0, false];
    case "right": return [0, true];
    case "front": return [1, false];
    case "back": return [1, true];
    case "up": return [2, true];
    default: return [2, false];
  }
}

/** The box plus the headroom kept free on its facing side. */
function reserve(b: AABB, part: Part, zone: Zone): AABB {
  const h = part.placement?.headroom ?? 0;
  if (!h) return b;
  const r: AABB = { min: [...b.min] as Vec3, max: [...b.max] as Vec3 };
  const facing = part.placement!.facing;
  if (facing === "up") r.max[2] += h;
  else if (facing === "inside") {
    const [k, hi] = flushOf(zone);
    if (hi) r.min[k] -= h;
    else r.max[k] += h;
  }
  return r;
}

function fill(styleId: StyleId, p: ShellParams, part: Part, zone: Zone, held: Held[], keep: KeepOut[]): AABB | null {
  const cl = part.placement!.clearance;
  const [fk, hi] = flushOf(zone);
  const fa = ({ x: 0, y: 1, z: 2 } as const)[zone.fill[0] as "x" | "y" | "z"];
  const up = zone.fill[1] === "+";
  const ca = [0, 1, 2].find((k) => k !== fk && k !== fa)!;
  const others = [
    ...keep.filter((o) => o.piece === zone.piece).map((o) => ({ box: o.box, m: cl })),
    ...held.filter((h) => h.piece === zone.piece).map((h) => ({ box: h.reserved, m: Math.max(cl, h.clearance) })),
  ];
  const z = zone.box;
  const rIn = Math.ceil(Math.max(0, p.cornerRadius - W));
  let best: { b: AABB; rank: [number, number] } | null = null;
  for (const d of orientations(part, zone)) {
    const cands = (k: number) => {
      const lo = z.min[k] + cl, hiv = z.max[k] - cl - d[k];
      const v = [lo, hiv];
      // Steps in from each end, so a box can clear a rounded corner.
      for (let i = 1; i <= rIn; i++) v.push(lo + i, hiv - i);
      for (const o of others) v.push(o.box.max[k] + o.m, o.box.min[k] - o.m - d[k]);
      return [...new Set(v.map((x) => +x.toFixed(6)))].filter((x) => x >= lo - 1e-9 && x <= hiv + 1e-9);
    };
    const fs = cands(fa).sort((a, b) => (up ? a - b : b - a));
    const cs = cands(ca).sort((a, b) => a - b);
    const flushAt = hi ? z.max[fk] - d[fk] : z.min[fk];
    search: for (const f of fs)
      for (const c of cs) {
        const min = [0, 0, 0] as Vec3;
        min[fk] = flushAt;
        min[fa] = f;
        min[ca] = c;
        const b: AABB = { min, max: [min[0] + d[0], min[1] + d[1], min[2] + d[2]] };
        const r = reserve(b, part, zone);
        const inner: AABB = { min: [...z.min] as Vec3, max: [...z.max] as Vec3 };
        for (const k of [fa, ca]) (inner.min[k] += cl), (inner.max[k] -= cl);
        if (!within(r, inner)) continue;
        if (!insideShell(styleId, r, p, zone.piece)) continue;
        if (others.some((o) => overlap(r, o.box, o.m))) continue;
        const rank: [number, number] = [up ? f : -f, c];
        if (!best || rank[0] < best.rank[0] - 1e-9 || (Math.abs(rank[0] - best.rank[0]) <= 1e-9 && rank[1] < best.rank[1])) best = { b, rank };
        break search;
      }
  }
  return best?.b ?? null;
}

/** Where the body's mechanism fixes this part, or null when it isn't one of those. */
function ruleBox(styleId: StyleId, part: Part, parts: ProjectDoc["parts"], p: ShellParams): { piece: PieceName; box: AABB } | null {
  const s = STYLES[styleId];
  const hd = p.depth / 2;
  const floor = s.nods ? 0 : POD.foot;
  const b = (min: Vec3, max: Vec3): AABB => ({ min, max });
  switch (part.id) {
    case "esp32s3-devkitc1": {
      // Flat on its rails, long side front to back, USB end against the back plate.
      const z0 = floor + W + BOARD_LIFT;
      return { piece: "body", box: b([-13, hd - W - C - 69, z0], [13, hd - W - C, z0 + 13]) };
    }
    case "servo-sg90": {
      if (!s.nods) return null;
      const zp = s.pivotZ(p);
      const x1 = -(neckFor(parts).halfX + SERVO.hornGap);
      return { piece: "body", box: b([x1 - SERVO.H, SERVO.shaftFromEnd - SERVO.L - SERVO.tab, zp - SERVO.W / 2], [x1, SERVO.shaftFromEnd + SERVO.tab, zp + SERVO.W / 2]) };
    }
    case "button-tact-12mm": {
      const [w, , h] = part.size;
      if (!s.nods) {
        // In the stub on the roof, its body 1 mm below the stub top.
        const top = floor + p.height + POD.stubH - 1;
        return { piece: "body", box: b([-w / 2, -w / 2, top - h], [w / 2, w / 2, top]) };
      }
      const [bx, by] = buttonAt(styleId, parts, p);
      if (s.buttonOn === "head") {
        // Under the head's top, just behind the screen board.
        const top = s.headBottomZ(p) + p.headHeight - W;
        return { piece: "head", box: b([bx - w / 2, by - w / 2, top - h], [bx + w / 2, by + w / 2, top]) };
      }
      // Under the body top, in the front right corner.
      const top = p.height - W;
      return { piece: "body", box: b([bx - w / 2, by - w / 2, top - h], [bx + w / 2, by + w / 2, top]) };
    }
    default:
      if (part.category === "display") return { piece: s.nods ? "head" : "body", box: screenWindow(styleId, p, part).board };
      return null;
  }
}

/** Places every part with a placement rule. Parts without one (wires, screws, the adapter, the legacy screens) are skipped. */
export function placeParts(styleId: StyleId, parts: ProjectDoc["parts"], params: ShellParams): PlaceResult {
  const style = STYLES[styleId];
  const zones = style.zones(params);
  const keep = style.keepOut?.(parts, params) ?? [];
  const todo = parts
    .map((l, i) => ({ part: getPart(l.partId), i }))
    .filter((x) => x.part.placement)
    .sort((a, b) => a.part.placement!.priority - b.part.placement!.priority || a.i - b.i);
  const placements: Placement[] = [];
  const unplaced: PartId[] = [];
  const zoneOf: PlaceResult["zoneOf"] = {};
  const held: Held[] = [];
  const zonesOf = (part: Part) => part.placement!.zones.map((n) => zones.find((z) => z.name === n)).filter((z): z is Zone => !!z);
  // Parts fixed by the mechanism go first, whatever their priority: nothing else may take their spot. Each must lie in
  // a zone and clear the parts fixed before it and every mechanism box but its own; if not, it's unplaced.
  const fixedSpots = todo.map(({ part }) => ({ part, fixed: ruleBox(styleId, part, parts, params) }));
  for (const { part, fixed } of fixedSpots) {
    if (!fixed) continue;
    const zone = [...zonesOf(part), ...zones].find((z) => z.piece === fixed.piece && within(fixed.box, z.box));
    const hit =
      held.some((h) => h.piece === fixed.piece && overlap(fixed.box, h.box, C - 1e-6)) ||
      keep.some((k) => k.piece === fixed.piece && k.owner !== part.id && overlap(fixed.box, k.box, 0));
    if (!zone || hit) {
      unplaced.push(part.id);
      continue;
    }
    placements.push({ partId: part.id, piece: fixed.piece, box: fixed.box, faceCutouts: part.cutouts });
    held.push({ box: fixed.box, reserved: fixed.box, clearance: part.placement!.clearance, piece: fixed.piece });
    zoneOf[part.id] = zone.name;
  }
  for (const { part, fixed } of fixedSpots) {
    if (fixed) continue;
    const rule = part.placement!;
    const mine = zonesOf(part);
    let done = false;
    for (const zone of mine) {
      const b = fill(styleId, params, part, zone, held, keep);
      if (!b) continue;
      const faceCutouts: Cutout[] =
        rule.opening && zone.outward ? part.cutouts.map((c) => ({ ...c, face: FACE[zone.outward!] })) : part.cutouts;
      placements.push({ partId: part.id, piece: zone.piece, box: b, faceCutouts });
      held.push({ box: b, reserved: reserve(b, part, zone), clearance: rule.clearance, piece: zone.piece });
      zoneOf[part.id] = zone.name;
      done = true;
      break;
    }
    if (!done) unplaced.push(part.id);
  }
  return { placements, unplaced, zoneOf };
}
