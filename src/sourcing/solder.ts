/** What a part spec's soldering value says to the builder. Pure. Owner: stream D2. */
import type { PartSpec } from "@/catalog/partSpecs";

export const SOLDER_TEXT: Record<PartSpec["solder"], { badge: string; note: string }> = {
  none: { badge: "Soldering: not expected", note: "It should connect with a plug, screws or push-on wires." },
  "may-need": { badge: "May need soldering", note: "Some sellers ship it with loose pins or bare contacts. Pick a listing that shows the pins or wires already attached." },
  needs: { badge: "Needs soldering", note: "The pins or wires have to be soldered on before it can be connected." },
};
