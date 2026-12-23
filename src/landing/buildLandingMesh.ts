import { createHash } from "node:crypto";
import type { Shape3D } from "replicad";
import { buildPieces } from "@/geometry/build";
import { placementsFor } from "@/geometry/fit";
import { STYLES } from "@/geometry/styles";
import type { StyleId } from "@/model/ids";
import { heroPieces, heroProject, packPiece, type LandingMesh } from "./meshData";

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
