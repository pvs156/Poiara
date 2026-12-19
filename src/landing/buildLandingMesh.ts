import { createHash } from "node:crypto";
import type { Shape3D } from "replicad";
import { buildPieces } from "@/geometry/build";
import { STYLES } from "@/geometry/styles";
import { generateFirmware } from "@/firmware/generate";
import type { StyleId } from "@/model/ids";
import { HERO_PIECES, heroProject, encodeF32, type LandingMesh, type HeroPieceName } from "./meshData";

/** A lighter mesh than the app's print-quality one: enough for a hero, small enough to ship. */
function lightMesh(shape: Shape3D) {
  const m = shape.mesh({ tolerance: 0.25, angularTolerance: 0.45 });
  const positions = new Float32Array(m.triangles.length * 3);
  const normals = new Float32Array(m.triangles.length * 3);
  m.triangles.forEach((vi, i) => {
    for (let k = 0; k < 3; k++) {
      positions[i * 3 + k] = Math.round(m.vertices[vi * 3 + k] * 1e4) / 1e4;
      normals[i * 3 + k] = Math.round(m.normals[vi * 3 + k] * 1e4) / 1e4;
    }
  });
  return { positions, normals };
}

/** Build the hero's mesh file for one style with the real CAD pipeline. Requires initCad() first. */
export async function buildLandingMesh(styleId: StyleId): Promise<LandingMesh> {
  const project = heroProject(styleId);
  const { solids } = await buildPieces(project);
  const hash = createHash("sha256");
  hash.update(JSON.stringify(project.shell));
  const pieces = {} as LandingMesh["pieces"];
  for (const name of HERO_PIECES) {
    const { positions, normals } = lightMesh(solids[name as HeroPieceName]);
    hash.update(positions);
    hash.update(normals);
    pieces[name] = { positions: encodeF32(positions), normals: encodeF32(normals) };
  }
  const style = STYLES[styleId];
  const files = generateFirmware(project, { timeZone: "UTC" });
  return {
    styleId,
    params: project.shell.params,
    pivotZ: style.pivotZ(project.shell.params),
    pieces,
    placements: style.layout(project.parts, project.shell.params),
    pins: project.pins,
    firmware: `${files["poiara/poiara.ino"]}\n${files["poiara/mod_nod.h"] ?? ""}`,
    hash: hash.digest("hex"),
  };
}
