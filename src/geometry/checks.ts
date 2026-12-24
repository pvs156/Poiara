import type { AABB, FitIssue, Placement } from "./types";
const W = 2.0;
import type { ShellParams, ProjectDoc } from "@/model/project";
import type { StyleId } from "@/model/ids";
import type { Layout } from "@/model/built";
import { getPart, type Part } from "@/catalog/parts";
import { STYLES, legacyMinimums, C, NECK, BOARD_LIFT, podCornerIssue, displayOf, edgeOf, edgeInset } from "./styles";
import { placeParts } from "./placer";
import { isKit, kitIssues, kitLayout, kitPlacements } from "./kit/layout";
import { tooFar } from "./kit/wires";
import { assignPins } from "@/derive/assignPins";

export const WALL = W;
export const CLEAR = 0.4;
export const MOVE_CLEAR = 0.3;
export const BED = 220;

export function aabbOverlap(a: AABB, b: AABB, margin = 0): boolean {
  for (let k = 0; k < 3; k++) if (a.max[k] + margin <= b.min[k] || b.max[k] + margin <= a.min[k]) return false;
  return true;
}

const LABEL: Record<string, string> = {
  width: "Width",
  depth: "Depth",
  height: "Body height",
  headHeight: "Head height",
  neckGap: "Neck gap",
  cornerRadius: "Corner radius",
};

/**
 * What's wrong with this body for these parts, in plain words; [] when everything fits. "zones" designs (the
 * default) are placed by the placer: a part it can't place is an issue. "legacy" designs keep the hand-written
 * layout and minimums they were built with.
 */
export function checkFit(parts: ProjectDoc["parts"], styleId: StyleId, params: ShellParams, layout: Layout = "zones"): FitIssue[] {
  if (isKit(parts)) return kitFit(parts, styleId, params);
  return layout === "legacy" ? legacyIssues(parts, styleId, params) : zonesIssues(parts, styleId, params, false);
}

/** Whether a "zones" design fits: `checkFit(...) === []`, without working out the words (fast, for the growth search). */
export function fitsZones(parts: ProjectDoc["parts"], styleId: StyleId, params: ShellParams): boolean {
  return (isKit(parts) ? kitFit(parts, styleId, params) : zonesIssues(parts, styleId, params, true)).length === 0;
}

/** A body for the current parts: big enough, its walls and corners sound, and no piece bigger than the bed. */
function kitFit(parts: ProjectDoc["parts"], styleId: StyleId, params: ShellParams): FitIssue[] {
  const wall = wallIssue(params);
  const corner = styleId === "pod" ? podCornerIssue(parts, params) : headScreenIssue(parts, params);
  const issues = [...(wall ? [wall] : []), ...(corner ? [corner] : [])];
  for (const i of kitIssues(styleId, parts, params)) if (!issues.some((j) => j.param === i.param && j.code === "too-small" && (j.min ?? 0) >= i.min!)) issues.push(i);
  if (!issues.length && wiresTooShort(styleId, parts, params)) return [{ code: "too-big", message: "This size is too big for the wires inside: the screen's cable is 20 cm long. Make it smaller." }];
  return issues.length ? issues : overlapAndBedIssues(styleId, kitPlacements(styleId, parts, params), params);
}

function wallIssue(params: ShellParams): FitIssue | null {
  const maxR = Math.min(params.width, params.depth) / 2 - WALL - 1;
  if (params.cornerRadius <= maxR) return null;
  return {
    code: "wall",
    param: "cornerRadius",
    max: +maxR.toFixed(1),
    message: `Corner radius is too large for the walls — keep it at or below ${maxR.toFixed(1)} mm.`,
  };
}

/** Parts in one piece overlapping, and pieces bigger than the print bed. */
function overlapAndBedIssues(styleId: StyleId, pl: Placement[], params: ShellParams): FitIssue[] {
  const issues: FitIssue[] = [];
  for (let i = 0; i < pl.length; i++)
    for (let j = i + 1; j < pl.length; j++)
      if (pl[i].piece === pl[j].piece && aabbOverlap(pl[i].box, pl[j].box, CLEAR))
        issues.push({ code: "collision", message: `${pl[i].partId} and ${pl[j].partId} would overlap — make the shell bigger.` });
  for (const [name, b] of Object.entries(STYLES[styleId].pieceBoxes(params)))
    for (let k = 0; b && k < 3; k++)
      if (b.max[k] - b.min[k] > BED)
        issues.push({ code: "bed", message: `The ${name} is larger than a ${BED} mm print bed — make the shell smaller.` });
  return issues;
}

/**
 * A width issue when the head's screen (its board and side rails) would run into the head's rounded front corners:
 * the screen must sit on the flat of the front.
 */
