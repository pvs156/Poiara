/** Which printed pieces come out different after a part was swapped. Pure. Owner: stream D2. */
import { getPart } from "@/catalog/parts";
import { placementsFor } from "@/geometry/fit";
import { displayOf, edgeOf, neckFor, piecesOf, screenWindow } from "@/geometry/styles";
import type { PartId, PieceName } from "@/model/ids";
import type { ProjectDoc } from "@/model/project";

/** What a piece is called in a sentence, as the guide calls it. */
const PIECE_WORD: Record<PieceName, string> = { body: "body", head: "head", neck: "neck", back: "back plate", pin: "hinge pin", frame: "screen frame", "board-clamp": "board clamp", "screen-clamp": "screen clamp", "button-holder": "button holder" };
export const piecesText = (pieces: PieceName[]): string => pieces.map((n) => PIECE_WORD[n]).join(", ");

/** What the screen's frame is cut from: the recess and the window, and the corners they share. */
const frameShape = (doc: ProjectDoc) => {
  const screen = displayOf(doc.parts), { styleId, params } = doc.shell;
  return JSON.stringify(screen && [screenWindow(styleId, params, screen), edgeOf(params), params.depth]);
};

const hasServo = (doc: ProjectDoc) => doc.parts.some((l) => l.partId === "servo-sg90");

/**
 * The pieces that hold the swapped part or its opening, those whose openings moved because other parts made room, and
 * every piece but the hinge pin when the body changed size. In the body's own piece order.
 */
export function affectedPieces(before: ProjectDoc, after: ProjectDoc, resized = false): PieceName[] {
  const hit = new Set<PieceName>();
  const { params } = after.shell;
  const old = before.shell.params;
  if (resized || (["width", "depth", "height", "headHeight"] as const).some((k) => old[k] !== params[k])) for (const n of ["body", "head", "neck", "back"] as const) hit.add(n);
  if (frameShape(before) !== frameShape(after)) hit.add("frame");
  if (old.neckGap !== params.neckGap) hit.add("neck");
  if (neckFor(before.parts) !== neckFor(after.parts)) hit.add("body").add("neck");
  if (hasServo(before) !== hasServo(after)) for (const n of ["body", "neck", "back", "pin"] as const) hit.add(n);

  const inList = (doc: ProjectDoc, id: PartId) => doc.parts.some((l) => l.partId === id);
  const from = placementsFor(before), to = placementsFor(after);
  for (const id of new Set([...from, ...to].map((p) => p.partId))) {
    const a = from.find((p) => p.partId === id), b = to.find((p) => p.partId === id);
    if (JSON.stringify(a) === JSON.stringify(b)) continue;
    const swapped = inList(before, id) !== inList(after, id);
    // A part with no hole of its own leaves no trace in the print when it only moves.
    if (!swapped && !getPart(id).placement?.opening) continue;
    for (const p of [a, b]) if (p) hit.add(p.faceCutouts[0]?.face === "back" ? "back" : p.piece);
  }
  return piecesOf(after).filter((n) => hit.has(n));
}
