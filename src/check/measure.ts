/** Which parts the builder should measure before printing, and `doc.measured`: the ones they say match. Pure. */
import { getPart } from "@/catalog/parts";
import type { PartId } from "@/model/ids";
import type { ProjectDoc } from "@/model/project";

type Measured = NonNullable<ProjectDoc["measured"]>;

/** The print has something shaped for this part: a hole through the shell, or a pocket or cradle with screw holes. */
function isShapedFor(id: PartId): boolean {
  const { cutouts, mountHoles, placement } = getPart(id);
  return cutouts.length > 0 || mountHoles.length > 0 || Boolean(placement?.opening);
}

/** The parts with a printed pocket or opening, once each, in parts order. */
export function measurableParts(parts: ProjectDoc["parts"]): PartId[] {
  return [...new Set(parts.map((l) => l.partId))].filter(isShapedFor);
}

/** The catalogue size the print is made for: "70 × 43 × 4.6 mm". */
export function sizeText(id: PartId): string {
  return `${getPart(id).size.join(" × ")} mm`;
}

export function isMeasured(doc: Pick<ProjectDoc, "measured">, id: PartId): boolean {
  return Boolean(doc.measured?.includes(id));
}

/** The new `doc.measured` after ticking or unticking a part; undefined when none is left. */
export function withMeasured(doc: Pick<ProjectDoc, "measured">, id: PartId, on: boolean): Measured | undefined {
  const rest = (doc.measured ?? []).filter((x) => x !== id);
  const next = on ? (isMeasured(doc, id) ? doc.measured! : [...rest, id]) : rest;
  return next.length ? next : undefined;
}

/** The patch that forgets ticks for parts no longer in the design, or null when there are none. */
export function prunedMeasured(doc: Pick<ProjectDoc, "measured" | "parts">): Pick<ProjectDoc, "measured"> | null {
  const kept = (doc.measured ?? []).filter((id) => doc.parts.some((l) => l.partId === id));
  if (kept.length === (doc.measured?.length ?? 0)) return null;
  return { measured: kept.length ? kept : undefined };
}
