import { createHash } from "node:crypto";
import { makeBox, type Shape3D } from "replicad";
import { buildPieces } from "@/geometry/build";
import { placementsFor } from "@/geometry/fit";
import { NECK, POD, STYLES, W } from "@/geometry/styles";
import { planWiring } from "@/geometry/wiring";
import type { StyleId } from "@/model/ids";
import { heroPieces, heroProject, packPiece, type InsideMesh, type LandingMesh } from "./meshData";

/** A lighter mesh than the app's print-quality one: smooth enough up close, small enough to ship. */
function lightMesh(shape: Shape3D) {
  const m = shape.mesh({ tolerance: 0.12, angularTolerance: 0.25 });
  return packPiece(m.vertices, m.normals, m.triangles);
}

/** Build the hero's mesh file for one style with the real CAD pipeline. Requires initCad() first. */
export async function buildLandingMesh(styleId: StyleId): Promise<LandingMesh> {
  const project = heroProject(styleId);
  const { solids } = await buildPieces(project);
  const hash = createHash("sha256");
  hash.update(JSON.stringify(project.shell));
  const pieces = {} as LandingMesh["pieces"];
  for (const name of heroPieces(styleId)) {
    const piece = lightMesh(solids[name]!);
    hash.update(piece.p + piece.n + piece.i);
    pieces[name] = piece;
  }
  const style = STYLES[styleId];
  return {
    styleId,
    params: project.shell.params,
    pivotZ: style.pivotZ(project.shell.params),
    pieces,
    placements: placementsFor(project),
    pins: project.pins,
    hash: hash.digest("hex"),
  };
}

/** Where the body is cut open: along the middle of the neck's wire channel. */
export const CUT_X = NECK.channelX;

/** The same bot cut open, with its wires as the planner routes them. Fails when the planner finds anything wrong. */
export async function buildInsideMesh(styleId: StyleId): Promise<InsideMesh> {
  const project = heroProject(styleId);
  const { pieces: printed, solids } = await buildPieces(project);
  const placements = placementsFor(project);
  const { routes, issues } = planWiring({ pieces: printed.map((p) => ({ name: p.name, positions: p.mesh.positions })), placements, pins: project.pins });
  if (issues.length) throw new Error(`${styleId}: ${issues.map((i) => i.message).join(" ")}`);
  const pieces: InsideMesh["pieces"] = {};
  const floor = (STYLES[styleId].nods ? 0 : POD.foot) + W;
  for (const name of heroPieces(styleId)) {
    if (name === "frame") continue; // the screen stays whole
    // The floor stays, so what stands on it still does.
    const away = makeBox([CUT_X, -200, name === "body" ? floor : -10], [200, 200, 400]);
    pieces[name] = lightMesh(solids[name]!.cut(away) as Shape3D);
  }
  return { styleId, cutX: CUT_X, pieces, routes: routes.map((r) => ({ ...r, length: Math.round(r.length), path: r.path.map((p) => p.map((v) => Math.round(v * 10) / 10) as typeof p) })) };
}