function headScreenIssue(parts: ProjectDoc["parts"], params: ShellParams): FitIssue | null {
  const screen = displayOf(parts);
  if (!screen) return null;
  const min = screen.size[0] + 2 * CLEAR + 2 * Math.max(params.cornerRadius, WALL);
  if (params.width + 1e-9 >= min) return headTopIssue(screen, params);
  return {
    code: "too-small",
    param: "width",
    min: +min.toFixed(1),
    message: `Width is too small for the screen on the head's flat front — set width to at least ${min.toFixed(1)} mm, or lower the corner radius.`,
  };
}

/** A head height issue when the screen's board would reach into the rounded top edge: it stands against the flat front. */
function headTopIssue(screen: Part, params: ShellParams): FitIssue | null {
  const e = edgeOf(params) - W;
  if (e <= 0) return null;
  // The board stands C behind the wall, so it may reach as far up as the curve has come in by C.
  const into = Math.sqrt(Math.max(0, 2 * e * C - C * C));
  const min = Math.ceil((screen.size[1] + 2 * (W + C + e - into)) * 10) / 10;
  if (params.headHeight + 1e-9 >= min) return null;
  return {
    code: "too-small",
    param: "headHeight",
    min,
    message: `Head height is too small for the screen under the head's rounded top — set head height to at least ${min.toFixed(1)} mm.`,
  };
}

const listOf = (names: string[]) => (names.length < 2 ? names.join("") : `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`);

/** The checks for a "zones" design. `quick` stops at the first issue and skips working out the words. */
function zonesIssues(parts: ProjectDoc["parts"], styleId: StyleId, params: ShellParams, quick: boolean): FitIssue[] {
  const style = STYLES[styleId];
  const issues: FitIssue[] = [];
  const stop = () => quick && issues.length > 0;
  const wall = wallIssue(params);
  if (wall) issues.push(wall);
  if (stop()) return issues;
  const corner = styleId === "pod" ? podCornerIssue(parts, params) : headScreenIssue(parts, params);
  if (corner) issues.push(corner);
  if (stop()) return issues;
  if (style.nods && parts.some((x) => x.partId === "servo-sg90")) {
    if (quick) {
      if (nodSweepFails(styleId, params)) return [{ code: "collision", message: "nod" }];
    } else issues.push(...checkNodSweep(styleId, params));
  }
  const placed = placeParts(styleId, parts, params);
  if (placed.unplaced.length) {
    if (quick) return [{ code: "too-small", message: "unplaced" }];
    const names = [...new Set(placed.unplaced)].map((id) => getPart(id).name);
    const sizes = style.nods ? "width, depth, height or head height" : "width, depth or height";
    issues.push({ code: "too-small", message: `There's no room for the ${listOf(names)} at this size — make the body bigger (${sizes}).` });
  }
  if (issues.length) return issues;
  return overlapAndBedIssues(styleId, placed.placements, params);
}

/** The checks "legacy" designs were built with: hand-written minimums and layout. */
function legacyIssues(parts: ProjectDoc["parts"], styleId: StyleId, params: ShellParams): FitIssue[] {
  const style = STYLES[styleId];
  const issues: FitIssue[] = [];
  const mins = legacyMinimums(styleId, parts, params.cornerRadius);
  for (const [k, min] of Object.entries(mins) as [keyof typeof mins, number][]) {
    if (params[k] + 1e-9 < min)
      issues.push({
        code: "too-small",
        param: k,
        min: +min.toFixed(1),
        message: `${LABEL[k]} is too small for the parts inside — set ${LABEL[k].toLowerCase()} to at least ${min.toFixed(1)} mm.`,
      });
  }
  if (styleId === "pod" && !issues.some((i) => i.param === "width")) {
    const corner = podCornerIssue(parts, params);
    if (corner) issues.push(corner);
  }
  const wall = wallIssue(params);
  if (wall) issues.push(wall);
  if (style.nods && parts.some((x) => x.partId === "servo-sg90")) issues.push(...checkNodSweep(styleId, params));
  // Parts the hand-written layout has no spot for (the power hub and USB-C input came later): a re-derived built bot
  // would otherwise print with them missing.
  const layout = style.legacyLayout(parts, params);
  const placed = new Set(layout.map((p) => p.partId));
  const missing = [...new Set(parts.filter((l) => getPart(l.partId).placement && !placed.has(l.partId)).map((l) => getPart(l.partId).name))];
  if (missing.length) issues.push({ code: "too-small", message: `This built body has no spot for the ${listOf(missing)}.` });
  if (issues.length) return issues;
  return overlapAndBedIssues(styleId, layout, params);
}

export const NOD_RANGE = { min: -20, max: 20 } as const;
/** Half-width (front-to-back) of the neck opening cut in the body top. */
export const NECK_OPENING_HALF_Y = 16;

type Pt = [number, number]; // (y, z)

function edge(a: Pt, b: Pt, n = 40): Pt[] {
  return Array.from({ length: n + 1 }, (_, i) => [a[0] + ((b[0] - a[0]) * i) / n, a[1] + ((b[1] - a[1]) * i) / n] as Pt);
}

