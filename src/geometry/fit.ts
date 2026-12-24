/**
 * Fitting a body to its parts: whether a design fits, the smallest even growth that makes it fit, and the
 * smallest each size slider can go. Pure, with no store or UI imports (the Worker bundle guard).
 *
 * Growth is one factor s on width, depth, height and head height together, from 1.0 in steps of 0.02 up to 1.6.
 * Everything else stays in millimetres (corner radius, walls, the neck, hinge and servo cradle), except the neck
 * gap: a grown head is deeper, so its bottom edge sweeps lower when it nods, and the gap is raised (to the next
 * 0.5 mm) just enough to clear the body. Bodies are never shrunk.
 */
import type { ProjectDoc, ShellParams } from "@/model/project";
import type { PartId, StyleId } from "@/model/ids";
import { layoutOf, type Layout } from "@/model/built";
import { getPart } from "@/catalog/parts";
import { STYLES, legacyMinimums } from "./styles";
import { checkFit, fitsZones, headClipsBody, requiredNeckGap } from "./checks";
import { placeParts } from "./placer";
import { isKit, kitMinimums, kitPlacements } from "./kit/layout";
import type { FitIssue, Placement } from "./types";

export const GROW_STEP = 0.02;
export const GROW_CAP = 1.6;

/** The sizes growth scales; everything else stays in millimetres. */
const SCALED = ["width", "depth", "height", "headHeight"] as const;
export type SizeKey = (typeof SCALED)[number];

/** Whether the design fits for that layout: `checkFit(...)` is []. */
export function fits(styleId: StyleId, parts: ProjectDoc["parts"], params: ShellParams, layout: Layout): boolean {
  if (isKit(parts)) return checkFit(parts, styleId, params, layout).length === 0;
  return layout === "zones" ? fitsZones(parts, styleId, params) : checkFit(parts, styleId, params, "legacy").length === 0;
}

/** Where every part sits, for that layout. */
export function placementsIn(styleId: StyleId, parts: ProjectDoc["parts"], params: ShellParams, layout: Layout): Placement[] {
  if (isKit(parts)) return kitPlacements(styleId, parts, params);
  return layout === "legacy" ? STYLES[styleId].legacyLayout(parts, params) : placeParts(styleId, parts, params).placements;
}

/** Where every part of this design sits, by its own layout. */
export function placementsFor(doc: ProjectDoc): Placement[] {
  return placementsIn(doc.shell.styleId, doc.parts, doc.shell.params, layoutOf(doc));
}

/** The fit issues of this design, by its own layout. */
export function fitIssuesFor(doc: ProjectDoc): FitIssue[] {
  return checkFit(doc.parts, doc.shell.styleId, doc.shell.params, layoutOf(doc));
}

const r2 = (v: number) => Math.round(v * 100) / 100;

/** `p` with its sizes scaled by s (to 0.01 mm), and the neck gap raised if the grown head would clip the body. */
function scaled(styleId: StyleId, parts: ProjectDoc["parts"], p: ShellParams, s: number): ShellParams {
  const q: ShellParams = { ...p };
  if (s !== 1) for (const k of SCALED) q[k] = r2(p[k] * s);
  if (STYLES[styleId].nods && parts.some((l) => l.partId === "servo-sg90") && headClipsBody(styleId, q)) {
    const need = Math.ceil(requiredNeckGap(styleId, q) * 2) / 2;
    if (need > q.neckGap) q.neckGap = need;
  }
  return q;
}

export type FitScale = {
  /** The factor applied: 1 when the design already fits (or nothing up to the cap does). */
  scale: number;
  params: ShellParams;
  /** The first part that had no room at the design's own size; null when it fit, or something else was wrong. */
  grownFor: PartId | null;
  /** The too-big issue when nothing up to the cap fits; otherwise []. */
  issues: FitIssue[];
};

/** A kit's smallest even growth: its minimums say it outright. */
function kitScale(styleId: StyleId, parts: ProjectDoc["parts"], params: ShellParams): FitScale {
  const min = kitMinimums(styleId, parts, params);
  const need = Math.max(1, ...SCALED.map((k) => (min[k] && params[k] ? min[k] / params[k] : 1)));
  const s = r2(Math.ceil(need * 100 - 1e-6) / 100);
  const q: ShellParams = { ...params, neckGap: STYLES[styleId].nods ? Math.max(params.neckGap, min.neckGap ?? 0) : params.neckGap };
  if (s > 1) for (const k of SCALED) q[k] = r2(params[k] * s);
  let issues = s > GROW_CAP ? [] : checkFit(parts, styleId, q);
  if (s > GROW_CAP || issues.length) {
    // Even growth makes an odd-shaped body too big for its cables: grow only the sizes that are too small.
    for (const k of SCALED) q[k] = Math.max(params[k], Math.ceil((min[k] ?? 0) * 10 - 1e-6) / 10);
    // No cap here: a head saved far too low still has a height that works, and checkFit refuses what is truly too big.
    issues = checkFit(parts, styleId, q);
    if (!issues.length) return { scale: r2(need), params: q, grownFor: null, issues: [] };
  }
  if (s > GROW_CAP || issues.length) return { scale: 1, params, grownFor: null, issues: [{ code: "too-big", message: issues[0]?.message || "This body doesn't fit its parts, even at the largest size." }] };
  return { scale: s, params: s === 1 && q.neckGap === params.neckGap ? params : q, grownFor: null, issues: [] };
}

