/** Everything the print screens, the bed check and the pack say about printing a design, worked out once. Pure. */
import type { PieceName } from "@/model/ids";
import type { ProjectDoc } from "@/model/project";
import type { PrinterProfile } from "@/model/v1/printer";
import { isKit } from "@/geometry/kit/layout";
import { addEstimates, estimate, type Estimate } from "./estimate";
import { layText, sizeOnBed, turnFor, type Size, type Turn } from "./orient";
import { EDGE_MARGIN, fitsPlate, packPlates, type Plate } from "./plates";
import { GENERIC_FDM, printerOf } from "./profile";

/** A built piece: its triangles where it sits in the bot, and its solid volume (mm³). */
export type PrepPiece = { name: PieceName; positions: Float32Array; volume: number };
export type PieceReport = { name: PieceName; /** As it lies on the bed. */ size: Size; lay: string; fits: boolean; estimate: Estimate };
export type Prep = { printer: PrinterProfile; pieces: PieceReport[]; tooBig: PieceReport[]; plates: Plate[]; total: Estimate };

const sizes = new WeakMap<Float32Array, { turn: Turn; size: Size }>();
/** The checks run on every edit, and the built meshes rarely change: each is measured once. */
function measured(positions: Float32Array, turn: Turn): Size {
  const known = sizes.get(positions);
  if (known?.turn === turn) return known.size;
  const size = sizeOnBed(positions, turn);
  sizes.set(positions, { turn, size });
  return size;
}

export function printPrep(doc: Pick<ProjectDoc, "printer" | "shell" | "parts">, pieces: PrepPiece[]): Prep {
  const printer = printerOf(doc);
  const { styleId } = doc.shell;
  const kit = isKit(doc.parts);
  const reports = pieces.map((p): PieceReport => {
    const size = measured(p.positions, turnFor(styleId, p.name, kit));
    return { name: p.name, size, lay: layText(styleId, p.name, kit), fits: fitsPlate(size, printer.bed), estimate: estimate(p.volume, size[2], printer) };
  });
  return {
    printer,
    pieces: reports,
    tooBig: reports.filter((r) => !r.fits),
    // The frame is black: with the coloured pieces on one plate, a printer with one filament could not print it.
    plates: [reports.filter((r) => r.name !== "frame"), reports.filter((r) => r.name === "frame")].flatMap((g) => (g.length ? packPlates(g.map((r) => ({ name: r.name, w: r.size[0], d: r.size[1] })), printer.bed) : [])),
    total: addEstimates(reports.map((r) => r.estimate)),
  };
}

const mm = (v: number) => String(Math.round(v * 10) / 10);
export const formatSize = ([w, d, h]: Size): string => `${mm(w)} × ${mm(d)} × ${mm(h)} mm`;
export const formatBed = (bed: PrinterProfile["bed"]): string => formatSize([bed.x, bed.y, bed.z]);
/** "Prusa MK4S (250 × 210 × 220 mm)". A name that already holds the size isn't followed by it again. */
export function namedBed({ name, bed }: PrinterProfile): string {
  const size = formatBed(bed);
  return name.endsWith(size.replace(/ mm$/, "")) ? `${name} mm` : `${name} (${size})`;
}
/** After the name of a printer whose size Poiara doesn't know. */
export const ASSUMED_BED = `bed size isn't known, so a default ${formatBed(GENERIC_FDM.bed)} bed is assumed`;
export const listOf = (words: string[]): string => (words.length < 2 ? words.join("") : `${words.slice(0, -1).join(", ")} and ${words[words.length - 1]}`);

/** "The body (109 × 102 × 75.5 mm) is too big for …", or null when every piece fits. */
export function tooBigText({ tooBig, printer }: Prep): string | null {
  if (!tooBig.length) return null;
  const names = listOf(tooBig.map((p) => `the ${p.name} (${formatSize(p.size)})`));
  const { x, y, z } = printer.bed;
  const room = `${mm(x - 2 * EDGE_MARGIN)} × ${mm(y - 2 * EDGE_MARGIN)} mm, up to ${mm(z)} mm tall`;
  return `${names[0].toUpperCase()}${names.slice(1)} ${tooBig.length > 1 ? "are" : "is"} too big for ${namedBed(printer)}, which has room for ${room}, with ${EDGE_MARGIN} mm clear at each edge`;
}
