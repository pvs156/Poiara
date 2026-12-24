/** A design in the words of the 3D stage. Pure. */
import { isButton } from "@/catalog/roles";
import { placementsFor } from "@/geometry/fit";
import type { BuiltPiece } from "@/geometry/build";
import { STYLES } from "@/geometry/styles";
import type { RobotData } from "@/landing/stage/robot";
import type { Show } from "@/landing/stage/stage";
import type { ProjectDoc } from "@/model/project";

export function showOf(doc: ProjectDoc): Partial<Show> {
  const on = new Set(doc.features.filter((f) => f.enabled).map((f) => f.id));
  const parts = doc.parts.map((p) => p.partId);
  return { style: doc.shell.styleId, color: doc.shell.params.color, face: on.has("face"), clock: on.has("clock"), nod: parts.includes("servo-sg90"), button: parts.some(isButton), parts };
}

export const dataOf = (id: string, doc: ProjectDoc, pieces: BuiltPiece[]): RobotData => ({
  id,
  styleId: doc.shell.styleId,
  pivotZ: STYLES[doc.shell.styleId].pivotZ(doc.shell.params),
  placements: placementsFor(doc),
  pins: doc.pins,
  pieces: Object.fromEntries(pieces.map((p) => [p.name, p.mesh])),
});
