import { createHash } from "node:crypto";
import { buildPieces, buildSolids } from "@/geometry/build";
import { placementsFor } from "@/geometry/fit";
import { cutOpen, lightMesh } from "@/geometry/inside";
import { STYLES } from "@/geometry/styles";
import type { StyleId } from "@/model/ids";
import { heroPieces, heroProject, type InsideMesh, type LandingMesh } from "./meshData";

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

/** The same bot cut open, with its wires as the planner routes them. Fails when the planner finds anything wrong. */
export async function buildInsideMesh(styleId: StyleId): Promise<InsideMesh> {
  const project = heroProject(styleId);
  const { inside, issues } = cutOpen(project, buildSolids(project));
  if (issues.length) throw new Error(`${styleId}: ${issues.map((i) => i.message).join(" ")}`);
  return inside;
}
