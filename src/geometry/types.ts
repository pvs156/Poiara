import type { PartId, PieceName } from "@/model/ids";
import type { Cutout } from "@/catalog/parts";

export type Vec3 = [number, number, number];
export type AABB = { min: Vec3; max: Vec3 };
export type Placement = { partId: PartId; piece: PieceName; box: AABB; faceCutouts: Cutout[] };
export type FitIssue = {
  code: "too-small" | "too-big" | "collision" | "wall" | "bed";
  message: string;
  param?: "width" | "depth" | "height" | "cornerRadius" | "headHeight" | "neckGap" | "faceScale";
  min?: number;
  max?: number;
};
