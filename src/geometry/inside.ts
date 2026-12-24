/** A design cut open, with every wire where the planner puts it. Needs the CAD (initCad). */
import { makeBox, type Shape3D } from "replicad";
import { isHeroPiece, packPiece, type InsideMesh } from "@/landing/meshData";
import type { ProjectDoc } from "@/model/project";
import { toMesh, type Solids } from "./build";
import { placementsFor } from "./fit";
import { NECK, piecesOf, POD, STYLES, W } from "./styles";
import { planWiring, type WiringIssue } from "./wiring";

/** Where the body is cut open: along the middle of the neck's wire channel. */
export const CUT_X = NECK.channelX;

/** A lighter mesh than the app's print-quality one: smooth enough up close, small enough to send. */
export function lightMesh(shape: Shape3D) {
  const m = shape.mesh({ tolerance: 0.12, angularTolerance: 0.25 });
  return packPiece(m.vertices, m.normals, m.triangles);
}

export type OpenedDesign = { inside: InsideMesh; issues: WiringIssue[] };

/** `issues`: what the planner found wrong, in words. The wires it could place are there all the same. */
export function cutOpen(project: ProjectDoc, solids: Solids): OpenedDesign {
  const { styleId } = project.shell;
  const names = piecesOf(project);
  const { routes, issues } = planWiring({ pieces: names.map((name) => ({ name, positions: toMesh(solids[name]!).positions })), placements: placementsFor(project), pins: project.pins });
  const pieces: InsideMesh["pieces"] = {};
  // The floor stays, so what stands on it still does.
  const floor = (STYLES[styleId].nods ? 0 : POD.foot) + W;
  for (const name of names) {
    // The screen stays whole; the pin, the clamps and the holder are too small to show.
    if (!isHeroPiece(name) || name === "frame") continue;
    const away = makeBox([CUT_X, -400, name === "body" ? floor : -10], [400, 400, 600]);
    pieces[name] = lightMesh(solids[name]!.cut(away) as Shape3D);
  }
  return { inside: { styleId, cutX: CUT_X, pieces, routes: routes.map((r) => ({ ...r, length: Math.round(r.length), path: r.path.map((p) => p.map((v) => Math.round(v * 10) / 10) as typeof p) })) }, issues };
}
