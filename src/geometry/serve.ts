/** What the CAD worker does with a request. In its own file, without the worker's globals, so it can be run in a test. */
import type { ProjectDoc } from "@/model/project";
import { layoutOf } from "@/model/built";
import { buildPieces, buildSolids, type BuiltPiece, type Solids } from "./build";
import { buildCoupons, type BuiltCoupon } from "./coupons";
import { cutOpen, type OpenedDesign } from "./inside";

/** `want`: the printable pieces (the default), the fit-test pieces, or the design cut open with its wires planned. */
export type CadRequest = { id: number; project: ProjectDoc; want?: "coupons" | "inside" };
export type CadResult = { pieces: BuiltPiece[] } | { coupons: BuiltCoupon[] } | { opened: OpenedDesign };

/** What the solids are built from. */
const shapeKey = (p: ProjectDoc) => JSON.stringify([p.parts, p.shell, layoutOf(p)]);

/** Keeps the last design's solids, so what is cut from them (fit-test pieces, the open view) comes from the very solids it is printed from. */
export function createServer() {
  let last: { key: string; solids: Solids } | null = null;
  return async ({ project, want }: CadRequest): Promise<{ result: CadResult; transfer: ArrayBufferLike[] }> => {
    const key = shapeKey(project);
    if (want) {
      if (last?.key !== key) last = { key, solids: buildSolids(project) };
      if (want === "inside") return { result: { opened: cutOpen(project, last.solids) }, transfer: [] };
      const coupons = buildCoupons(project, last.solids);
      return { result: { coupons }, transfer: coupons.map((c) => c.positions.buffer) };
    }
    const { pieces, solids } = await buildPieces(project);
    last = { key, solids };
    return { result: { pieces }, transfer: pieces.flatMap((p) => [p.mesh.positions.buffer, p.mesh.normals.buffer, p.stl.buffer]) };
  };
}
