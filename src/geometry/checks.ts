import type { AABB, FitIssue } from "./types";
import type { ShellParams, ProjectDoc } from "@/model/project";
import type { StyleId } from "@/model/ids";
import { STYLES, minimums } from "./styles";

export const WALL = 2.0;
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
  const mins = minimums(styleId, parts);
  for (const [k, min] of Object.entries(mins) as [keyof typeof mins, number][]) {
    if (params[k] + 1e-9 < min)
      issues.push({
        code: "too-small",
        param: k,
        min: +min.toFixed(1),
        message: `${LABEL[k]} is too small for the parts inside — set ${LABEL[k].toLowerCase()} to at least ${min.toFixed(1)} mm.`,
      });
  }
  const maxR = Math.min(params.width, params.depth) / 2 - WALL - 1;
  if (params.cornerRadius > maxR)
    issues.push({
      code: "wall",
      param: "cornerRadius",
      max: +maxR.toFixed(1),
      message: `Corner radius is too large for the walls — keep it at or below ${maxR.toFixed(1)} mm.`,
    });
  if (issues.length) return issues;
  const pl = style.layout(parts, params);
  for (let i = 0; i < pl.length; i++)
    for (let j = i + 1; j < pl.length; j++)
      if (pl[i].piece === pl[j].piece && aabbOverlap(pl[i].box, pl[j].box, CLEAR))
        issues.push({ code: "collision", message: `${pl[i].partId} and ${pl[j].partId} would overlap — make the shell bigger.` });
  for (const [name, b] of Object.entries(style.pieceBoxes(params)))
    for (let k = 0; k < 3; k++)
      if (b.max[k] - b.min[k] > BED)
        issues.push({ code: "bed", message: `The ${name} is larger than a ${BED} mm print bed — make the shell smaller.` });
  return issues;
}