/** The smallest even growth (s ≥ 1, step 0.02, up to 1.6) at which a "zones" design fits. */
export function fitScale(styleId: StyleId, parts: ProjectDoc["parts"], params: ShellParams): FitScale {
  if (isKit(parts)) return kitScale(styleId, parts, params);
  const grownFor = (p: ShellParams) => placeParts(styleId, parts, p).unplaced[0] ?? null;
  if (fitsZones(parts, styleId, params)) return { scale: 1, params, grownFor: null, issues: [] };
  const steps = Math.round((GROW_CAP - 1) / GROW_STEP);
  for (let i = 0; i <= steps; i++) {
    const s = r2(1 + i * GROW_STEP);
    // Cheapest first: most steps fail because a part has no room yet, which needs no nod sweep.
    const sized: ShellParams = { ...params };
    if (s !== 1) for (const k of SCALED) sized[k] = r2(params[k] * s);
    if (placeParts(styleId, parts, sized).unplaced.length) continue;
    const q = scaled(styleId, parts, params, s);
    if (fitsZones(parts, styleId, q)) return { scale: s, params: q, grownFor: grownFor(params), issues: [] };
  }
  const id = grownFor(scaled(styleId, parts, params, GROW_CAP)) ?? grownFor(params);
  const message = id ? `${getPart(id).name} doesn't fit, even at the largest size.` : "This body doesn't fit its parts, even at the largest size.";
  return { scale: 1, params, grownFor: grownFor(params), issues: [{ code: "too-big", message }] };
}

/** Fits with `key` set to v, the other sizes held. */
const fitsAt = (styleId: StyleId, parts: ProjectDoc["parts"], params: ShellParams, key: SizeKey, v: number) =>
  fitsZones(parts, styleId, { ...params, [key]: v });

/**
 * The smallest value of one size (to 0.5 mm) at which a "zones" design fits, the other sizes held as they are.
 * When it fits at no value up to the slider's reach, the current value.
 */
export function sliderMin(styleId: StyleId, parts: ProjectDoc["parts"], params: ShellParams, key: SizeKey): number {
  const MAX = 400;
  const at = (v: number) => fitsAt(styleId, parts, params, key, v);
  // Half-millimetre steps: n stands for n / 2 mm.
  let hi = Math.ceil(params[key] * 2);
  if (!at(hi / 2)) {
    // Too small now: look upward for a size that fits.
    let lo = hi;
    let step = 2;
    for (;;) {
      if (hi >= MAX * 2) return params[key];
      lo = hi;
      hi = Math.min(MAX * 2, hi + step);
      step *= 2;
      if (at(hi / 2)) break;
    }
    while (hi - lo > 1) {
      const mid = (lo + hi) >> 1;
      if (at(mid / 2)) hi = mid;
      else lo = mid;
    }
    return hi / 2;
  }
  let lo = 0;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (at(mid / 2)) hi = mid;
    else lo = mid;
  }
  return hi / 2;
}

/** The smallest each size slider can go, by the design's layout: the hand-written minimums, or `sliderMin`. */
export function minimumsFor(styleId: StyleId, parts: ProjectDoc["parts"], params: ShellParams, layout: Layout): Partial<Record<SizeKey, number>> {
  if (isKit(parts)) return Object.fromEntries(Object.entries(kitMinimums(styleId, parts, params)).filter(([k]) => k !== "neckGap").map(([k, v]) => [k, Math.ceil(v * 2) / 2]));
  if (layout === "legacy") return legacyMinimums(styleId, parts, params.cornerRadius);
  const keys = STYLES[styleId].nods ? SCALED : SCALED.filter((k) => k !== "headHeight");
  return Object.fromEntries(keys.map((k) => [k, sliderMin(styleId, parts, params, k)]));
}

/** A size for display: to 0.1 mm (grown sizes are kept to 0.01 mm). */
export const roundMm = (v: number) => Math.round(v * 10) / 10;
