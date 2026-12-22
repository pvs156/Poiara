/**
 * The tools and supplies the build guide asks for that are not in the parts list. Pure data. Owner: stream D1.
 * No prices: nobody has checked one, so each is unknown until the builder types what it costs them.
 * The guide's optional sandpaper is left out.
 */
import type { ProjectDoc } from "@/model/project";
import { STYLES } from "@/geometry/styles";

type Design = Pick<ProjectDoc, "parts" | "shell">;
export type Extra = {
  /** Also the cost line's key, and what doc.costs.haveExtras holds. */
  id: string;
  name: string;
  /** What the builder uses it for. */
  why: string;
  /** Left out: every design needs it. */
  needed?: (doc: Design) => boolean;
};

const hasAny = (doc: Design, ids: string[]) => doc.parts.some((p) => ids.includes(p.partId));

/** A head without a servo: the guide's "Glue the head to the body" step. */
const headIsGlued = (doc: Design) => STYLES[doc.shell.styleId].nods && !hasAny(doc, ["servo-sg90"]);

export const EXTRAS: Extra[] = [
  { id: "screwdriver", name: "Small Phillips screwdriver", why: "For the small screws that close the shell." },
  { id: "flush-cutters", name: "Flush cutters or pliers", why: "To clean up the printed pieces." },
  { id: "wire-stripper", name: "Wire stripper", why: "Bares the ends of the USB-C power input's two wires.", needed: (doc) => hasAny(doc, ["usbc-power-in"]) },
  { id: "glue-or-tape", name: "Hot glue or double-sided tape", why: "Holds the parts that have no screws.", needed: (doc) => hasAny(doc, ["power-hub", "amp-max98357a", "buzzer-passive-12mm"]) || headIsGlued(doc) },
  { id: "usb-data-cable", name: "USB-C data cable", why: "Installs the software from your computer. A charge-only cable does not work." },
  { id: "cable-ties", name: "Small cable ties", why: "Two of them hold the wires at the neck.", needed: (doc) => STYLES[doc.shell.styleId].nods },
];

export const extrasFor = (doc: Design): Extra[] => EXTRAS.filter((x) => !x.needed || x.needed(doc));