/**
 * First failure over the sweep, or null. Head, neck and board are checked in the YZ plane (the nod plane).
 * The growth search runs this hundreds of times, so each angle's sine and cosine are worked out once and turning a point
 * makes no new objects.
 */
function sweepFailure(styleId: StyleId, p: ShellParams, stepDeg: number): { angle: number; kind: "head" | "board" } | null {
  const s = STYLES[styleId];
  const hd = p.depth / 2;
  const py = 0, pz = s.pivotZ(p);
  const z0 = s.headBottomZ(p);
  const boardTop = W + BOARD_LIFT + 13;
  // The body's top falls away at a rounded edge.
  const e = edgeOf(p);
  const bodyTop = (y: number) => p.height - edgeInset(e, hd - Math.abs(y));
  const headBottom = edge([-hd, z0], [hd, z0]);
  const nb = pz - NECK.belowPivot;
  const neck = [...edge([-NECK.halfY, nb], [-NECK.halfY, z0]), ...edge([NECK.halfY, nb], [NECK.halfY, z0]), ...edge([-NECK.halfY, nb], [NECK.halfY, nb])];
  // Check the extremes first so the reported angle is the one that matters.
  const angles: number[] = [];
  for (let a = NOD_RANGE.max; a >= 0; a -= stepDeg) angles.push(a, -a);
  for (const a of angles) {
    const t = (a * Math.PI) / 180;
    const cos = Math.cos(t), sin = Math.sin(t);
    for (const q of headBottom) {
      const dy = q[0] - py, dz = q[1] - pz;
      const z = pz + dy * sin + dz * cos;
      // Above the body's highest point: clear, whatever its edge does.
      if (z >= p.height + MOVE_CLEAR) continue;
      const y = py + dy * cos - dz * sin;
      if (Math.abs(y) <= hd && z < bodyTop(y) + MOVE_CLEAR) return { angle: a, kind: "head" };
    }
    for (const q of neck) {
      const dy = q[0] - py, dz = q[1] - pz;
      const y = py + dy * cos - dz * sin, z = pz + dy * sin + dz * cos;
      if (z >= p.height - W - 1e-9 && z <= p.height && Math.abs(y) > NECK_OPENING_HALF_Y - MOVE_CLEAR) return { angle: a, kind: "head" };
      if (z < boardTop + MOVE_CLEAR) return { angle: a, kind: "board" };
    }
  }
  return null;
}

function bisect(ok: (v: number) => boolean, lo: number, hi: number): number {
  for (let i = 0; i < 40; i++) {
    const mid = (lo + hi) / 2;
    if (ok(mid)) hi = mid;
    else lo = mid;
  }
  return hi;
}

/** Smallest neckGap (mm) that lets the head nod through the full range without touching the body top. */
export function requiredNeckGap(styleId: StyleId, p: ShellParams): number {
  return bisect((g) => sweepFailure(styleId, { ...p, neckGap: g }, 1)?.kind !== "head", 0, 200);
}

/** Smallest body height (mm) that keeps the swinging neck clear of the board. */
export function requiredHeight(styleId: StyleId, p: ShellParams): number {
  return bisect((h) => sweepFailure(styleId, { ...p, height: h }, 1)?.kind !== "board", 0, 400);
}

/** Whether the head or neck hits anything over the nod range (one sweep, no bisection). */
export function nodSweepFails(styleId: StyleId, p: ShellParams): boolean {
  return sweepFailure(styleId, p, 1) !== null;
}

/** Whether the head's bottom clips the body over the nod range (a bigger neck gap fixes it). */
export function headClipsBody(styleId: StyleId, p: ShellParams): boolean {
  return sweepFailure(styleId, p, 1)?.kind === "head";
}

export function checkNodSweep(styleId: StyleId, p: ShellParams, stepDeg = 5): FitIssue[] {
  const fail = sweepFailure(styleId, p, Math.min(stepDeg, 1));
  if (!fail) return [];
  if (fail.kind === "board") {
    const need = requiredHeight(styleId, p);
    return [{ code: "collision", param: "height", min: +need.toFixed(1), message: `The neck hits the board when the head nods to ${fail.angle}° — raise the body height to at least ${need.toFixed(1)} mm.` }];
  }
  const need = requiredNeckGap(styleId, p);
  return [{ code: "collision", param: "neckGap", min: +need.toFixed(1), message: `Head hits the body when it nods to ${fail.angle}° — raise the neck gap to at least ${need.toFixed(1)} mm.` }];
}

/** The wires that come with the screen and the button are 20 cm, and they have to reach the board while it is still outside. */
function wiresTooShort(styleId: StyleId, parts: ProjectDoc["parts"], params: ShellParams): boolean {
  try {
    return tooFar(kitLayout(styleId, parts, params), assignPins(parts)) > 0;
  } catch {
    return false; // Too few pins: src/derive/budgets.ts says so.
  }
}
