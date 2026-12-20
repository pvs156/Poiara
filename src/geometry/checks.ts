import type { AABB, FitIssue } from "./types";
const W = 2.0;
import type { ShellParams, ProjectDoc } from "@/model/project";
import type { StyleId } from "@/model/ids";
import { STYLES, minimums, NECK, BOARD_LIFT, podCornerIssue } from "./styles";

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

export function checkFit(parts: ProjectDoc["parts"], styleId: StyleId, params: ShellParams): FitIssue[] {
  const style = STYLES[styleId];
  const issues: FitIssue[] = [];
  const mins = minimums(styleId, parts, params.cornerRadius);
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
  const maxR = Math.min(params.width, params.depth) / 2 - WALL - 1;
  if (params.cornerRadius > maxR)
    issues.push({
      code: "wall",
      param: "cornerRadius",
      max: +maxR.toFixed(1),
      message: `Corner radius is too large for the walls — keep it at or below ${maxR.toFixed(1)} mm.`,
    });
  if (style.nods && parts.some((x) => x.partId === "servo-sg90")) issues.push(...checkNodSweep(styleId, params));
  if (issues.length) return issues;
  const pl = style.layout(parts, params);
  for (let i = 0; i < pl.length; i++)
    for (let j = i + 1; j < pl.length; j++)
      if (pl[i].piece === pl[j].piece && aabbOverlap(pl[i].box, pl[j].box, CLEAR))
        issues.push({ code: "collision", message: `${pl[i].partId} and ${pl[j].partId} would overlap — make the shell bigger.` });
  for (const [name, b] of Object.entries(style.pieceBoxes(params)))
    for (let k = 0; b && k < 3; k++)
      if (b.max[k] - b.min[k] > BED)
        issues.push({ code: "bed", message: `The ${name} is larger than a ${BED} mm print bed — make the shell smaller.` });
  return issues;
}

export const NOD_RANGE = { min: -20, max: 20 } as const;
/** Half-width (front-to-back) of the neck opening cut in the body top. */
export const NECK_OPENING_HALF_Y = 16;

type Pt = [number, number]; // (y, z)

function rotate([y, z]: Pt, [py, pz]: Pt, deg: number): Pt {
  const t = (deg * Math.PI) / 180;
  const dy = y - py, dz = z - pz;
  return [py + dy * Math.cos(t) - dz * Math.sin(t), pz + dy * Math.sin(t) + dz * Math.cos(t)];
}

function edge(a: Pt, b: Pt, n = 40): Pt[] {
  return Array.from({ length: n + 1 }, (_, i) => [a[0] + ((b[0] - a[0]) * i) / n, a[1] + ((b[1] - a[1]) * i) / n] as Pt);
}

/** First failure over the sweep, or null. Head, neck and board are checked in the YZ plane (the nod plane). */
function sweepFailure(styleId: StyleId, p: ShellParams, stepDeg: number): { angle: number; kind: "head" | "board" } | null {
  const s = STYLES[styleId];
  const hd = p.depth / 2;
  const pivot: Pt = [0, s.pivotZ(p)];
  const z0 = s.headBottomZ(p);
  const boardTop = W + BOARD_LIFT + 13;
  const headBottom = edge([-hd, z0], [hd, z0]);
  const nb = pivot[1] - NECK.belowPivot;
  const neck = [...edge([-NECK.halfY, nb], [-NECK.halfY, z0]), ...edge([NECK.halfY, nb], [NECK.halfY, z0]), ...edge([-NECK.halfY, nb], [NECK.halfY, nb])];
  // Check the extremes first so the reported angle is the one that matters.
  const angles: number[] = [];
  for (let a = NOD_RANGE.max; a >= 0; a -= stepDeg) angles.push(a, -a);
  for (const a of angles) {
    for (const q of headBottom) {
      const [y, z] = rotate(q, pivot, a);
      if (Math.abs(y) <= hd && z < p.height + MOVE_CLEAR) return { angle: a, kind: "head" };
    }
    for (const q of neck) {
      const [y, z] = rotate(q, pivot, a);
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
