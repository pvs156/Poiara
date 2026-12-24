/** What a design needs that a part's own spec can't say. Today that is one thing: how many jumper wires. Pure. Owner: stream D2. */
import { partSpec, type PartSpec } from "@/catalog/partSpecs";
import type { PartId } from "@/model/ids";
import type { PartLine, ProjectDoc } from "@/model/project";

/** These have a cable of their own. */
const CABLED: PartId[] = ["ips-2.4-ili9341", "button-adafruit-4431"];
/** The parts list counts these as one pack, whatever the design: the number of wires comes from its wiring. */
const WIRES: PartId = "wires-dupont-ff-20";

/** Loose wires: one for each line of the wiring table, but for the parts that have a cable of their own. 0 for a part that is not counted this way, or a design without wiring. */
export const wiresNeeded = (doc: Pick<ProjectDoc, "pins">, partId: PartId): number => (partId === WIRES ? doc.pins.filter((p) => !CABLED.includes(p.partId)).length : 0);

/** The part's spec for this design: the wires' says how many. */
export function specFor(doc: Pick<ProjectDoc, "pins">, partId: PartId): PartSpec | null {
  const spec = partSpec(partId);
  const n = wiresNeeded(doc, partId);
  if (!spec || !n) return spec;
  const count = (text: string) => `${text}, at least ${n} in all`;
  return {
    ...spec,
    mustMatch: spec.mustMatch.map((t) => (t.startsWith("Quantity:") ? count(t) : t)),
    checks: spec.checks.map((c) => (c.id === "count" ? { ...c, text: count(c.text) } : c)),
  };
}

/** "10", or "1 pack, at least 18 wires". */
export function quantityText(doc: Pick<ProjectDoc, "pins">, line: Pick<PartLine, "partId" | "qty">): string {
  const n = wiresNeeded(doc, line.partId);
  return n ? `${line.qty} ${line.qty === 1 ? "pack" : "packs"}, at least ${n} wires` : `${line.qty}`;
}
